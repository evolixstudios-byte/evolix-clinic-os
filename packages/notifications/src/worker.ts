import { Queue,Worker } from "bullmq";
import { Redis } from "ioredis";
import { setTimeout as wait } from "node:timers/promises";
import { database,withScope,type Transaction } from "@clinicos/db";

const redis=new URL(process.env.CLINICOS_REDIS_URL??"redis://127.0.0.1:56379");
function relayConfig(channel:"SMS"|"WHATSAPP"){
 const url=process.env[`CLINICOS_${channel}_RELAY_URL`];
 const token=process.env[`CLINICOS_${channel}_RELAY_TOKEN`];
 if(!url&&!token)return null;
 if(!url||!token)throw new Error("Configure both the "+channel+" relay URL and token.");
 const origin=new URL(url);
 if(origin.protocol!=="https:"&&!["localhost","127.0.0.1"].includes(origin.hostname))throw new Error("The "+channel+" relay must use HTTPS.");
 return {url,token};
}
const smsRelay=relayConfig("SMS");
const whatsappRelay=relayConfig("WHATSAPP");
if(!smsRelay&&!whatsappRelay)throw new Error("Configure at least one ClinicOS notification relay.");
const connection=new Redis({host:redis.hostname,port:Number(redis.port)||6379,username:redis.username||undefined,password:decodeURIComponent(redis.password)||undefined,tls:redis.protocol==="rediss:"?{}:undefined,maxRetriesPerRequest:null});
const queueName="clinicos-sms";
const prefix=process.env.CLINICOS_QUEUE_PREFIX??"clinicos";
type Delivery={clinicId:string;id:string};
type Outbox={id:string;type:string;payload:{phone?:string;code?:string;challengeId?:string;appointmentId?:string;startsAt?:string;purpose?:string;templateId?:string;appointmentEvent?:string}};
type Text={phone:string;body:string};

async function whatsapp(tx:Transaction,row:Outbox,clinicId:string){
 const {appointmentId,templateId,appointmentEvent,startsAt}=row.payload;
 const [info]=await tx.$queryRaw<{phone:string;clinic:string;timezone:string;start:Date;status:string;name:string;language:string;variables:string[]}[]>`
   SELECT p.phone,c.name AS clinic,c.timezone,a.starts_at AS start,a.status,t.name,t.language,t.variables FROM appointments a
   JOIN clinics c ON c.id=a.clinic_id JOIN patients p ON p.clinic_id=a.clinic_id AND p.id=a.patient_id
   JOIN patient_consents consent ON consent.clinic_id=a.clinic_id AND consent.patient_id=p.id AND consent.kind='whatsapp' AND consent.version='1' AND consent.granted
   JOIN whatsapp_templates t ON t.clinic_id=a.clinic_id AND t.id=${templateId??null}::uuid AND t.enabled AND t.provider_status='APPROVED'
   WHERE a.clinic_id=app_clinic() AND a.id=${appointmentId??null}::uuid`;
 if(!info||!appointmentId)return null;
 if(appointmentEvent==="appointment.cancelled"?info.status!=="cancelled":info.status!=="booked")return null;
 if(startsAt&&new Date(startsAt).getTime()!==info.start.getTime())return null;
 if(appointmentEvent!=="appointment.cancelled"&&info.start.getTime()<=Date.now())return null;
 const date=new Intl.DateTimeFormat("en-IN",{dateStyle:"medium",timeStyle:"short",timeZone:info.timezone}).format(info.start);
 const values:Record<string,string>={clinic:info.clinic,date,reference:appointmentId.slice(0,8).toUpperCase()};
 if(info.variables.some(variable=>!Object.hasOwn(values,variable)))return null;
 return {clinicId,phone:info.phone,template:{name:info.name,language:info.language,parameters:info.variables.map(variable=>values[variable])}};
}

