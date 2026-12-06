import type {Transaction} from "@clinicos/db";
import {z} from "zod";
import {check,checkBranch,clinicAction,event,log,notFound,type Actor} from "./access";

export const whatsappEvents=["appointment.created","appointment.reminder","appointment.rescheduled","appointment.cancelled"] as const;
export const whatsappVariables=["clinic","date","reference"] as const;
type Template={id:string;name:string;language:string;eventKey:typeof whatsappEvents[number];body:string;variables:(typeof whatsappVariables[number])[];
  providerId:string|null;providerStatus:string;enabled:boolean;version:number};
type Account={accountId:string;token:string};
const templateInput=z.object({id:z.uuid().optional(),version:z.number().int().positive().optional(),
  name:z.string().trim().regex(/^[a-z][a-z0-9_]{1,63}$/,"Use lowercase letters, numbers, and underscores."),
  language:z.string().regex(/^[a-z]{2,3}(?:_[A-Z]{2})?$/,"Enter a WhatsApp language code, such as en or hi."),eventKey:z.enum(whatsappEvents),
  body:z.string().trim().min(12).max(1024),variables:z.array(z.enum(whatsappVariables)).max(3)});

export function checkWhatsAppVariables(body:string,variables:readonly string[]){
  const found=[...body.matchAll(/\{\{(\d+)\}\}/g)].map(match=>Number(match[1]));
  check(!/[{}]/.test(body.replace(/\{\{[1-9]\d*\}\}/g,""))&&new Set(found).size===variables.length&&
    [...new Set(found)].every((value,index)=>value===index+1),400,"Use numbered placeholders in order, from {{1}} through the last selected variable.");
}

const schema=z.record(z.string(),z.object({accountId:z.string().regex(/^\d{5,30}$/),token:z.string().min(8)}));
function whatsappAccount(slug:string):Account|null{
  try{
    const parsed=schema.safeParse(JSON.parse(process.env.CLINICOS_WHATSAPP_ACCOUNTS??"{}"));
    return parsed.success&&Object.hasOwn(parsed.data,slug)?parsed.data[slug]:null;
  }catch{return null;}
}

async function findTemplate(tx:Transaction,id:string,lock=false){
  if(lock)await tx.$queryRaw`SELECT id FROM whatsapp_templates WHERE clinic_id=app_clinic() AND id=${id}::uuid FOR UPDATE`;
  const [row]=await tx.$queryRaw<Template[]>`SELECT id,name,language,event_key AS "eventKey",body,variables,provider_id AS "providerId",
    provider_status AS "providerStatus",enabled,version FROM whatsapp_templates WHERE clinic_id=app_clinic() AND id=${id}::uuid`;
  check(row,404,notFound);
  return row;
}

export function whatsappWorkspace(actor:Actor,clinicId:string){
  return clinicAction(actor,clinicId,"messages.write",async tx=>{
    const [clinic]=await tx.$queryRaw<{slug:string}[]>`SELECT slug FROM clinics WHERE id=app_clinic()`;
    const templates=await tx.$queryRaw<Template[]>`SELECT id,name,language,event_key AS "eventKey",body,variables,provider_id AS "providerId",
      provider_status AS "providerStatus",enabled,version FROM whatsapp_templates WHERE clinic_id=app_clinic() ORDER BY enabled DESC,name,language`;
    const deliveries=await tx.$queryRaw<{id:string;status:string;date:Date;name:string|null}[]>`SELECT m.id,m.status,o.created_at AS date,t.name FROM messages m
      JOIN outbox_events o ON o.clinic_id=m.clinic_id AND o.id=m.event_id
      LEFT JOIN whatsapp_templates t ON t.clinic_id=m.clinic_id AND t.id::text=o.payload->>'templateId'
      WHERE m.clinic_id=app_clinic() AND m.channel='whatsapp' ORDER BY o.created_at DESC LIMIT 20`;
    return {templates,deliveries,configured:Boolean(whatsappAccount(clinic.slug)),relay:Boolean(process.env.CLINICOS_WHATSAPP_RELAY_URL)};
  });
}

