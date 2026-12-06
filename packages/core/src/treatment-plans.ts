import {DateTime} from "luxon";
import type {Transaction} from "@clinicos/db";
import {packs,type PackKey,type TreatmentConfig} from "@clinicos/packs";
import {z} from "zod";
import {check,checkBranch,clinicAction,event,log,notFound,type Actor,type Member} from "./access";
import {readVisit,type Visit} from "./consultation-access";
import {sessionCharge} from "./treatment-charge";
import {queueTreatmentRecall,recallRule} from "./treatment-recall";
import {defaultForm} from "./form-templates";

const planInput=z.object({
  appointmentId:z.uuid(),title:z.string().trim().min(2).max(120),
  items:z.array(z.object({serviceId:z.uuid(),target:z.string().max(60),details:z.array(z.string().max(30)).max(6),
    quantity:z.number().int().min(1).max(60),package:z.boolean(),packagePrice:z.number().int().positive().max(100000000).optional()})).min(1).max(10),
});

type Plan={id:string;title:string;acceptedAt:Date|null;acceptedName:string|null;completedAt:Date|null;staffId:string;branchId:string;patientId:string};
type PlanItem={id:string;planId:string;title:string;serviceId:string;target:{label:string;details:string[]};quantity:number;price:number;
  packageName:string|null;packagePrice:number|null;used:number|null;packageTotal:number|null;expiresOn:string|null;paid:boolean|null};
type PlanSession={itemId:string;appointmentId:string;startsAt:Date;status:string;observations:Record<string,string>|null};

function configFor(packKey:string):TreatmentConfig|null {
  return Object.hasOwn(packs,packKey)?packs[packKey as PackKey].treatment:null;
}
async function treatmentServices(tx:Transaction,visit:Visit,slugs:readonly string[]) {
  return tx.$queryRaw<{id:string;name:string;slug:string;price:number;tax:number}[]>`
    SELECT s.id,s.name,s.slug,s.price_minor AS price,s.tax_basis_points AS tax FROM services s
    JOIN staff_services ss ON ss.clinic_id=s.clinic_id AND ss.service_id=s.id
    WHERE s.clinic_id=app_clinic() AND s.pack_key=${visit.packKey} AND ss.staff_id=${visit.staffId}::uuid
      AND s.slug=ANY(${[...slugs]}::text[]) ORDER BY s.name`;
}

export async function consultationTreatment(tx:Transaction,visit:Visit) {
  const config=configFor(visit.packKey);
  if(!config)return null;
  const plans=await tx.$queryRaw<(Plan&{recallDate:string|null;recallStatus:string|null;recallSentAt:Date|null})[]>`
    SELECT p.id,p.title,p.accepted_at AS "acceptedAt",p.accepted_name AS "acceptedName",p.completed_at AS "completedAt",
      p.staff_id AS "staffId",p.branch_id AS "branchId",p.patient_id AS "patientId",r.due_date::text AS "recallDate",m.sent_at AS "recallSentAt",
      CASE WHEN r.plan_id IS NULL THEN NULL WHEN r.cancelled_at IS NOT NULL THEN 'cancelled'
        WHEN m.status='sent' THEN 'sent' WHEN o.processed_at IS NOT NULL THEN 'skipped'
        WHEN m.status='queued' THEN 'sending' WHEN o.attempts>=5 THEN 'failed' WHEN m.status='failed' THEN 'retrying'
        WHEN o.id IS NOT NULL THEN 'scheduled' WHEN p.completed_at IS NOT NULL THEN 'skipped' ELSE 'awaiting completion' END AS "recallStatus"
    FROM treatment_plans p LEFT JOIN treatment_recalls r ON r.clinic_id=p.clinic_id AND r.plan_id=p.id
    LEFT JOIN outbox_events o ON o.clinic_id=r.clinic_id AND o.id=r.outbox_id
    LEFT JOIN messages m ON m.clinic_id=r.clinic_id AND m.event_id=r.outbox_id
    WHERE p.clinic_id=app_clinic() AND p.patient_id=${visit.patientId}::uuid AND p.staff_id=${visit.staffId}::uuid AND p.branch_id=${visit.branchId}::uuid
      AND p.pack_key=${visit.packKey} ORDER BY p.created_at DESC`;
  const planIds=plans.map(plan=>plan.id);
  const items=planIds.length?await tx.$queryRaw<PlanItem[]>`
    SELECT t.id,t.plan_id AS "planId",t.title,t.service_id AS "serviceId",t.target,t.quantity,t.unit_price_minor AS price,
      t.package_name AS "packageName",t.package_price_minor AS "packagePrice",b.sessions_used AS used,b.sessions_total AS "packageTotal",
      b.expires_on::text AS "expiresOn",(i.paid_minor=i.subtotal_minor+i.tax_minor) AS paid
    FROM treatment_plan_items t LEFT JOIN package_balances b ON b.clinic_id=t.clinic_id AND b.plan_id=t.plan_id AND b.item_id=t.id
    LEFT JOIN invoices i ON i.clinic_id=b.clinic_id AND i.id=b.invoice_id
    WHERE t.clinic_id=app_clinic() AND t.plan_id=ANY(${planIds}::uuid[]) ORDER BY t.title,t.id`:[];
  const sessions=planIds.length?await tx.$queryRaw<PlanSession[]>`SELECT t.item_id AS "itemId",t.appointment_id AS "appointmentId",
      a.starts_at AS "startsAt",a.status,e.document->'observations' AS observations
    FROM treatment_sessions t JOIN appointments a ON a.clinic_id=t.clinic_id AND a.id=t.appointment_id
    LEFT JOIN encounters e ON e.clinic_id=t.clinic_id AND e.appointment_id=t.appointment_id AND e.signed_at IS NOT NULL
    WHERE t.clinic_id=app_clinic() AND t.plan_id=ANY(${planIds}::uuid[]) ORDER BY a.starts_at`:[];
  return {config,recall:await recallRule(tx,visit.packKey),measurements:defaultForm(visit.packKey).fields.filter(field=>config.measuredFields.includes(field.key)),
    services:await treatmentServices(tx,visit,config.serviceSlugs),plans:plans.map(plan=>({
    id:plan.id,title:plan.title,acceptedAt:plan.acceptedAt,acceptedName:plan.acceptedName,completedAt:plan.completedAt,
    recallStatus:plan.recallStatus,recallDate:plan.recallDate,recallSentAt:plan.recallSentAt,
    items:items.filter(item=>item.planId===plan.id).map(item=>({...item,sessions:sessions.filter(session=>session.itemId===item.id)})),
  }))};
}

