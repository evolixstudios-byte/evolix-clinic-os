import type { Transaction } from "@clinicos/db";
import { z } from "zod";
import { check, clinicAction, event, log, notFound, type Actor } from "./access";
import { readEncounter, readVisit, type Visit } from "./consultation-access";
import { followUpSchedule } from "./follow-up-schedule";

export type FollowUpReminder={
  date:string;scheduledAt:Date;sentAt:Date|null;
  status:"scheduled"|"sending"|"sent"|"retrying"|"failed"|"cancelled"|"skipped";
};

export async function queueFollowUp(tx:Transaction,clinicId:string,actor:Actor,visit:Visit,encounterId:string,date:string) {
  check(/^\+[1-9]\d{9,14}$/.test(visit.patientPhone),400,"Confirm a valid patient mobile number before scheduling a reminder.");
  const {sendAt,expiresAt}=followUpSchedule(date,visit.timezone);
  const [outbox]=await tx.$queryRaw<{id:string}[]>`INSERT INTO outbox_events(clinic_id,type,payload,available_at)
    VALUES(app_clinic(),'encounter.follow_up','{}',${sendAt}) RETURNING id`;
  await tx.$executeRaw`INSERT INTO follow_up_reminders(clinic_id,encounter_id,outbox_id,follow_up_date,expires_at,consent_phone,consented_by)
    VALUES(app_clinic(),${encounterId}::uuid,${outbox.id}::uuid,${date}::date,${expiresAt},${visit.patientPhone},${actor.id}::uuid)`;
  await log(tx,clinicId,actor.id,"follow_up.scheduled","encounter",encounterId);
}

export async function readFollowUp(tx:Transaction,encounterId:string) {
  const [reminder]=await tx.$queryRaw<FollowUpReminder[]>`
    SELECT r.follow_up_date::text AS date,o.available_at AS "scheduledAt",m.sent_at AS "sentAt",
      CASE WHEN r.cancelled_at IS NOT NULL THEN 'cancelled'
        WHEN m.status='sent' THEN 'sent'
        WHEN o.processed_at IS NOT NULL THEN 'skipped'
        WHEN m.status='queued' THEN 'sending'
        WHEN o.attempts>=5 THEN 'failed'
        WHEN m.status='failed' THEN 'retrying'
        ELSE 'scheduled' END AS status
    FROM follow_up_reminders r JOIN outbox_events o ON o.clinic_id=r.clinic_id AND o.id=r.outbox_id
    LEFT JOIN messages m ON m.clinic_id=r.clinic_id AND m.event_id=r.outbox_id
    WHERE r.clinic_id=app_clinic() AND r.encounter_id=${encounterId}::uuid`;
  return reminder??null;
}

export function cancelFollowUp(actor:Actor,clinicId:string,input:unknown) {
  const data=z.object({appointmentId:z.uuid()}).parse(input);
  return clinicAction(actor,clinicId,"clinical.write",async(tx,member)=>{
    check(member.role==="doctor",403,"Only the assigned doctor can stop this reminder.");
    const visit=await readVisit(tx,member,data.appointmentId,true);
    const encounter=await readEncounter(tx,visit.id);
    check(encounter?.signedAt,404,notFound);
    const [reminder]=await tx.$queryRaw<{outboxId:string;cancelledAt:Date|null;processedAt:Date|null}[]>`
      SELECT r.outbox_id AS "outboxId",r.cancelled_at AS "cancelledAt",o.processed_at AS "processedAt"
      FROM follow_up_reminders r JOIN outbox_events o ON o.clinic_id=r.clinic_id AND o.id=r.outbox_id
      WHERE r.clinic_id=app_clinic() AND r.encounter_id=${encounter.id}::uuid FOR UPDATE OF o`;
    check(reminder,404,notFound);
    if(reminder.cancelledAt)return {cancelled:true};
    const [message]=await tx.$queryRaw<{status:string}[]>`SELECT status FROM messages WHERE clinic_id=app_clinic() AND event_id=${reminder.outboxId}::uuid`;
    check(!reminder.processedAt&&message?.status!=="queued",409,"This reminder is sending or has already been processed.");
    await tx.$executeRaw`UPDATE follow_up_reminders SET cancelled_at=now() WHERE clinic_id=app_clinic() AND encounter_id=${encounter.id}::uuid`;
    await tx.$executeRaw`UPDATE outbox_events SET processed_at=now() WHERE clinic_id=app_clinic() AND id=${reminder.outboxId}::uuid`;
    await log(tx,clinicId,actor.id,"follow_up.cancelled","encounter",encounter.id);
    await event(tx,clinicId,"follow_up.cancelled",{encounterId:encounter.id});
    return {cancelled:true};
  });
}