export function saveWhatsAppTemplate(actor:Actor,clinicId:string,input:unknown){
  const data=templateInput.parse(input);
  checkWhatsAppVariables(data.body,data.variables);
  return clinicAction(actor,clinicId,"messages.write",async tx=>{
    let id=data.id;
    if(id){
      const old=await findTemplate(tx,id,true);
      check(old.version===data.version,409,"Reload the template before editing.");
      check(!old.providerId,409,"Create a new draft to change a template registered with Meta.");
      await tx.$executeRaw`UPDATE whatsapp_templates SET name=${data.name},language=${data.language},event_key=${data.eventKey},body=${data.body},
        variables=${data.variables}::text[],updated_at=now(),version=version+1 WHERE clinic_id=app_clinic() AND id=${id}::uuid`;
    }else{
      const [row]=await tx.$queryRaw<{id:string}[]>`INSERT INTO whatsapp_templates(clinic_id,name,language,event_key,body,variables)
        VALUES(app_clinic(),${data.name},${data.language},${data.eventKey},${data.body},${data.variables}::text[]) RETURNING id`;
      id=row.id;
    }
    await log(tx,clinicId,actor.id,"whatsapp.template_saved","whatsapp_template",id);
    await event(tx,clinicId,"whatsapp.template_saved",{templateId:id});
    return {id};
  });
}

const providerTemplate=z.object({id:z.string().min(1).max(80),name:z.string(),language:z.string(),status:z.string().max(40),
  components:z.array(z.object({type:z.string(),text:z.string().optional()}))});
const sample={clinic:"City Clinic",date:"18 Dec at 10:30 AM",reference:"A1B2C3D4"};

async function metaTemplate(account:Account,template:Template,submit:boolean){
  const fixture=process.env.CLINICOS_TEST_WHATSAPP_ORIGIN;
  if(fixture)check(/^http:\/\/127\.0\.0\.1:\d+$/.test(fixture)&&/^\/clinicos_e2e_[a-f0-9]+$/.test(new URL(process.env.CLINICOS_DATABASE_URL??"postgresql://localhost/").pathname),503,"The provider fixture needs a disposable database.");
  const apiVersion=process.env.CLINICOS_WHATSAPP_GRAPH_VERSION??"v27.0";
  check(/^v\d{1,2}\.\d{1,2}$/.test(apiVersion),503,"Configure a valid Meta Graph API version.");
  const base=(fixture??"https://graph.facebook.com")+"/"+apiVersion+"/"+account.accountId+"/message_templates";
  async function call(url:string,body?:unknown){
    const result=await fetch(url,{method:body?"POST":"GET",headers:{authorization:"Bearer "+account.token,"content-type":"application/json"},
      body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(8000),cache:"no-store",redirect:"error"}).catch(()=>null);
    check(result?.ok,502,"Meta did not accept the request. Check the account connection and the template in WhatsApp Manager.");
    return result.json() as Promise<unknown>;
  }
  const query=new URL(base);
  query.searchParams.set("name",template.name);
  query.searchParams.set("fields","id,name,language,status,components");
  query.searchParams.set("limit","100");
  const list=z.object({data:z.array(providerTemplate)}).safeParse(await call(query.href));
  check(list.success,502,"Meta returned an incomplete template response.");
  const existing=list.data.data.find(item=>item.name===template.name&&item.language===template.language);
  if(existing){
    const component=existing.components[0];
    check(existing.components.length===1&&component.type==="BODY"&&component.text===template.body,409,"The Meta template must have the same text-only body as this draft.");
    return {id:existing.id,status:existing.status};
  }
  check(submit&&!template.providerId,404,"This name and language were not found in the connected Meta account.");
  const component={type:"BODY",text:template.body,...(template.variables.length?{example:{body_text:[template.variables.map(variable=>sample[variable])]}}:{})};
  const created=z.object({id:z.string().min(1).max(80),status:z.string().max(40)}).safeParse(await call(base,{
    name:template.name,language:template.language,category:"UTILITY",components:[component],
  }));
  check(created.success,502,"Meta returned an incomplete submission response. Refresh approval before submitting again.");
  return created.data;
}