export function createTreatmentPlan(actor:Actor,clinicId:string,input:unknown) {
  const data=planInput.parse(input);
  return clinicAction(actor,clinicId,"clinical.write",async(tx,member)=>{
    check(member.role==="doctor",403,"Only the assigned clinician can propose a treatment plan.");
    const visit=await readVisit(tx,member,data.appointmentId,true);
    check(visit.status==="arrived"||visit.status==="completed",409,"Open a checked-in or completed consultation to create a plan.");
    const config=configFor(visit.packKey);
    check(config,409,"This service has no specialty treatment pack.");
    const services=await treatmentServices(tx,visit,config.serviceSlugs);
    const items=data.items.map(item=>{
      const service=services.find(entry=>entry.id===item.serviceId);
      const target=config.targets.find(choice=>choice.value===item.target);
      const details=item.details.map(value=>config.details.find(choice=>choice.value===value));
      check(target&&details.every(Boolean)&&new Set(item.details).size===item.details.length&&
        details.length<=config.detailLimit&&(config.detailLimit!==1||details.length===1),400,"Choose a valid treatment target.");
      check(service,404,"Choose a treatment service offered by this clinician.");
      check(!item.package||item.packagePrice,400,"Enter the clinic's agreed package price.");
      const offer=item.package?{...config.offer,price:item.packagePrice!}:null;
      check(!offer||offer.serviceSlug===service.slug,400,"Choose the service covered by this package.");
      return {service,target:{label:target.label,details:details.map(detail=>detail!.label)},quantity:offer?.sessions??item.quantity,offer};
    });
    const [plan]=await tx.$queryRaw<{id:string}[]>`INSERT INTO treatment_plans(clinic_id,origin_appointment_id,patient_id,staff_id,branch_id,pack_key,title)
      VALUES(app_clinic(),${visit.id}::uuid,${visit.patientId}::uuid,${visit.staffId}::uuid,${visit.branchId}::uuid,${visit.packKey},${data.title}) RETURNING id`;
    for(const {service,target,quantity,offer} of items){
      await tx.$executeRaw`INSERT INTO treatment_plan_items(clinic_id,plan_id,service_id,title,target,quantity,unit_price_minor,tax_basis_points,package_name,package_price_minor,package_valid_days)
        VALUES(app_clinic(),${plan.id}::uuid,${service.id}::uuid,${service.name},${JSON.stringify(target)}::jsonb,${quantity},
          ${service.price},${service.tax},${offer?.name??null},${offer?.price??null},${offer?.validDays??null})`;
    }
    await log(tx,clinicId,actor.id,"treatment.proposed","treatment_plan",plan.id);
    await event(tx,clinicId,"treatment.proposed",{planId:plan.id});
    return plan;
  });
}

