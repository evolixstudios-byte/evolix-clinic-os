import type {Transaction} from "@clinicos/db";
import {packs,type PackKey} from "@clinicos/packs";
import {z} from "zod";
import {check,checkBranch,clinicAction,event,log,notFound,type Actor} from "./access";
import type {Visit} from "./consultation-access";
import {settingsPack} from "./form-templates";
import {recallSchedule} from "./recall-schedule";

type Rule={version:number;enabled:boolean;interval:number;unit:"days"|"months"};
export async function recallRule(tx:Transaction,packKey:string):Promise<Rule|null>{
  const defaults=packs[packKey as PackKey]?.treatment?.recall;
  if(!defaults)return null;
  const [stored]=await tx.$queryRaw<Rule[]>`SELECT enabled,version,interval_value AS interval,interval_unit AS unit
    FROM recall_rules WHERE clinic_id=app_clinic() AND pack_key=${packKey}`;
  return stored??{...defaults,enabled:true,version:0};
}

export function recallSettings(actor:Actor,clinicId:string){
  return clinicAction(actor,clinicId,"settings.read",async(tx,member)=>{
    const packKey=await settingsPack(tx);
    const rule=await recallRule(tx,packKey);
    return rule?{...rule,canWrite:member.permissions.includes("settings.write")}:null;
  });
}

export function saveRecallRule(actor:Actor,clinicId:string,input:unknown){
  const data=z.object({enabled:z.boolean(),version:z.number().int().nonnegative(),interval:z.number().int().min(1).max(730),unit:z.enum(["days","months"])}).parse(input);
  check(data.unit==="days"||data.interval<=24,400,"Choose a recall interval of 1 to 24 months.");
  return clinicAction(actor,clinicId,"settings.write",async tx=>{
    const packKey=await settingsPack(tx,true);
    const current=await recallRule(tx,packKey);
    check(current,409,"Automatic treatment recall is unavailable for this pack.");
    check(current.version===data.version,409,"Someone changed the recall rule. Reload before saving.");
    const next=data.version+1;
    await tx.$executeRaw`INSERT INTO recall_rules(clinic_id,pack_key,enabled,interval_value,interval_unit,version)
      VALUES(app_clinic(),${packKey},${data.enabled},${data.interval},${data.unit},${next})
      ON CONFLICT(clinic_id,pack_key) DO UPDATE SET enabled=excluded.enabled,interval_value=excluded.interval_value,
        interval_unit=excluded.interval_unit,version=excluded.version`;
    await log(tx,clinicId,actor.id,"recall.rule_saved","recall_rule",null,{packKey,enabled:data.enabled,interval:data.interval,unit:data.unit});
    await event(tx,clinicId,"recall.rule_saved",{packKey,version:next});
    return {version:next};
  });
}

