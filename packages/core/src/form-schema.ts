import {z} from "zod";
import {readChart,readSelections,type ObservationField} from "@clinicos/packs";
import {check} from "./access";

const base=z.object({key:z.string().regex(/^custom_[a-z0-9_]{1,30}$/),label:z.string().trim().min(1).max(80),required:z.boolean()});
const customField=z.discriminatedUnion("kind",[
  base.extend({kind:z.enum(["text","textarea","checkbox","date","scale"])}),
  base.extend({kind:z.literal("number"),unit:z.string().trim().max(20)}),
  base.extend({kind:z.enum(["select","multiselect"]),options:z.array(z.string().trim().min(1).max(45)).min(2).max(10)
    .refine(options=>new Set(options.map(option=>option.toLowerCase())).size===options.length,"Use unique options.")}),
]);
export const customFields=z.array(customField).max(12)
  .refine(fields=>new Set(fields.map(field=>field.key)).size===fields.length,"Use unique field keys.")
  .refine(fields=>new Set(fields.map(field=>field.label.toLowerCase())).size===fields.length,"Use unique field labels.");
export type CustomField=z.infer<typeof customField>;
export const formSchema=z.object({hidden:z.array(z.string().max(40)).max(30),custom:customFields});
export type FormSchema=z.infer<typeof formSchema>;

export function questionFields(custom:CustomField[]):ObservationField[]{
  return custom.map(field=>{
    const base={key:field.key,label:field.label,required:field.required,maxLength:field.kind==="multiselect"?1000:300};
    if("options" in field)return {...base,kind:field.kind,options:field.options.map(value=>({value,label:value}))};
    if(field.kind==="number")return {...base,kind:"number",unit:field.unit,min:-999999,max:999999};
    if(field.kind==="scale")return {...base,kind:"number",unit:"0–10",min:0,max:10};
    if(field.kind==="text")return {...base,kind:"short-text"};
    return {...base,kind:field.kind};
  });
}

export function validateObservations(fields:readonly ObservationField[],observations:Record<string,string>,signing:boolean){
  const known=new Map(fields.map(field=>[field.key,field]));
  for(const [key,value] of Object.entries(observations)){
    const field=known.get(key);
    check(field&&value.length<=field.maxLength,400,"A consultation field is invalid.");
    if(!value)continue;
    const invalid="Choose a valid value for "+field.label+".";
    if(field.kind==="select")check(field.options.some(option=>option.value===value),400,invalid);
    if(field.kind==="multiselect"){
      const values=readSelections(value);
      check(values.length>0&&new Set(values).size===values.length&&values.every(item=>field.options.some(option=>option.value===item)),400,invalid);
    }
    if(field.kind==="checkbox")check(value==="yes",400,invalid);
    if(field.kind==="date")check(z.iso.date().safeParse(value).success,400,invalid);
    if(field.kind==="number")check(value.trim()!==""&&Number.isFinite(Number(value))&&Number(value)>=field.min&&Number(value)<=field.max,
      400,field.label+" must be within the displayed scale.");
    if(field.kind==="chart"){
      const entries=readChart(value);
      check((value==="{}"||Object.keys(entries).length>0)&&Object.entries(entries).every(([tooth,condition])=>
        field.groups.some(group=>group.values.includes(tooth))&&field.options.some(option=>option.value===condition)),400,"A tooth chart entry is invalid.");
    }
  }
  if(signing)for(const field of fields){
    check(!field.required||observations[field.key]?.trim(),400,field.label+" is required before signing.");
  }
}
