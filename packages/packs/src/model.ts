export type Choice={value:string;label:string};
export type ObservationField={key:string;label:string;maxLength:number;required?:boolean}&(
  {kind?:"text"|"textarea"|"short-text"}|{kind:"select"|"multiselect";options:readonly Choice[]}|{kind:"number";min:number;max:number;unit:string}|
  {kind:"checkbox"|"date"}|
  {kind:"chart";groups:readonly {label:string;values:readonly string[]}[];options:readonly Choice[]}
);
export type TreatmentConfig={
  name:string;session:string;targetLabel:string;detailLabel:string;targets:readonly Choice[];details:readonly Choice[];
  detailLimit:number;serviceSlugs:readonly string[];
  measuredFields:readonly string[];referenceFields:readonly string[];
  offer:{serviceSlug:string;name:string;sessions:number;validDays:number};
  recall:{interval:number;unit:"days"|"months"};
};

export function readSelections(value:string|undefined):string[]{
  if(!value)return [];
  try{
    const entries:unknown=JSON.parse(value);
    if(Array.isArray(entries)&&entries.every(entry=>typeof entry==="string"))return entries;
  }catch{}
  return [];
}

export function readChart(value:string|undefined):Record<string,string>{
  if(!value)return {};
  try{
    const content:unknown=JSON.parse(value);
    if(content && typeof content==="object" && !Array.isArray(content) &&
      Object.values(content).every(entry=>typeof entry==="string"))return content as Record<string,string>;
  }catch{}
  return {};
}