export async function syncWhatsAppTemplate(actor:Actor,clinicId:string,input:unknown){
  const data=z.object({id:z.uuid(),submit:z.boolean()}).parse(input);
  const {template,account}=await clinicAction(actor,clinicId,"messages.write",async tx=>{
    const [clinic]=await tx.$queryRaw<{slug:string}[]>`SELECT slug FROM clinics WHERE id=app_clinic()`;
    const account=whatsappAccount(clinic.slug);
    check(account,503,"Connect this clinic’s Meta account in the deployment settings.");
    return {account,template:await findTemplate(tx,data.id)};
  });
  const synced=await metaTemplate(account,template,data.submit);
  return clinicAction(actor,clinicId,"messages.write",async tx=>{
    const current=await findTemplate(tx,data.id,true);
    check(current.version===template.version,409,"The template changed. Refresh approval again.");
    await tx.$executeRaw`UPDATE whatsapp_templates SET provider_id=${synced.id},provider_status=${synced.status},
      enabled=enabled AND ${synced.status}='APPROVED',version=version+1,updated_at=now() WHERE clinic_id=app_clinic() AND id=${data.id}::uuid`;
    await log(tx,clinicId,actor.id,"whatsapp.approval_checked","whatsapp_template",data.id,{status:synced.status});
    await event(tx,clinicId,"whatsapp.approval_checked",{templateId:data.id,status:synced.status});
    return {status:synced.status};
  });
}

export function enableWhatsAppTemplate(actor:Actor,clinicId:string,input:unknown){
  const data=z.object({id:z.uuid(),enabled:z.boolean()}).parse(input);
  return clinicAction(actor,clinicId,"messages.write",async tx=>{
    const template=await findTemplate(tx,data.id,true);
    check(!data.enabled||template.providerStatus==="APPROVED",409,"Refresh approval after Meta approves this template.");
    await tx.$executeRaw`UPDATE whatsapp_templates SET enabled=${data.enabled},version=version+1,updated_at=now()
      WHERE clinic_id=app_clinic() AND id=${template.id}::uuid`;
    await log(tx,clinicId,actor.id,"whatsapp.template_enabled","whatsapp_template",template.id,{enabled:data.enabled});
    await event(tx,clinicId,"whatsapp.template_enabled",{templateId:template.id,enabled:data.enabled});
    return {id:template.id};
  });
}

export async function storeWhatsAppConsent(tx:Transaction,clinicId:string,patientId:string,actorId:string|null,granted:boolean){
  await tx.$executeRaw`INSERT INTO patient_consents(clinic_id,patient_id,kind,version,granted) VALUES(app_clinic(),${patientId}::uuid,'whatsapp','1',${granted})
    ON CONFLICT(clinic_id,patient_id,kind,version) DO UPDATE SET granted=excluded.granted,signed_at=now()`;
  await log(tx,clinicId,actorId,"whatsapp.consent_changed","patient",patientId,{granted});
  await event(tx,clinicId,"whatsapp.consent_changed",{patientId,granted});
}

export function changeWhatsAppConsent(actor:Actor,clinicId:string,input:unknown){
  const data=z.object({patientId:z.uuid(),granted:z.boolean()}).parse(input);
  return clinicAction(actor,clinicId,"patient.write",async(tx,member)=>{
    const [patient]=await tx.$queryRaw<{id:string}[]>`SELECT id FROM patients p WHERE p.clinic_id=app_clinic() AND p.id=${data.patientId}::uuid`;
    check(patient,404,notFound);
    if(member.branchIds.length){
      const [visit]=await tx.$queryRaw<{branchId:string}[]>`SELECT branch_id AS "branchId" FROM appointments WHERE clinic_id=app_clinic()
        AND patient_id=${patient.id}::uuid AND branch_id=ANY(${member.branchIds}::uuid[]) LIMIT 1`;
      check(visit,404,notFound);
      checkBranch(member,visit.branchId);
    }
    await storeWhatsAppConsent(tx,clinicId,patient.id,actor.id,data.granted);
    return {id:patient.id};
  });
}

export async function queueWhatsApp(tx:Transaction,type:string,appointmentId:string,availableAt:Date,startsAt?:Date){
  await tx.$executeRaw`INSERT INTO outbox_events(clinic_id,type,payload,available_at)
    SELECT app_clinic(),'whatsapp.appointment',jsonb_build_object('appointmentId',a.id,'templateId',t.id,'appointmentEvent',${type}::text,'startsAt',${startsAt??null}::timestamptz),${availableAt}
    FROM appointments a JOIN patient_consents c ON c.clinic_id=a.clinic_id AND c.patient_id=a.patient_id AND c.kind='whatsapp' AND c.version='1' AND c.granted
    JOIN LATERAL (SELECT id FROM whatsapp_templates WHERE clinic_id=a.clinic_id AND event_key=${type} AND enabled
      ORDER BY language='en' DESC,language,id LIMIT 1) t ON true
    WHERE a.clinic_id=app_clinic() AND a.id=${appointmentId}::uuid`;
}
