import { createHash } from "node:crypto";
import type { Transaction } from "@clinicos/db";
import { z } from "zod";
import { check, clinicAction, event, log, notFound, type Actor } from "./access";
import { validateClinicalFile } from "./clinical-file-input";
import { getClinicalObject, putClinicalObject, usesS3 } from "./clinical-storage";
import { ensureEncounter, readEncounter, readVisit } from "./consultation-access";

const attachmentInput=z.object({
  appointmentId:z.uuid(),attachmentId:z.uuid(),investigationId:z.union([z.uuid(),z.literal("")]).optional(),
  label:z.string().trim().max(120).default(""),
});

export type ClinicalAttachment={
  id:string;investigationId:string|null;label:string;filename:string;mime:string;size:number;uploadedAt:Date;
};

export function listClinicalAttachments(tx:Transaction,encounterId:string) {
  return tx.$queryRaw<ClinicalAttachment[]>`SELECT id,investigation_id AS "investigationId",label,filename,mime,size_bytes AS size,ready_at AS "uploadedAt"
    FROM clinical_attachments WHERE clinic_id=app_clinic() AND encounter_id=${encounterId}::uuid AND ready_at IS NOT NULL ORDER BY ready_at,id`;
}

async function recordUpload(tx:Transaction,clinicId:string,actor:Actor,id:string,encounterId:string) {
  await log(tx,clinicId,actor.id,"attachment.added","clinical_attachment",id);
  await event(tx,clinicId,"attachment.added",{attachmentId:id,encounterId});
}

export async function attachClinicalFile(actor:Actor,clinicId:string,input:unknown,file:{name:string;type:string;bytes:Uint8Array}) {
  const data=attachmentInput.parse(input);
  const prepared=validateClinicalFile(file.name,file.type,file.bytes);
  const label=data.label||Array.from(prepared.name).slice(0,120).join("");
  const investigationId=data.investigationId||null;
  const reservation=await clinicAction(actor,clinicId,"clinical.write",async(tx,member)=>{
    check(member.role==="doctor",403,"Only the assigned doctor can add a clinical attachment.");
    const visit=await readVisit(tx,member,data.appointmentId,true);
    check(visit.status==="arrived"||visit.status==="completed",409,"Clinical attachments require a checked-in visit.");
    let encounter=await readEncounter(tx,visit.id);
    if(!encounter) {
      check(visit.status==="arrived"&&!investigationId,404,notFound);
      encounter=await ensureEncounter(tx,visit,actor,clinicId);
    }
    const [existing]=await tx.$queryRaw<{encounterId:string;investigationId:string|null;uploadedBy:string;sha256:string;label:string;name:string;key:string|null;ready:boolean}[]>`
      SELECT encounter_id AS "encounterId",investigation_id AS "investigationId",uploaded_by AS "uploadedBy",
        sha256,label,filename AS name,storage_key AS key,(ready_at IS NOT NULL) AS ready
      FROM clinical_attachments WHERE clinic_id=app_clinic() AND id=${data.attachmentId}::uuid`;
    if(existing){
      check(existing.encounterId===encounter.id&&existing.uploadedBy===actor.id&&existing.sha256===prepared.sha256&&
        existing.investigationId===investigationId&&existing.label===label&&existing.name===prepared.name,409,"Retry with the same file and details, or choose the file again.");
      return {encounterId:encounter.id,key:existing.ready?null:existing.key};
    }
    if(investigationId){
      const [order]=await tx.$queryRaw<{id:string;status:string}[]>`SELECT id,status FROM investigation_orders
        WHERE clinic_id=app_clinic() AND encounter_id=${encounter.id}::uuid AND id=${investigationId}::uuid`;
      check(order,404,notFound);
      check(order.status!=="cancelled",409,"This investigation was cancelled.");
    }
    const key=usesS3()?`clinical/${clinicId}/${data.attachmentId}`:null;
    await tx.$executeRaw`INSERT INTO clinical_attachments(id,clinic_id,encounter_id,investigation_id,label,filename,mime,size_bytes,sha256,bytes,storage_key,uploaded_by,ready_at)
      VALUES(${data.attachmentId}::uuid,app_clinic(),${encounter.id}::uuid,${investigationId}::uuid,${label},${prepared.name},
        ${prepared.mime},${prepared.bytes.length},${prepared.sha256},${key?null:prepared.bytes}::bytea,${key},${actor.id}::uuid,
        CASE WHEN ${key===null} THEN now() ELSE NULL END)`;
    if(!key) await recordUpload(tx,clinicId,actor,data.attachmentId,encounter.id);
    return {encounterId:encounter.id,key};
  });
  if(reservation.key) {
    // Keep the reservation until the object is confirmed. A retry reuses the same key.
    await putClinicalObject(reservation.key,prepared.bytes,prepared.mime);
    await clinicAction(actor,clinicId,"clinical.write",async(tx,member)=>{
      await readVisit(tx,member,data.appointmentId,true);
      const changed=await tx.$executeRaw`UPDATE clinical_attachments SET ready_at=now()
        WHERE clinic_id=app_clinic() AND encounter_id=${reservation.encounterId}::uuid AND id=${data.attachmentId}::uuid
          AND uploaded_by=${actor.id}::uuid AND ready_at IS NULL`;
      if(changed) await recordUpload(tx,clinicId,actor,data.attachmentId,reservation.encounterId);
    });
  }
  return {id:data.attachmentId};
}

export async function readClinicalFile(actor:Actor,clinicId:string,appointmentId:string,attachmentId:string) {
  const data=attachmentInput.pick({appointmentId:true,attachmentId:true}).parse({appointmentId,attachmentId});
  const record=await clinicAction(actor,clinicId,"clinical.read",async(tx,member)=>{
    const visit=await readVisit(tx,member,data.appointmentId,false);
    const encounter=await readEncounter(tx,visit.id);
    check(encounter,404,notFound);
    const [file]=await tx.$queryRaw<{name:string;mime:string;size:number;sha256:string;bytes:Uint8Array|null;key:string|null}[]>`
      SELECT filename AS name,mime,size_bytes AS size,sha256,bytes,storage_key AS key FROM clinical_attachments
      WHERE clinic_id=app_clinic() AND encounter_id=${encounter.id}::uuid AND id=${data.attachmentId}::uuid AND ready_at IS NOT NULL`;
    check(file,404,notFound);
    await log(tx,clinicId,actor.id,"attachment.accessed","clinical_attachment",data.attachmentId);
    return file;
  });
  const bytes=record.key?await getClinicalObject(record.key,record.size):record.bytes;
  check(bytes&&bytes.byteLength===record.size&&createHash("sha256").update(bytes).digest("hex")===record.sha256,503,"The attachment could not be verified.");
  return {name:record.name,mime:record.mime,bytes};
}