export function changeRecallConsent(actor:Actor,clinicId:string,input:unknown){
  const data=z.object({planId:z.uuid(),consent:z.boolean()}).parse(input);
  return clinicAction(actor,clinicId,"clinical.write",async(tx,member)=>{
    check(member.role==="doctor",403,"Only the assigned clinician can manage this recall.");
    const [plan]=await tx.$queryRaw<{branchId:string;packKey:string;phone:string;acceptedAt:Date|null;completedAt:Date|null}[]>`
      SELECT p.branch_id AS "branchId",p.pack_key AS "packKey",patients.phone,p.accepted_at AS "acceptedAt",p.completed_at AS "completedAt"
      FROM treatment_plans p JOIN patients ON patients.clinic_id=p.clinic_id AND patients.id=p.patient_id
      JOIN staff_profiles s ON s.clinic_id=p.clinic_id AND s.id=p.staff_id
      WHERE p.clinic_id=app_clinic() AND p.id=${data.planId}::uuid AND s.membership_id=${member.membershipId}::uuid FOR UPDATE OF p`;
    check(plan,404,notFound);
    checkBranch(member,plan.branchId);
    const [record]=await tx.$queryRaw<{outboxId:string|null;cancelledAt:Date|null;phone:string}[]>`
      SELECT outbox_id AS "outboxId",cancelled_at AS "cancelledAt",consent_phone AS phone
      FROM treatment_recalls WHERE clinic_id=app_clinic() AND plan_id=${data.planId}::uuid`;
    if(data.consent){
      check(plan.acceptedAt&&!plan.completedAt,409,"Record recall consent on an accepted plan before its final session.");
      check((await recallRule(tx,plan.packKey))?.enabled,409,"This clinic has turned off automatic recalls.");
      check(/^\+[1-9]\d{9,14}$/.test(plan.phone),400,"Confirm a valid patient mobile number before recording consent.");
      if(record&&!record.cancelledAt&&record.phone===plan.phone)return {consent:true};
      await tx.$executeRaw`INSERT INTO treatment_recalls(clinic_id,plan_id,consent_phone,consented_by)
        VALUES(app_clinic(),${data.planId}::uuid,${plan.phone},${actor.id}::uuid)
        ON CONFLICT(clinic_id,plan_id) DO UPDATE SET consent_phone=excluded.consent_phone,
          consented_by=excluded.consented_by,consented_at=now(),cancelled_at=NULL`;
    }else{
      check(record,404,notFound);
      if(record.cancelledAt)return {consent:false};
      if(record.outboxId){
        const [outbox]=await tx.$queryRaw<{processedAt:Date|null}[]>`SELECT processed_at AS "processedAt" FROM outbox_events
          WHERE clinic_id=app_clinic() AND id=${record.outboxId}::uuid FOR UPDATE`;
        const [message]=await tx.$queryRaw<{status:string}[]>`SELECT status FROM messages WHERE clinic_id=app_clinic() AND event_id=${record.outboxId}::uuid`;
        check(!outbox?.processedAt&&message?.status!=="queued",409,"This recall is sending or has already been processed.");
        await tx.$executeRaw`UPDATE outbox_events SET processed_at=now() WHERE clinic_id=app_clinic() AND id=${record.outboxId}::uuid`;
      }
      await tx.$executeRaw`UPDATE treatment_recalls SET cancelled_at=now() WHERE clinic_id=app_clinic() AND plan_id=${data.planId}::uuid`;
    }
    const action=data.consent?"recall.consent_recorded":"recall.cancelled";
    await log(tx,clinicId,actor.id,action,"treatment_plan",data.planId);
    await event(tx,clinicId,action,{planId:data.planId});
    return {consent:data.consent};
  });
}

export async function queueTreatmentRecall(tx:Transaction,actor:Actor,clinicId:string,visit:Visit,planId:string){
  const [consent]=await tx.$queryRaw<{phone:string}[]>`SELECT consent_phone AS phone FROM treatment_recalls
    WHERE clinic_id=app_clinic() AND plan_id=${planId}::uuid AND cancelled_at IS NULL AND outbox_id IS NULL`;
  if(!consent||consent.phone!==visit.patientPhone)return;
  const rule=await recallRule(tx,visit.packKey);
  if(!rule?.enabled)return;
  const {date,sendAt,expiresAt}=recallSchedule(rule,visit.timezone);
  const [outbox]=await tx.$queryRaw<{id:string}[]>`INSERT INTO outbox_events(clinic_id,type,payload,available_at)
    VALUES(app_clinic(),'treatment.recall','{}',${sendAt}) RETURNING id`;
  await tx.$executeRaw`UPDATE treatment_recalls SET outbox_id=${outbox.id}::uuid,due_date=${date}::date,expires_at=${expiresAt}
    WHERE clinic_id=app_clinic() AND plan_id=${planId}::uuid`;
  await log(tx,clinicId,actor.id,"recall.scheduled","treatment_plan",planId);
}
