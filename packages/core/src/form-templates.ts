import type {Transaction} from "@clinicos/db";
import {packs,type ObservationField,type PackKey} from "@clinicos/packs";
import {z} from "zod";
import {check,clinicAction,event,log,notFound,type Actor} from "./access";
import {formSchema,questionFields,type FormSchema} from "./form-schema";

export function defaultForm(packKey:string):{version:number;fields:readonly ObservationField[]}{
  check(Object.hasOwn(packs,packKey),409,"No consultation form is available for this service.");
  return packs[packKey as PackKey].consultation;
}

export async function settingsPack(tx:Transaction,lock=false){
  const [clinic]=lock
    ?await tx.$queryRaw<{packKey:PackKey}[]>`SELECT specialty_primary AS "packKey" FROM clinics WHERE id=app_clinic() FOR UPDATE`
    :await tx.$queryRaw<{packKey:PackKey}[]>`SELECT specialty_primary AS "packKey" FROM clinics WHERE id=app_clinic()`;
  check(clinic,404,notFound);
  return clinic.packKey;
}

async function publishedForm(tx:Transaction,packKey:string,version?:number){
  const [stored]=await tx.$queryRaw<{version:number;schema:unknown}[]>`
    SELECT version,schema FROM form_templates WHERE clinic_id=app_clinic() AND pack_key=${packKey} AND kind='consultation'
      AND (${version??null}::int IS NULL OR version=${version??null}::int) ORDER BY version DESC LIMIT 1`;
  return stored?{version:stored.version,schema:formSchema.parse(stored.schema)}:null;
}

export async function encounterForm(tx:Transaction,packKey:string,version?:number){
  const baseline=defaultForm(packKey);
  if(version===baseline.version)return baseline;
  const published=await publishedForm(tx,packKey,version);
  if(!published){
    check(version===undefined,409,"This consultation’s form version is unavailable.");
    return baseline;
  }
  const fields=[...baseline.fields.filter(field=>!published.schema.hidden.includes(field.key)),...questionFields(published.schema.custom)];
  return {version:published.version,fields};
}

export function formSettings(actor:Actor,clinicId:string){
  return clinicAction(actor,clinicId,"settings.read",async(tx,member)=>{
    const packKey=await settingsPack(tx);
    const baseline=defaultForm(packKey);
    const current=await publishedForm(tx,packKey);
    return {packName:packs[packKey].terminology.encounter,version:current?.version??baseline.version,
      defaults:baseline.fields.map(({key,label})=>({key,label})),schema:current?.schema??{hidden:[],custom:[]} as FormSchema,
      canWrite:member.permissions.includes("settings.write")};
  });
}

export function publishForm(actor:Actor,clinicId:string,input:unknown){
  const data=z.object({version:z.number().int().positive(),schema:formSchema}).parse(input);
  return clinicAction(actor,clinicId,"settings.write",async tx=>{
    const packKey=await settingsPack(tx,true);
    const baseline=defaultForm(packKey);
    const current=await publishedForm(tx,packKey);
    check(data.version===(current?.version??baseline.version),409,"A newer template was published. Reload before editing it.");
    const {hidden,custom}=data.schema;
    check(new Set(hidden).size===hidden.length&&hidden.every(key=>baseline.fields.some(field=>field.key===key)),400,"Choose valid fields to hide.");
    const reserved=["chief complaint","primary diagnosis","diagnosis code",...baseline.fields.filter(field=>!hidden.includes(field.key)).map(field=>field.label.toLowerCase())];
    check(custom.every(field=>!reserved.includes(field.label.toLowerCase())),400,"Give each question a label different from visible consultation fields.");
    const version=data.version+1;
    await tx.$executeRaw`INSERT INTO form_templates(clinic_id,pack_key,kind,version,schema,published_by)
      VALUES(app_clinic(),${packKey},'consultation',${version},${JSON.stringify(data.schema)}::jsonb,${actor.id}::uuid)`;
    await log(tx,clinicId,actor.id,"form.published","form_template",null,{packKey,version});
    await event(tx,clinicId,"form.published",{packKey,version});
    return {version};
  });
}
