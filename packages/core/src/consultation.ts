import { isDeepStrictEqual } from "node:util";
import type { Transaction } from "@clinicos/db";
import { DateTime } from "luxon";
import { ensureEncounter, readEncounter, readVisit, type Visit } from "./consultation-access";
import { z } from "zod";
import { check, clinicAction, event, log, notFound, type Actor } from "./access";
import { transitionAppointment } from "./appointment-transition";
import { clinicalDocument, signingDocument, vitalMeasurements, type ClinicalDocument, type VitalMeasurements } from "./clinical-schema";
import { invoiceTotals } from "./domain";
import { listInvestigations } from "./investigations";
import { listClinicalAttachments } from "./clinical-attachments";
import { queueFollowUp, readFollowUp } from "./clinical-follow-up";
import { consultationTreatment,finishTreatmentSession,getTreatmentCharge } from "./treatment-plans";
import { packs,type PackKey } from "@clinicos/packs";
import {defaultForm,encounterForm} from "./form-templates";
import {validateObservations} from "./form-schema";

const visitId = z.object({appointmentId: z.uuid()});
const draftInput = visitId.extend({version: z.number().int().nonnegative(), templateVersion:z.number().int().positive().optional(), document: clinicalDocument});
const vitalInput = visitId.extend({version: z.number().int().nonnegative(), measurements: vitalMeasurements});
const completionInput = z.union([draftInput, visitId.strict()]);

export type Prescription = Pick<Visit,"clinic"|"branch"|"address"|"phone"|"patient"|"uhid"|"doctor"|"qualifications"|"timezone"> &
  Pick<ClinicalDocument,"medications"|"patientInstructions"|"followUp">;

type VitalRecord = {measurements: VitalMeasurements; version: number; recordedAt: Date; recordedBy: string};

async function readDocument(tx: Transaction, encounterId: string) {
  const [record] = await tx.$queryRaw<{document:unknown}[]>`SELECT document FROM encounters WHERE clinic_id=app_clinic() AND id=${encounterId}::uuid`;
  return clinicalDocument.parse(record.document);
}

function checkClinicalVersion(existing: number, expected: number) {
  check(existing===expected,409,"Someone updated these details. Reload the consultation before saving again.");
}

async function validateTemplate(tx:Transaction,visit:Visit,version:number,data:z.infer<typeof draftInput>,signing:boolean){
  check((data.templateVersion??defaultForm(visit.packKey).version)===version,409,"The consultation form changed. Reload it before saving.");
  const template=await encounterForm(tx,visit.packKey,version);
  validateObservations(template.fields,data.document.observations,signing);
}

export function getConsultation(actor: Actor, clinicId: string, appointmentId: string) {
  appointmentId=z.uuid().parse(appointmentId);
  return clinicAction(actor,clinicId,null,async (tx,member)=>{
    const clinical = member.permissions.includes("clinical.read");
    const showVitals = member.permissions.includes("vitals.read");
    check(clinical || showVitals,403,"You do not have access to this workspace action.");
    const visit = await readVisit(tx,member,appointmentId,false);
    const encounter = await readEncounter(tx,visit.id);
    check(visit.status==="arrived" || (visit.status==="completed" && encounter?.signedAt),404,notFound);
    const document = clinical ? (encounter ? await readDocument(tx,encounter.id) : clinicalDocument.parse({})) : null;
    const [vitals] = showVitals && encounter ? await tx.$queryRaw<VitalRecord[]>`
      SELECT v.measurements,v.version,v.recorded_at AS "recordedAt",u.name AS "recordedBy"
      FROM encounter_vitals v JOIN users u ON u.id=v.recorded_by
      WHERE v.clinic_id=app_clinic() AND v.encounter_id=${encounter.id}::uuid` : [];
    const investigations=clinical&&encounter?await listInvestigations(tx,encounter.id):[];
    const attachments=clinical&&encounter?await listClinicalAttachments(tx,encounter.id):[];
    const reminder=clinical&&encounter?.signedAt?await readFollowUp(tx,encounter.id):null;
    const treatment=clinical?await consultationTreatment(tx,visit):null;
    const template=clinical?await encounterForm(tx,visit.packKey,encounter?.templateVersion):null;
    const referenceKeys=treatment?.config.referenceFields??[];
    const historyFields=referenceKeys.length?defaultForm(visit.packKey).fields.filter(field=>referenceKeys.includes(field.key)):[];
    const provider=member.role==="doctor"?member.membershipId:null;
    const history=clinical?await tx.$queryRaw<{id:string;service:string;signedAt:Date;findings:Record<string,string>}[]>`
      SELECT a.id,s.name AS service,e.signed_at AS "signedAt",
        CASE WHEN e.pack_key=${visit.packKey} AND cardinality(${[...referenceKeys]}::text[])>0
          AND jsonb_typeof(e.document->'observations')='object' THEN
            coalesce((SELECT jsonb_object_agg(f.key,f.value) FROM jsonb_each_text(e.document->'observations') f
              WHERE f.key=ANY(${[...referenceKeys]}::text[])),'{}'::jsonb)
          ELSE '{}'::jsonb END AS findings
      FROM encounters e JOIN appointments a ON a.clinic_id=e.clinic_id AND a.id=e.appointment_id
      JOIN staff_profiles d ON d.clinic_id=a.clinic_id AND d.id=a.staff_id JOIN services s ON s.clinic_id=a.clinic_id AND s.id=a.service_id
      WHERE e.clinic_id=app_clinic() AND a.patient_id=${visit.patientId}::uuid AND a.id<>${visit.id}::uuid AND e.signed_at IS NOT NULL
      AND a.starts_at<=${visit.startsAt} AND (cardinality(${member.branchIds}::uuid[])=0 OR a.branch_id=ANY(${member.branchIds}::uuid[]))
      AND (${provider}::uuid IS NULL OR d.membership_id=${provider}::uuid) ORDER BY a.starts_at DESC LIMIT 6`:[];
    await log(tx,clinicId,actor.id,clinical?"encounter.viewed":"encounter.vitals_viewed","appointment",visit.id);
    return {
      visit: {id:visit.id, patient:visit.patient, uhid:visit.uhid, doctor:visit.doctor, service:visit.service, clinic:visit.clinic,
        branch:visit.branch, startsAt:visit.startsAt, timezone:visit.timezone,currency:visit.currency,
        title:packs[visit.packKey as PackKey].terminology.encounter,pack:visit.packKey},
      role:member.role, signedAt:encounter?.signedAt ?? null, version:encounter?.version ?? 0,
      document,fields:template?.fields??[],templateVersion:template?.version??null,
      investigations,attachments,reminder,treatment,history,historyFields,
      canManageClinicalRecords:member.role==="doctor" && member.permissions.includes("clinical.write"),
      vitals:showVitals ? (vitals ?? {measurements:vitalMeasurements.parse({}),version:0,recordedAt:null,recordedBy:null}) : null,
      canWrite:member.role==="doctor" && member.permissions.includes("clinical.write") && visit.status==="arrived",
      canRecordVitals:member.permissions.includes("vitals.write") && visit.status==="arrived",
    };
  });
}

