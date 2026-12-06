import type {ObservationField,TreatmentConfig} from "../src/model";

const quadrants=[
  {label:"Upper permanent teeth",values:"18 17 16 15 14 13 12 11 21 22 23 24 25 26 27 28".split(" ")},
  {label:"Lower permanent teeth",values:"48 47 46 45 44 43 42 41 31 32 33 34 35 36 37 38".split(" ")},
  {label:"Upper primary teeth",values:"55 54 53 52 51 61 62 63 64 65".split(" ")},
  {label:"Lower primary teeth",values:"85 84 83 82 81 71 72 73 74 75".split(" ")},
];
const choices=(values:string[])=>values.map(value=>({value,label:value}));
export const dental={
  name:"Dental", terminology:{patient:"Patient",provider:"Dentist",encounter:"Dental consultation"},
  department:{slug:"dentistry",name:"Dentistry"},
  site:{theme:"dental-bright",sections:["hero","department_grid","doctor_directory","service_list","timings_card","appointment_cta"]},
  consultation:{version:1,fields:[
    {key:"history",label:"Dental history",maxLength:2000},
    {key:"odontogram",label:"Tooth chart (FDI)",maxLength:2000,kind:"chart",groups:quadrants,
      options:choices(["Healthy","Caries","Filling","Crown","Missing","Implant","Fracture","Root canal treatment"])},
    {key:"exam",label:"Dental examination",maxLength:2000},
  ] satisfies ObservationField[]},
  treatment:{
    name:"Treatment plan",session:"Sitting",targetLabel:"Tooth (FDI)",detailLabel:"Surfaces",
    targets:quadrants.flatMap(group=>group.values.map(value=>({value,label:"Tooth "+value}))),
    details:choices(["Mesial","Distal","Buccal","Lingual","Occlusal","Incisal"]),detailLimit:6,
    serviceSlugs:["restoration","scaling"],measuredFields:[],referenceFields:["odontogram"],
    offer:{serviceSlug:"scaling",name:"Two-session cleaning package",sessions:2,validDays:90},
    recall:{interval:6,unit:"months"},
  } satisfies TreatmentConfig,
} as const;