export function acceptTreatmentPlan(actor:Actor,clinicId:string,input:unknown) {
  const data=z.object({planId:z.uuid(),acceptedName:z.string().trim().min(2).max(120),consent:z.literal(true)}).parse(input);
  return clinicAction(actor,clinicId,"clinical.write",async(tx,member)=>{
    check(member.role==="doctor",403,"Only the assigned clinician can record plan acceptance.");
    const [plan]=await tx.$queryRaw<Plan[]>`SELECT p.id,p.branch_id AS "branchId",p.accepted_at AS "acceptedAt",p.accepted_name AS "acceptedName"
      FROM treatment_plans p JOIN staff_profiles d ON d.clinic_id=p.clinic_id AND d.id=p.staff_id
      WHERE p.clinic_id=app_clinic() AND p.id=${data.planId}::uuid AND d.membership_id=${member.membershipId}::uuid FOR UPDATE OF p`;
    check(plan,404,notFound);
    checkBranch(member,plan.branchId);
    if(plan.acceptedAt){
      check(plan.acceptedName===data.acceptedName,409,"This plan already has recorded acceptance.");
      return {id:plan.id};
    }
    await tx.$executeRaw`UPDATE treatment_plans SET accepted_at=now(),accepted_name=${data.acceptedName},accepted_by=${actor.id}::uuid
      WHERE clinic_id=app_clinic() AND id=${plan.id}::uuid`;
    await log(tx,clinicId,actor.id,"treatment.accepted","treatment_plan",plan.id);
    await event(tx,clinicId,"treatment.accepted",{planId:plan.id});
    return {id:plan.id};
  });
}

export async function schedulableTreatment(tx:Transaction,member:Member,itemId:string,date:string,lock=false) {
  check(member.role==="doctor",403,"Only the assigned clinician can schedule this treatment.");
  const [item]=await tx.$queryRaw<(Plan&{itemId:string;serviceId:string;quantity:number})[]>`
    SELECT p.id,p.patient_id AS "patientId",p.branch_id AS "branchId",p.staff_id AS "staffId",p.accepted_at AS "acceptedAt",
      p.completed_at AS "completedAt",i.id AS "itemId",i.service_id AS "serviceId",i.quantity
    FROM treatment_plan_items i JOIN treatment_plans p ON p.clinic_id=i.clinic_id AND p.id=i.plan_id
    JOIN staff_profiles d ON d.clinic_id=p.clinic_id AND d.id=p.staff_id
    WHERE i.clinic_id=app_clinic() AND i.id=${itemId}::uuid AND d.membership_id=${member.membershipId}::uuid`;
  check(item,404,notFound);
  checkBranch(member,item.branchId);
  if(lock)await tx.$queryRaw`SELECT id FROM treatment_plans WHERE clinic_id=app_clinic() AND id=${item.id}::uuid FOR UPDATE`;
  check(item.acceptedAt&&!item.completedAt,409,"Record plan acceptance before scheduling an open treatment item.");
  const [balance]=await tx.$queryRaw<{expiresOn:string}[]>`SELECT expires_on::text AS "expiresOn"
    FROM package_balances WHERE clinic_id=app_clinic() AND plan_id=${item.id}::uuid AND item_id=${item.itemId}::uuid`;
  check(!balance||date<=balance.expiresOn,409,"Choose a date within the package validity period.");
  const [capacity]=await tx.$queryRaw<{booked:number}[]>`SELECT count(*)::int AS booked FROM treatment_sessions s
    JOIN appointments a ON a.clinic_id=s.clinic_id AND a.id=s.appointment_id
    WHERE s.clinic_id=app_clinic() AND s.item_id=${item.itemId}::uuid AND a.status IN ('booked','arrived','completed')`;
  check(capacity.booked<item.quantity,409,"All appointments for this treatment item are already booked or completed.");
  return item;
}

export async function recordTreatmentBooking(tx:Transaction,actor:Actor,clinicId:string,appointmentId:string,item:Awaited<ReturnType<typeof schedulableTreatment>>) {
  await tx.$executeRaw`INSERT INTO treatment_sessions(clinic_id,appointment_id,plan_id,item_id,patient_id,staff_id,branch_id,service_id)
    VALUES(app_clinic(),${appointmentId}::uuid,${item.id}::uuid,${item.itemId}::uuid,${item.patientId}::uuid,
      ${item.staffId}::uuid,${item.branchId}::uuid,${item.serviceId}::uuid)`;
  await log(tx,clinicId,actor.id,"treatment.session_scheduled","appointment",appointmentId,{planId:item.id});
  await event(tx,clinicId,"treatment.session_scheduled",{planId:item.id,appointmentId});
}

type ChargeData={planId:string;itemId:string;title:string;price:number;tax:number;packageName:string|null;
  packagePrice:number|null;quantity:number;validDays:number|null;used:number|null;total:number|null;paid:boolean|null;expiresOn:string|null};

