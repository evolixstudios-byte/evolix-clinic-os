import type { Transaction } from "@clinicos/db";
import { z } from "zod";
import { check, clinicAction, event, log, notFound, type Actor } from "./access";
import { ensureEncounter, readEncounter, readVisit } from "./consultation-access";

const createInput=z.object({
  appointmentId:z.uuid(),kind:z.enum(["lab","imaging"]),name:z.string().trim().min(2).max(160),
  instructions:z.string().trim().max(2000).default(""),
});
const updateInput=z.object({
  appointmentId:z.uuid(),orderId:z.uuid(),status:z.enum(["in_progress","completed","cancelled"]),
  resultNotes:z.string().trim().max(3000).default(""),
});

export type InvestigationOrder={
  id:string;kind:"lab"|"imaging";name:string;instructions:string;status:"ordered"|"in_progress"|"completed"|"cancelled";
  resultNotes:string;orderedAt:Date;completedAt:Date|null;
};

export function listInvestigations(tx:Transaction,encounterId:string) {
  return tx.$queryRaw<InvestigationOrder[]>`SELECT id,kind,name,instructions,status,result_notes AS "resultNotes",
    ordered_at AS "orderedAt",completed_at AS "completedAt"
    FROM investigation_orders WHERE clinic_id=app_clinic() AND encounter_id=${encounterId}::uuid ORDER BY ordered_at,id`;
}

export function createInvestigation(actor:Actor,clinicId:string,input:unknown) {
  const data=createInput.parse(input);
  return clinicAction(actor,clinicId,"clinical.write",async(tx,member)=>{
    check(member.role==="doctor",403,"Only the assigned doctor can order investigations.");
    const visit=await readVisit(tx,member,data.appointmentId,true);
    check(visit.status==="arrived",409,"Place investigation orders while the consultation is open.");
    const encounter=await ensureEncounter(tx,visit,actor,clinicId);
    const [order]=await tx.$queryRaw<{id:string}[]>`INSERT INTO investigation_orders(clinic_id,encounter_id,kind,name,instructions,ordered_by)
      VALUES(app_clinic(),${encounter.id}::uuid,${data.kind},${data.name},${data.instructions},${actor.id}::uuid) RETURNING id`;
    await log(tx,clinicId,actor.id,"investigation.ordered","investigation",order.id);
    await event(tx,clinicId,"investigation.ordered",{encounterId:encounter.id,orderId:order.id});
    return order;
  });
}

export function updateInvestigation(actor:Actor,clinicId:string,input:unknown) {
  const data=updateInput.parse(input);
  return clinicAction(actor,clinicId,"clinical.write",async(tx,member)=>{
    check(member.role==="doctor",403,"Only the assigned doctor can update this investigation.");
    const visit=await readVisit(tx,member,data.appointmentId,true);
    const encounter=await readEncounter(tx,visit.id);
    check(encounter,404,notFound);
    const [order]=await tx.$queryRaw<{id:string;status:InvestigationOrder["status"];resultNotes:string}[]>`
      SELECT id,status,result_notes AS "resultNotes" FROM investigation_orders
      WHERE clinic_id=app_clinic() AND encounter_id=${encounter.id}::uuid AND id=${data.orderId}::uuid`;
    check(order,404,notFound);
    if(order.status===data.status&&order.resultNotes===data.resultNotes) return {id:order.id};
    check(order.status==="ordered" || (order.status==="in_progress"&&data.status!=="in_progress"),409,"This investigation has closed.");
    if(data.status==="completed"&&!data.resultNotes) {
      const [file]=await tx.$queryRaw<{id:string}[]>`SELECT id FROM clinical_attachments
        WHERE clinic_id=app_clinic() AND encounter_id=${encounter.id}::uuid AND investigation_id=${order.id}::uuid AND ready_at IS NOT NULL LIMIT 1`;
      check(file,400,"Enter result notes or attach the report before recording the result.");
    }
    const completed=data.status==="completed";
    await tx.$executeRaw`UPDATE investigation_orders SET status=${data.status},result_notes=${completed?data.resultNotes:""},
      completed_by=${completed?actor.id:null}::uuid,completed_at=CASE WHEN ${completed} THEN now() ELSE NULL END
      WHERE clinic_id=app_clinic() AND encounter_id=${encounter.id}::uuid AND id=${order.id}::uuid`;
    await log(tx,clinicId,actor.id,"investigation."+data.status,"investigation",order.id);
    await event(tx,clinicId,"investigation."+data.status,{encounterId:encounter.id,orderId:order.id});
    return {id:order.id};
  });
}