export function saveVitals(actor: Actor, clinicId: string, input: unknown) {
  return clinicAction(actor,clinicId,"vitals.write",async (tx,member)=>{
    const data = vitalInput.parse(input);
    const visit = await readVisit(tx,member,data.appointmentId,true);
    check(visit.status==="arrived",409,"Vitals are editable while the patient is checked in.");
    const encounter = await ensureEncounter(tx,visit,actor,clinicId);
    check(!encounter.signedAt,409,"The consultation is signed.");
    const [previous] = await tx.$queryRaw<{version:number}[]>`SELECT version FROM encounter_vitals
      WHERE clinic_id=app_clinic() AND encounter_id=${encounter.id}::uuid`;
    checkClinicalVersion(previous?.version ?? 0,data.version);
    check(previous || Object.values(data.measurements).some((reading)=>reading!==null),400,"Enter at least one measurement.");
    const [record] = await tx.$queryRaw<{version:number}[]>`INSERT INTO encounter_vitals(clinic_id,encounter_id,measurements,version,recorded_by)
      VALUES(app_clinic(),${encounter.id}::uuid,${JSON.stringify(data.measurements)}::jsonb,1,${actor.id}::uuid)
      ON CONFLICT(clinic_id,encounter_id) DO UPDATE SET measurements=excluded.measurements,version=encounter_vitals.version+1,
        recorded_by=excluded.recorded_by,recorded_at=now() RETURNING version`;
    await log(tx,clinicId,actor.id,"encounter.vitals_saved","encounter",encounter.id);
    await event(tx,clinicId,"encounter.vitals_saved",{encounterId:encounter.id});
    return record;
  });
}

export function saveConsultation(actor: Actor, clinicId: string, input: unknown) {
  return clinicAction(actor,clinicId,"clinical.write",async (tx,member)=>{
    check(member.role==="doctor",403,"Only the assigned doctor can edit this consultation.");
    const data = draftInput.parse(input);
    const visit = await readVisit(tx,member,data.appointmentId,true);
    check(visit.status==="arrived",409,"A checked-in patient is required to save the draft.");
    const encounter = await ensureEncounter(tx,visit,actor,clinicId);
    check(!encounter.signedAt,409,"The consultation is signed.");
    checkClinicalVersion(encounter.version,data.version);
    await validateTemplate(tx,visit,encounter.templateVersion,data,false);
    const [saved] = await tx.$queryRaw<{version:number}[]>`
      UPDATE encounters SET document=${JSON.stringify(data.document)}::jsonb,version=version+1,updated_at=now()
      WHERE clinic_id=app_clinic() AND id=${encounter.id}::uuid RETURNING version`;
    await log(tx,clinicId,actor.id,"encounter.draft_saved","encounter",encounter.id);
    await event(tx,clinicId,"encounter.draft_saved",{encounterId:encounter.id});
    return saved;
  });
}

