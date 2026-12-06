import {withScope,type HostClinic} from "@clinicos/db";
import {z} from "zod";
import {check,checkBranch,clinicAction,event,log,notFound,type Actor} from "./access";
import {phone} from "./phone-verification";

const inquiry=z.object({requestId:z.uuid(),branchId:z.uuid(),firstName:z.string().trim().min(2).max(120),
  lastName:z.string().trim().max(120).default(""),phone,message:z.string().trim().max(600).default(""),consent:z.literal(true),
  website:z.string().max(120).default("")});
export const leadStates=["new","contacted","booked","closed"] as const;

export async function captureLead(clinic:HostClinic,input:unknown){
  const data=inquiry.parse(input);
  if(data.website)return {accepted:true};
  return withScope({clinicId:clinic.id},async tx=>{
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${clinic.id+":inquiries"},0))::text`;
    const [prior]=await tx.$queryRaw<{id:string}[]>`SELECT id FROM leads WHERE clinic_id=app_clinic() AND request_id=${data.requestId}::uuid`;
    if(prior)return {accepted:true};
    const [branch]=await tx.$queryRaw<{id:string}[]>`SELECT b.id FROM branches b JOIN sites s ON s.clinic_id=b.clinic_id
      WHERE b.clinic_id=app_clinic() AND b.id=${data.branchId}::uuid AND s.published_at IS NOT NULL`;
    check(branch,404,"This location is unavailable.");
    const [recent]=await tx.$queryRaw<{total:number;phone:number}[]>`SELECT count(*)::int AS total,count(*) FILTER(WHERE phone=${data.phone})::int AS phone
      FROM leads WHERE clinic_id=app_clinic() AND created_at>now()-interval '30 minutes'`;
    check(recent.total<100&&recent.phone<3,429,"Please wait before sending another inquiry or call the clinic.");
    const [lead]=await tx.$queryRaw<{id:string}[]>`INSERT INTO leads(clinic_id,request_id,branch_id,first_name,last_name,phone,message)
      VALUES(app_clinic(),${data.requestId}::uuid,${data.branchId}::uuid,${data.firstName},${data.lastName},${data.phone},${data.message}) RETURNING id`;
    await log(tx,clinic.id,null,"lead.created","lead",lead.id);
    await event(tx,clinic.id,"lead.created",{leadId:lead.id,branchId:data.branchId});
    return {accepted:true};
  });
}

export function listLeads(actor:Actor,clinicId:string,filter?:string){
  const state=z.enum(leadStates).safeParse(filter);
  const status=state.success?state.data:null;
  return clinicAction(actor,clinicId,"lead.write",(tx,member)=>tx.$queryRaw<{
    id:string;name:string;branchId:string;branch:string;phone:string;message:string;status:typeof leadStates[number];
    appointmentId:string|null;startsAt:Date|null;assigned:string|null;createdAt:Date;
  }[]>`SELECT l.id,concat_ws(' ',l.first_name,nullif(l.last_name,'')) AS name,l.branch_id AS "branchId",b.name AS branch,
    l.phone,l.message,l.status,l.appointment_id AS "appointmentId",a.starts_at AS "startsAt",u.name AS assigned,l.created_at AS "createdAt"
    FROM leads l JOIN branches b ON b.clinic_id=l.clinic_id AND b.id=l.branch_id
    LEFT JOIN appointments a ON a.clinic_id=l.clinic_id AND a.id=l.appointment_id
      AND (cardinality(${member.branchIds}::uuid[])=0 OR a.branch_id=ANY(${member.branchIds}::uuid[]))
    LEFT JOIN users u ON u.id=l.assigned_to
    WHERE l.clinic_id=app_clinic() AND (cardinality(${member.branchIds}::uuid[])=0 OR l.branch_id=ANY(${member.branchIds}::uuid[]))
      AND (${status}::text IS NULL OR l.status=${status}) ORDER BY (l.status='new') DESC,(l.status='contacted') DESC,l.created_at DESC LIMIT 100`);
}

export function updateLead(actor:Actor,clinicId:string,input:unknown){
  const data=z.object({id:z.uuid(),status:z.enum(["contacted","closed","new"])}).parse(input);
  return clinicAction(actor,clinicId,"lead.write",async(tx,member)=>{
    const [row]=await tx.$queryRaw<{branchId:string;status:string}[]>`SELECT branch_id AS "branchId",status FROM leads
      WHERE clinic_id=app_clinic() AND id=${data.id}::uuid FOR UPDATE`;
    check(row,404,notFound);
    checkBranch(member,row.branchId);
    check(row.status!=="booked",409,"This inquiry already has a booking.");
    await tx.$executeRaw`UPDATE leads SET status=${data.status},assigned_to=${data.status==="new"?null:actor.id}::uuid,updated_at=now()
      WHERE clinic_id=app_clinic() AND id=${data.id}::uuid`;
    await log(tx,clinicId,actor.id,"lead.status_changed","lead",data.id,{status:data.status});
    await event(tx,clinicId,"lead.status_changed",{leadId:data.id,status:data.status});
    return {id:data.id};
  });
}
