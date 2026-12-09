import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdtemp,rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
import { loadEnvFile } from "node:process";
import { auditWebsite } from "./lighthouse";
import { issueOwnerActivation } from "../packages/core/src/owner-activation";
import { accountPassword } from "../packages/core/src/password";

try{loadEnvFile(".env.clinicos");}catch(error){if((error as NodeJS.ErrnoException).code!=="ENOENT")throw error;}
const here=createRequire(import.meta.url);
const webRequire=createRequire(new URL("../apps/web/package.json",import.meta.url));
const dbRequire=createRequire(new URL("../packages/db/package.json",import.meta.url));
const pg=dbRequire("pg") as typeof import("pg");
const url=new URL(process.env.CLINICOS_MIGRATION_DATABASE_URL??"");
const runtime=new URL(process.env.CLINICOS_DATABASE_URL??"");
if([url,runtime].some(connection=>!["127.0.0.1","localhost"].includes(connection.hostname))) {
 throw new Error("ClinicOS browser fixtures require loopback PostgreSQL connections.");
}
const demo=process.argv[2]==="--demo";
const lighthouse=process.argv[2]==="--lighthouse";
const port=demo?Number(process.env.CLINICOS_DEMO_PORT??3042):3041;
const smsPort=demo?Number(process.env.CLINICOS_DEMO_SMS_PORT??56481):56381;
if([port,smsPort].some(value=>!Number.isInteger(value)||value<1024||value>65535)||port===smsPort){
 throw new Error("Choose separate, valid ports for the ClinicOS app and demo text inbox.");
}
const demoPassword=demo?accountPassword.safeParse(process.env.CLINICOS_DEMO_PASSWORD):null;
if(demoPassword&&!demoPassword.success)throw new Error("Set a demo password using scripts/Start-ClinicOS-Demo.ps1.");
const s3Fixture=process.env.CLINICOS_TEST_S3_ENDPOINT;
if(s3Fixture&&!/^http:\/\/127\.0\.0\.1:\d+$/.test(s3Fixture))throw new Error("S3 browser tests require a loopback fixture.");
const pool=new pg.Client({connectionString:url.href});
const namespace="clinicos_e2e_"+randomBytes(5).toString("hex");
const tmp=await mkdtemp(join(tmpdir(),"clinicos-e2e-"));
await pool.connect();
await pool.query('CREATE DATABASE "'+namespace+'"');
try{
 runtime.pathname="/"+namespace;
 url.pathname="/"+namespace;
 const localHour=Number(new Intl.DateTimeFormat("en",{timeZone:"Asia/Kolkata",hour:"numeric",hourCycle:"h23"}).format(new Date()));
 const adjustment=11-new Date().getUTCHours();
 const testZone=localHour>=10&&localHour<19?"Asia/Kolkata":adjustment===0?"UTC":"Etc/GMT"+(adjustment>0?"-":"+")+Math.abs(adjustment);
 const accounts=Object.fromEntries(["city-care","lakeview"].map(slug=>[slug,{keyId:"rzp_test_"+randomBytes(8).toString("hex"),
   keySecret:randomBytes(24).toString("hex"),webhookSecret:randomBytes(24).toString("hex")} ]));
 const password=demoPassword?.data??randomBytes(16).toString("hex");
 const ownerPassword=demo?password:Array.from(randomBytes(7),byte=>String.fromCharCode(97+byte%26)).join("");
 const owner={email:"admin@clinicos.test",name:"ClinicOS test administrator"};
 const activation=issueOwnerActivation(owner);
 const env={...process.env,CLINICOS_SEED_TIMEZONE:testZone,CLINICOS_DATABASE_URL:runtime.href,CLINICOS_MIGRATION_DATABASE_URL:url.href,
   CLINICOS_ADMIN_ORIGIN:`http://admin.localhost:${port}`,CLINICOS_APP_ORIGIN:`http://app.localhost:${port}`,CLINICOS_INTERNAL_ORIGIN:`http://127.0.0.1:${port}`,
   CLINICOS_NEXT_DIST_DIR:demo?`.next-demo-${port}`:".next-e2e",CLINICOS_DOMAIN:"localhost",CLINICOS_QUEUE_PREFIX:namespace,
   CLINICOS_S3_BUCKET:!demo&&s3Fixture?"clinicos-fixture":"",CLINICOS_S3_ENDPOINT:demo?"":s3Fixture??"",
   CLINICOS_S3_ACCESS_KEY_ID:s3Fixture?"S3RVER":"",CLINICOS_S3_SECRET_ACCESS_KEY:s3Fixture?"S3RVER":"",
   CLINICOS_S3_SESSION_TOKEN:"",
   CLINICOS_TEST_PAYMENTS_ORIGIN:"http://127.0.0.1:56382",CLINICOS_RAZORPAY_ACCOUNTS:JSON.stringify(accounts),
   CLINICOS_TEST_DNS_SERVER:"127.0.0.1:56383",CLINICOS_TEST_DNS_TOKEN:randomBytes(24).toString("hex"),
   CLINICOS_TEST_WHATSAPP_ORIGIN:"http://127.0.0.1:56385",CLINICOS_TEST_WHATSAPP_LOG:join(tmp,"whatsapp.jsonl"),
   CLINICOS_WHATSAPP_ACCOUNTS:JSON.stringify({"city-care":{accountId:"120001",token:randomBytes(24).toString("hex")}}),
   CLINICOS_WHATSAPP_RELAY_URL:"http://127.0.0.1:56385/whatsapp",CLINICOS_WHATSAPP_RELAY_TOKEN:randomBytes(24).toString("hex"),
   CLINICOS_CUSTOM_DOMAIN_TARGET:"sites.localhost",CLINICOS_CUSTOM_DOMAIN_IPS:"",
   CLINICOS_TEST_PASSWORD:password,CLINICOS_BOOTSTRAP_PASSWORD:ownerPassword,CLINICOS_BOOTSTRAP_EMAIL:owner.email,CLINICOS_BOOTSTRAP_NAME:owner.name,
   CLINICOS_OWNER_ACTIVATION:JSON.stringify(activation.config),CLINICOS_TEST_ACTIVATION_CODE:activation.code,
   CLINICOS_SMS_RELAY_URL:`http://127.0.0.1:${smsPort}/sms`,
   CLINICOS_SMS_RELAY_TOKEN:randomBytes(16).toString("hex"),CLINICOS_TEST_SMS_LOG:join(tmp,"sms.jsonl"),CLINICOS_TEST_SMS_PORT:String(smsPort),
   CLINICOS_TEST_SMS_INBOX:demo?"1":"",NO_PROXY:"localhost,.localhost,127.0.0.1"};
 if(demo) Object.assign(env,{
   AUTH_SECRET:randomBytes(32).toString("hex"),AUTH_TRUST_HOST:"true",AUTH_URL:"",
   CLINICOS_EDGE_KEY:"",CLINICOS_GATEWAY_ORIGIN:"",CLINICOS_OWNER_ACTIVATION:"",
   CLINICOS_PHONE_SECRET:randomBytes(32).toString("hex"),CLINICOS_REDIS_URL:"redis://127.0.0.1:56379",
   CLINICOS_RAZORPAY_ACCOUNTS:"",CLINICOS_WHATSAPP_ACCOUNTS:"",CLINICOS_WHATSAPP_RELAY_URL:"",CLINICOS_WHATSAPP_RELAY_TOKEN:"",
 });
 await run(["--import","tsx","packages/db/scripts/migrate.ts"],env);
 if(demo||lighthouse){
   await run(["--import","tsx","packages/db/scripts/admin.ts"],env);
   await run(["--import","tsx","tests-clinicos/seed-fixtures.ts"],env);
 }
 const next=webRequire.resolve("next/dist/bin/next");
 await run([next,"build"],env,"apps/web");
 if(demo)await serveDemo(next,env);
 else if(lighthouse)await auditWebsite(next,env,run);
 else await run([here.resolve("@playwright/test/cli"),"test","--config","playwright.clinicos.config.ts",...process.argv.slice(2)],env);
}finally{
 await pool.query('DROP DATABASE "'+namespace+'" WITH (FORCE)');
 await pool.end();
 await rm(tmp,{recursive:true,force:true});
}