export async function getTreatmentCharge(tx:Transaction,visit:Visit) {
  const [session]=await tx.$queryRaw<{planId:string}[]>`SELECT plan_id AS "planId" FROM treatment_sessions
    WHERE clinic_id=app_clinic() AND appointment_id=${visit.id}::uuid`;
  if(!session)return null;
  await tx.$queryRaw`SELECT id FROM treatment_plans WHERE clinic_id=app_clinic() AND id=${session.planId}::uuid FOR UPDATE`;
  const [item]=await tx.$queryRaw<ChargeData[]>`
    SELECT t.plan_id AS "planId",t.item_id AS "itemId",i.title,i.unit_price_minor AS price,i.tax_basis_points AS tax,
      i.package_name AS "packageName",i.package_price_minor AS "packagePrice",i.quantity,i.package_valid_days AS "validDays",
      b.sessions_used AS used,b.sessions_total AS total,b.expires_on::text AS "expiresOn",
      (buy.paid_minor=buy.subtotal_minor+buy.tax_minor) AS paid
    FROM treatment_sessions t JOIN treatment_plan_items i ON i.clinic_id=t.clinic_id AND i.plan_id=t.plan_id AND i.id=t.item_id
    LEFT JOIN package_balances b ON b.clinic_id=t.clinic_id AND b.plan_id=t.plan_id AND b.item_id=t.item_id
    LEFT JOIN invoices buy ON buy.clinic_id=b.clinic_id AND buy.id=b.invoice_id
    WHERE t.clinic_id=app_clinic() AND t.appointment_id=${visit.id}::uuid`;
  check(item,409,"The treatment link for this visit is unavailable.");
  const today=DateTime.now().setZone(visit.timezone);
  const offer=item.packageName?{name:item.packageName,price:item.packagePrice!,sessions:item.quantity}:null;
  const balance=item.used===null?null:{paid:!!item.paid,active:!!item.expiresOn&&item.expiresOn>=today.toISODate()!,used:item.used,total:item.total!};
  return {
    ...sessionCharge({name:item.title,price:item.price,tax:item.tax,offer,balance}),
    planId:item.planId,itemId:item.itemId,
    packageAction:offer?(balance?"consume":"issue"):null,
    sessionsTotal:item.quantity,
    expiresOn:item.validDays?today.plus({days:item.validDays-1}).toISODate():null,
  };
}

export async function finishTreatmentSession(tx:Transaction,actor:Actor,clinicId:string,visit:Visit,invoiceId:string,charge:NonNullable<Awaited<ReturnType<typeof getTreatmentCharge>>>) {
  const visitId=visit.id;
  if(charge.packageAction==="issue"){
    await tx.$executeRaw`INSERT INTO package_balances(clinic_id,plan_id,item_id,invoice_id,sessions_total,sessions_used,expires_on)
      VALUES(app_clinic(),${charge.planId}::uuid,${charge.itemId}::uuid,${invoiceId}::uuid,${charge.sessionsTotal},1,${charge.expiresOn}::date)`;
  }else if(charge.packageAction==="consume"){
    await tx.$executeRaw`UPDATE package_balances SET sessions_used=sessions_used+1
      WHERE clinic_id=app_clinic() AND plan_id=${charge.planId}::uuid AND item_id=${charge.itemId}::uuid`;
  }
  await tx.$executeRaw`UPDATE treatment_sessions SET completed_at=now() WHERE clinic_id=app_clinic() AND appointment_id=${visitId}::uuid`;
  await log(tx,clinicId,actor.id,"treatment.session_completed","appointment",visitId,{planId:charge.planId,invoiceId});
  await event(tx,clinicId,"treatment.session_completed",{planId:charge.planId,appointmentId:visitId,invoiceId});
  const changed=await tx.$executeRaw`UPDATE treatment_plans p SET completed_at=now() WHERE p.clinic_id=app_clinic() AND p.id=${charge.planId}::uuid
    AND p.completed_at IS NULL AND NOT EXISTS (
      SELECT 1 FROM treatment_plan_items i WHERE i.clinic_id=p.clinic_id AND i.plan_id=p.id AND i.quantity>(
        SELECT count(*) FROM treatment_sessions s WHERE s.clinic_id=i.clinic_id AND s.plan_id=i.plan_id AND s.item_id=i.id AND s.completed_at IS NOT NULL
      )
    )`;
  if(changed){
    await queueTreatmentRecall(tx,actor,clinicId,visit,charge.planId);
    await log(tx,clinicId,actor.id,"treatment.completed","treatment_plan",charge.planId);
    await event(tx,clinicId,"treatment.completed",{planId:charge.planId,appointmentId:visitId});
  }
}

