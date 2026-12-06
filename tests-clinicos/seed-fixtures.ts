import {createRequire} from "node:module";
import { listMemberships, provisionClinic, publishWebsite, saveSettings, websiteSettings, workspace, type Actor } from "../packages/core/src/index";

const pg=createRequire(new URL("../packages/db/package.json",import.meta.url))("pg") as typeof import("pg");

const database=process.env.CLINICOS_MIGRATION_DATABASE_URL;
const password=process.env.CLINICOS_TEST_PASSWORD;
const domain=process.env.CLINICOS_DOMAIN??"localhost";
const migration=URL.parse(database??"");
const runtime=URL.parse(process.env.CLINICOS_DATABASE_URL??"");
if(!database||!password||password.length<16||domain!=="localhost"||!migration||!runtime||migration.pathname!==runtime.pathname||
  !/^\/clinicos_e2e_[a-f0-9]{10}$/.test(runtime.pathname)||[migration,runtime].some(url=>!["localhost","127.0.0.1"].includes(url.hostname))) {
  throw new Error("Clinic fixtures require a disposable browser-test database.");
}
const db=new pg.Client({connectionString:database});
await db.connect();
const adminEmail="admin@clinicos.test";
let admin:Actor;
try {
 const record=await db.query<Actor>('SELECT id,email,name,platform_role AS "platformRole" FROM users WHERE email=$1',[adminEmail]);
 admin=record.rows[0];
 if(!admin)throw new Error("Bootstrap the fixture platform owner first.");
}finally{await db.end();}

const catalogue={
 general:[["consultation","Consultation",30,60000],["follow-up","Follow-up visit",20,40000]],
 dental:[["consultation","Dental consultation",30,60000],["restoration","Restoration sitting",30,120000],["scaling","Cleaning session",30,90000]],
 physio:[["consultation","Physiotherapy assessment",30,70000],["rehab","Rehabilitation session",30,80000],["manual-therapy","Manual therapy session",30,100000]],
} as const;

for (const sample of [
 {slug:"city-care",name:"City Care Multi-Speciality",pack:"general",theme:"hospital-classic",doctor:"Dr. Riya Mehta",intro:"Outpatient consultations and follow-up care. Find a doctor and book a convenient visit.",address:"Main outpatient clinic, Pune",qualification:"MBBS"},
 {slug:"lakeview",name:"Lakeview Family Clinic",pack:"general",theme:"modern-care",doctor:"Dr. Arjun Shah",intro:"Family medicine and outpatient consultations, with appointments you can schedule online.",address:"Family clinic, Pune",qualification:"MBBS"},
 {slug:"brightsmile",name:"BrightSmile Dental",pack:"dental",theme:"dental-bright",doctor:"Dr. Anika Rao",intro:"Dental examinations and scheduled treatment sittings.",address:"Demonstration dental clinic, Pune",qualification:"BDS"},
 {slug:"activelife",name:"ActiveLife Physio",pack:"physio",theme:"physio-active",doctor:"Neel Patel",intro:"Physiotherapy assessments and rehabilitation sessions.",address:"Demonstration rehabilitation clinic, Pune",qualification:"BPT"},
] as const){
 const ownerEmail="owner@"+sample.slug+".clinicos.test";
 const [existing]=await getOwner(ownerEmail);
 if(existing) continue;
 const clinic=await provisionClinic(admin,{name:sample.name,slug:sample.slug,timezone:process.env.CLINICOS_SEED_TIMEZONE||"Asia/Kolkata",plan:"pro",pack:sample.pack,ownerName:sample.name+" owner",ownerEmail,ownerPassword:password});
 const [owner]=await getOwner(ownerEmail);
 const [membership]=await listMemberships(owner);
 const work=await workspace(owner,membership.id,{view:"week"});
 const settings=work.settings!;
 const branch=settings.branches[0];
 await saveSettings(owner,clinic.id,{kind:"branch",id:branch.id,name:branch.name,address:sample.address,phone:""});
 const department={...settings.departments[0],visible:true};
 await saveSettings(owner,clinic.id,{kind:"department",...department});
 const serviceIds=[];
 for(const [slug,name,minutes,price] of catalogue[sample.pack]){
   const service=await saveSettings(owner,clinic.id,{kind:"service",slug,name,minutes,price,tax:0,description:"",departmentId:department.id,visible:true,online:true});
   serviceIds.push(service.id);
 }
 const doctor=await saveSettings(owner,clinic.id,{kind:"staff",name:sample.doctor,email:"doctor@"+sample.slug+".clinicos.test",password,role:"doctor"});
 await saveSettings(owner,clinic.id,{kind:"staff",name:"Reception desk",email:"reception@"+sample.slug+".clinicos.test",password,role:"receptionist"});
 await saveSettings(owner,clinic.id,{kind:"staff",name:"Billing desk",email:"billing@"+sample.slug+".clinicos.test",password,role:"accountant"});
 const profile=await saveSettings(owner,clinic.id,{kind:"doctor",membershipId:doctor.id,departmentId:department.id,slug:sample.slug+"-doctor",name:sample.doctor,qualification:sample.qualification,bio:sample.intro,photo:"",visible:true,serviceIds});
 for(const weekday of [1,2,3,4,5,6,7]) await saveSettings(owner,clinic.id,{kind:"hours",staffId:profile.id,branchId:branch.id,weekday,start:"08:00",end:"21:00"});
 const website=await websiteSettings(owner,clinic.id);
 await publishWebsite(owner,clinic.id,{revision:website.revision,content:{...website.draft,theme:sample.theme,headline:sample.name,
   intro:sample.intro}});
}
console.log("ClinicOS fixtures are ready in the disposable browser-test database.");

async function getOwner(email:string){
 const client=new pg.Client({connectionString:database});
 await client.connect();
 try{return (await client.query<Actor>('SELECT id,email,name,platform_role AS "platformRole" FROM users WHERE email=$1',[email])).rows;}
 finally{await client.end();}
}