async function compose(tx:Transaction,row:Outbox):Promise<Text|null>{
 const {payload,type}=row;
 if(type==="treatment.recall"){
   const [recall]=await tx.$queryRaw<{phone:string;clinic:string}[]>`
     SELECT p.phone,c.name AS clinic FROM treatment_recalls r
     JOIN treatment_plans t ON t.clinic_id=r.clinic_id AND t.id=r.plan_id
     JOIN patients p ON p.clinic_id=t.clinic_id AND p.id=t.patient_id JOIN clinics c ON c.id=r.clinic_id
     LEFT JOIN recall_rules rule ON rule.clinic_id=t.clinic_id AND rule.pack_key=t.pack_key
     WHERE r.clinic_id=app_clinic() AND r.outbox_id=${row.id}::uuid AND r.cancelled_at IS NULL
       AND t.completed_at IS NOT NULL AND p.phone=r.consent_phone AND r.expires_at>now() AND COALESCE(rule.enabled,true)`;
   return recall?{phone:recall.phone,body:"A reminder from "+recall.clinic+". Please contact the clinic to arrange your next visit."}:null;
 }
 if(type==="encounter.follow_up"){
   const [reminder]=await tx.$queryRaw<{phone:string;clinic:string;date:string}[]>`
     SELECT p.phone,c.name AS clinic,r.follow_up_date::text AS date FROM follow_up_reminders r
     JOIN encounters e ON e.clinic_id=r.clinic_id AND e.id=r.encounter_id
     JOIN appointments a ON a.clinic_id=e.clinic_id AND a.id=e.appointment_id
     JOIN patients p ON p.clinic_id=a.clinic_id AND p.id=a.patient_id JOIN clinics c ON c.id=r.clinic_id
     WHERE r.clinic_id=app_clinic() AND r.outbox_id=${row.id}::uuid AND r.cancelled_at IS NULL
       AND e.signed_at IS NOT NULL AND p.phone=r.consent_phone AND r.expires_at>now()`;
   if(!reminder)return null;
   const date=new Intl.DateTimeFormat("en-IN",{dateStyle:"long",timeZone:"UTC"}).format(new Date(reminder.date+"T00:00:00Z"));
   return {phone:reminder.phone,body:"Follow-up reminder from "+reminder.clinic+" for "+date+". Please contact the clinic if you need to change your plans."};
 }
 if(type==="otp.requested"){
   const [challenge]=await tx.$queryRaw<{id:string}[]>`SELECT id FROM phone_challenges WHERE clinic_id=app_clinic() AND id=${payload.challengeId}::uuid AND consumed_at IS NULL AND expires_at>now()`;
   const intent=payload.purpose==="portal"?"patient portal sign-in":"booking";
   return challenge&&payload.phone&&payload.code?{phone:payload.phone,body:"Your ClinicOS "+intent+" code is "+payload.code+". It expires in 10 minutes."}:null;
 }
 const [visit]=await tx.$queryRaw<{status:string;phone:string;clinic:string;timezone:string;date:Date}[]>`SELECT a.status,p.phone,c.name AS clinic,c.timezone,a.starts_at AS date FROM appointments a JOIN patients p ON p.id=a.patient_id JOIN clinics c ON c.id=a.clinic_id WHERE a.clinic_id=app_clinic() AND a.id=${payload.appointmentId}::uuid`;
 if(!visit)return null;
 if(type==="appointment.cancelled") return {phone:visit.phone,body:"Your appointment with "+visit.clinic+" has been cancelled."};
 if(visit.status!=="booked")return null;
 if(type==="appointment.reminder"&&(!payload.startsAt||new Date(payload.startsAt).getTime()!==visit.date.getTime()||visit.date.getTime()<=Date.now()))return null;
 const date=new Intl.DateTimeFormat("en-IN",{dateStyle:"medium",timeStyle:"short",timeZone:visit.timezone}).format(visit.date);
 const heading=type==="appointment.reminder"?"Appointment reminder":type==="appointment.rescheduled"?"Appointment rescheduled":"Appointment confirmed";
 return {phone:visit.phone,body:heading+" with "+visit.clinic+" on "+date+". Reference "+payload.appointmentId?.slice(0,8).toUpperCase()+"."};
}
const queue=new Queue<Delivery>(queueName,{connection,prefix});
const worker=new Worker<Delivery>(queueName,async(job)=>{
 const {clinicId,id}=job.data;
 const delivery=await withScope({clinicId},async(tx)=>{
   const [row]=await tx.$queryRaw<Outbox[]>`SELECT id,type,payload FROM outbox_events WHERE clinic_id=app_clinic() AND id=${id}::uuid
     AND processed_at IS NULL AND available_at<=now() AND attempts<5 FOR UPDATE`;
   if(!row)return null;
   const channel=row.type==="whatsapp.appointment"?"whatsapp":"sms";
   const text=channel==="whatsapp"?await whatsapp(tx,row,clinicId):await compose(tx,row);
   if(!text){
     await tx.$executeRaw`UPDATE outbox_events SET processed_at=now(),payload=payload-'code'-'phone' WHERE clinic_id=app_clinic() AND id=${id}::uuid`;
     return null;
   }
   await tx.$executeRaw`INSERT INTO messages(clinic_id,event_id,channel,status) VALUES(app_clinic(),${id}::uuid,${channel},'queued')
     ON CONFLICT(event_id) DO UPDATE SET status='queued' WHERE messages.clinic_id=app_clinic()`;
   await tx.$executeRaw`UPDATE outbox_events SET attempts=attempts+1 WHERE clinic_id=app_clinic() AND id=${id}::uuid`;
   return {text,channel};
 });
 if(!delivery)return;
 const relay=delivery.channel==="sms"?smsRelay:whatsappRelay;
 if(!relay)return;
 let provider: string|null=null;
 try{
     const response=await fetch(relay.url,{method:"POST",headers:{"content-type":"application/json",authorization:"Bearer "+relay.token,"idempotency-key":id},body:JSON.stringify(delivery.text),signal:AbortSignal.timeout(10000),redirect:"error"});
     if(!response.ok)throw new Error("Notification relay rejected delivery ("+response.status+").");
     const body=await response.json() as {id?:unknown};
     provider=typeof body.id==="string"?body.id.slice(0,160):null;
 }catch(error){
     await withScope({clinicId},(tx)=>tx.$executeRaw`UPDATE messages SET status='failed' WHERE clinic_id=app_clinic() AND event_id=${id}::uuid`);
     throw error;
 }
 await withScope({clinicId},async(tx)=>{
   await tx.$executeRaw`UPDATE messages SET status='sent',provider_message_id=${provider},sent_at=now() WHERE clinic_id=app_clinic() AND event_id=${id}::uuid`;
   await tx.$executeRaw`UPDATE outbox_events SET processed_at=now(),payload=payload-'code'-'phone' WHERE clinic_id=app_clinic() AND id=${id}::uuid`;
 });
},{connection,prefix,concurrency:4});
queue.on("error",(error)=>console.error("Queue unavailable",error.message));
worker.on("error",(error)=>console.error("Worker unavailable",error.message));
worker.on("failed",(job)=>console.error("Notification attempt failed",job?.id??"unknown"));
const types=[...(smsRelay?["otp.requested","appointment.created","appointment.reminder","appointment.rescheduled","appointment.cancelled","encounter.follow_up","treatment.recall"]:[]),
 ...(whatsappRelay?["whatsapp.appointment"]:[])];
let stopping=false;
for(const signal of ["SIGTERM","SIGINT"] as const)process.on(signal,()=>{stopping=true;});
await queue.waitUntilReady();
await worker.waitUntilReady();
console.log("ClinicOS notification worker started.");
while(!stopping){
 try{
  const active=await database().$queryRaw<{id:string}[]>`SELECT active_clinics() AS id`;
  for(const {id:clinicId} of active){
    const entries=await withScope({clinicId},(tx)=>tx.$queryRaw<{id:string}[]>`SELECT id FROM outbox_events WHERE clinic_id=app_clinic() AND type=ANY(${types}::text[]) AND processed_at IS NULL AND available_at<=now() AND attempts<5 ORDER BY available_at LIMIT 100`);
    for(const {id} of entries) await queue.add("delivery",{id,clinicId},{jobId:id,attempts:5,backoff:{type:"exponential",delay:2000},removeOnComplete:{age:7*24*3600},removeOnFail:{age:7*24*3600}});
  }
 }catch(error){console.error("Outbox scan failed",error instanceof Error?error.name:"Unknown error");}
 await wait(800);
}
await Promise.all([queue.close(),worker.close()]);
connection.disconnect();
await database().$disconnect();

