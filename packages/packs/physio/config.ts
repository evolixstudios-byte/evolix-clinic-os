import type {ObservationField,TreatmentConfig} from "../src/model";

const regions=[
  {value:"neck",label:"Neck"},{value:"shoulder",label:"Shoulder"},{value:"upper-back",label:"Upper back"},
  {value:"elbow",label:"Elbow"},{value:"wrist",label:"Wrist and hand"},{value:"lower-back",label:"Lower back"},
  {value:"hip",label:"Hip"},{value:"knee",label:"Knee"},{value:"ankle",label:"Ankle and foot"},
];
export const physio={
  name:"Physiotherapy",terminology:{patient:"Patient",provider:"Physiotherapist",encounter:"Physiotherapy assessment"},
  department:{slug:"physiotherapy",name:"Physiotherapy"},
  site:{theme:"physio-active",sections:["hero","department_grid","doctor_directory","service_list","timings_card","appointment_cta"]},
  consultation:{version:1,fields:[
    {key:"history",label:"Symptom history",maxLength:2000},
    {key:"bodyRegion",label:"Body region",maxLength:40,kind:"select",options:regions},
    {key:"pain",label:"Pain score",kind:"number",min:0,max:10,unit:"0–10",maxLength:10},
    {key:"rom",label:"Range of motion and strength",maxLength:2000},
    {key:"goals",label:"Functional goals",maxLength:2000},
    {key:"sessionNotes",label:"Session and home exercise notes",maxLength:2000},
  ] satisfies ObservationField[]},
  treatment:{
    name:"Rehab plan",session:"Session",targetLabel:"Body region",detailLabel:"Side",targets:regions,
    details:[{value:"left",label:"Left"},{value:"right",label:"Right"},{value:"both",label:"Both"},{value:"central",label:"Central"}],
    detailLimit:1,serviceSlugs:["rehab","manual-therapy"],measuredFields:["pain","rom","sessionNotes"],referenceFields:["pain","rom","goals"],
    offer:{serviceSlug:"rehab",name:"Ten-session rehab package",sessions:10,validDays:90},
    recall:{interval:30,unit:"days"},
  } satisfies TreatmentConfig,
} as const;