function run(args:string[],env:NodeJS.ProcessEnv,cwd?:string){
 return new Promise<void>((resolve,reject)=>{
  const child=spawn(process.execPath,args,{env,cwd,stdio:"inherit"});
  child.on("error",reject);
  child.on("exit",(status)=>status===0?resolve():reject(new Error("Browser verification command exited with status "+status)));
 });
}

async function serveDemo(next:string,env:NodeJS.ProcessEnv) {
 const start=(args:string[],cwd?:string)=>spawn(process.execPath,args,{env,cwd,stdio:"inherit"});
 const children=[
   start(["tests-clinicos/local-sms.mjs"]),
   start(["--import","tsx","packages/notifications/src/worker.ts"]),
   start([next,"start","--hostname","127.0.0.1","--port",String(port)],"apps/web"),
 ];
 let stop!:()=>void;
 const stopping=new Promise<void>(resolve=>{stop=resolve;});
 process.once("SIGINT",stop);
 process.once("SIGTERM",stop);
 const exits=children.map(child=>new Promise<void>((resolve,reject)=>{
   child.once("error",reject);
   child.once("exit",status=>status===0?resolve():reject(new Error("A demo process stopped with status "+status)));
 }));
 try {
   console.log(`\nClinicOS local demo · http://city-care.localhost:${port}`);
   console.log(`Platform admin · ${env.CLINICOS_ADMIN_ORIGIN}/sign-in · admin@clinicos.test`);
   console.log(`Clinic workspace · ${env.CLINICOS_APP_ORIGIN}/sign-in · owner@city-care.clinicos.test`);
   console.log(`Test SMS inbox · http://127.0.0.1:${smsPort}/inbox`);
   await Promise.race([stopping,...exits]);
 }finally{
   for(const child of children)child.kill();
   await Promise.allSettled(exits);
   process.removeListener("SIGINT",stop);
   process.removeListener("SIGTERM",stop);
 }
}



