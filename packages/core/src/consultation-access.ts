import type { Transaction } from "@clinicos/db";
import { check, checkBranch, event, log, notFound, type Actor, type Member } from "./access";
import {encounterForm} from "./form-templates";

export type Visit = {
  id: string; status: string; startsAt: Date; branchId: string; staffId:string; patientId: string; patient: string; uhid: string;
  serviceId: string; service: string; packKey: string; price: number; tax: number; membershipId: string;
  patientPhone: string; doctor: string; qualifications: string[]; clinic: string; branch: string; address: string | null; phone: string | null;
  currency: string; timezone: string;
};
export type Encounter = {id: string; version: number; templateVersion:number; signedAt: Date | null};

export async function readVisit(tx: Transaction, member: Member, appointmentId: string, lock: boolean) {
  if (lock) {
    const [row] = await tx.$queryRaw<{id:string}[]>`SELECT id FROM appointments WHERE clinic_id=app_clinic() AND id=${appointmentId}::uuid FOR UPDATE`;
    check(row,404,notFound);
  }
  const [visit] = await tx.$queryRaw<Visit[]>`
    SELECT a.id,a.status,a.starts_at AS "startsAt",a.branch_id AS "branchId",a.staff_id AS "staffId",p.id AS "patientId",
      concat_ws(' ',p.first_name,nullif(p.last_name,'')) AS patient,p.uhid::text,p.phone AS "patientPhone",
      s.id AS "serviceId",s.name AS service,s.pack_key AS "packKey",s.price_minor AS price,s.tax_basis_points AS tax,
      d.membership_id AS "membershipId",d.display_name AS doctor,d.qualification AS qualifications,
      c.name AS clinic,b.name AS branch,b.address,b.phone,trim(c.currency) AS currency,c.timezone
    FROM appointments a JOIN patients p ON p.clinic_id=a.clinic_id AND p.id=a.patient_id
    JOIN services s ON s.clinic_id=a.clinic_id AND s.id=a.service_id
    JOIN staff_profiles d ON d.clinic_id=a.clinic_id AND d.id=a.staff_id
    JOIN branches b ON b.clinic_id=a.clinic_id AND b.id=a.branch_id JOIN clinics c ON c.id=a.clinic_id
    WHERE a.clinic_id=app_clinic() AND a.id=${appointmentId}::uuid`;
  check(visit,404,notFound);
  checkBranch(member,visit.branchId);
  if (member.role==="doctor") check(member.membershipId===visit.membershipId,404,notFound);
  return visit;
}

export async function readEncounter(tx: Transaction, appointmentId: string) {
  const [encounter] = await tx.$queryRaw<Encounter[]>`SELECT id,version,template_version AS "templateVersion",signed_at AS "signedAt"
    FROM encounters WHERE clinic_id=app_clinic() AND appointment_id=${appointmentId}::uuid`;
  return encounter;
}

export async function ensureEncounter(tx: Transaction, visit: Visit, actor: Actor, clinicId: string) {
  const previous = await readEncounter(tx,visit.id);
  if(previous) return previous;
  const template = await encounterForm(tx,visit.packKey);
  const [created] = await tx.$queryRaw<Encounter[]>`INSERT INTO encounters(clinic_id,appointment_id,pack_key,template_version,opened_by)
    VALUES(app_clinic(),${visit.id}::uuid,${visit.packKey},${template.version},${actor.id}::uuid)
    RETURNING id,version,template_version AS "templateVersion",signed_at AS "signedAt"`;
  await log(tx,clinicId,actor.id,"encounter.opened","encounter",created.id);
  await event(tx,clinicId,"encounter.opened",{encounterId:created.id,appointmentId:visit.id});
  return created;
}