export function completeConsultation(actor: Actor, clinicId: string, input: unknown) {
  return clinicAction(actor,clinicId,"clinical.write",async (tx,member)=>{
    check(member.role==="doctor",403,"Only the assigned doctor can sign this consultation.");
    const data = completionInput.parse(input);
    const visit = await readVisit(tx,member,data.appointmentId,true);
    const previous = await readEncounter(tx,visit.id);
    if (previous?.signedAt) {
      if ("document" in data) {
        const stored = await readDocument(tx,previous.id);
        check(isDeepStrictEqual(stored,data.document),409,"The consultation is already signed. Your changes were not applied.");
      }
      const [invoice] = await tx.$queryRaw<{id:string}[]>`SELECT id FROM invoices WHERE clinic_id=app_clinic() AND encounter_id=${previous.id}::uuid`;
      check(invoice,409,"The signed consultation is missing its linked invoice.");
      return {encounterId:previous.id,invoiceId:invoice.id};
    }
    check(visit.status==="arrived",409,"The patient must be checked in before signing.");
    check("document" in data,400,"Submit the consultation form before signing.");
    const document = signingDocument.parse(data.document);
    const today = DateTime.now().setZone(visit.timezone).toISODate()!;
    check(!document.followUp || document.followUp>=today,400,"Choose a follow-up date on or after today.");
    const encounter = previous ?? await ensureEncounter(tx,visit,actor,clinicId);
    checkClinicalVersion(encounter.version,data.version);
    await validateTemplate(tx,visit,encounter.templateVersion,{...data,document},true);
    const treatmentCharge=await getTreatmentCharge(tx,visit);
    const charge=treatmentCharge??{description:visit.service,price:visit.price,tax:visit.tax};
    const prescription: Prescription = {
      clinic:visit.clinic,branch:visit.branch,address:visit.address,phone:visit.phone,patient:visit.patient,
      uhid:visit.uhid,doctor:visit.doctor,qualifications:visit.qualifications,timezone:visit.timezone,
      medications:document.medications,patientInstructions:document.patientInstructions,followUp:document.followUp,
    };
    await tx.$executeRaw`UPDATE encounters SET document=${JSON.stringify(document)}::jsonb,prescription=${JSON.stringify(prescription)}::jsonb,
      signed_by=${actor.id}::uuid,signed_at=now(),updated_at=now(),version=version+1
      WHERE clinic_id=app_clinic() AND id=${encounter.id}::uuid`;
    await transitionAppointment(tx,clinicId,actor.id,visit.id,visit.status,"completed");

    const total = invoiceTotals(charge.price,charge.tax);
    const [invoice] = await tx.$queryRaw<{id:string}[]>`INSERT INTO invoices(clinic_id,appointment_id,patient_id,encounter_id,subtotal_minor,tax_minor,currency)
      VALUES(app_clinic(),${visit.id}::uuid,${visit.patientId}::uuid,${encounter.id}::uuid,${total.subtotal},${total.tax},${visit.currency}) RETURNING id`;
    await tx.$executeRaw`INSERT INTO invoice_items(clinic_id,invoice_id,service_id,description,quantity,unit_price_minor)
      VALUES(app_clinic(),${invoice.id}::uuid,${visit.serviceId}::uuid,${charge.description},1,${charge.price})`;
    if(treatmentCharge)await finishTreatmentSession(tx,actor,clinicId,visit,invoice.id,treatmentCharge);
    await log(tx,clinicId,actor.id,"encounter.signed","encounter",encounter.id);
    await log(tx,clinicId,actor.id,"invoice.issued","invoice",invoice.id);
    if(document.followUpSms) await queueFollowUp(tx,clinicId,actor,visit,encounter.id,document.followUp);
    await event(tx,clinicId,"encounter.completed",{encounterId:encounter.id,appointmentId:visit.id,invoiceId:invoice.id});
    await event(tx,clinicId,"invoice.issued",{invoiceId:invoice.id});
    return {encounterId:encounter.id,invoiceId:invoice.id};
  });
}

export function getPrescription(actor: Actor, clinicId: string, appointmentId: string) {
  appointmentId=z.uuid().parse(appointmentId);
  return clinicAction(actor,clinicId,"clinical.read",async (tx,member)=>{
    const visit = await readVisit(tx,member,appointmentId,false);
    const [entry] = await tx.$queryRaw<{id:string; signedAt:Date; prescription:Prescription}[]>`
      SELECT id,signed_at AS "signedAt",prescription FROM encounters
      WHERE clinic_id=app_clinic() AND appointment_id=${visit.id}::uuid AND signed_at IS NOT NULL`;
    check(entry,404,notFound);
    await log(tx,clinicId,actor.id,"prescription.viewed","encounter",entry.id);
    return entry;
  });
}


