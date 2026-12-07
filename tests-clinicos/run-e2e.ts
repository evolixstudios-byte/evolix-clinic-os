import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdtemp,rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
import { loadEnvFile } from "node:process";
import { auditWebsite } from "./lighthouse";
import { issueOwnerActivation } from "../packages/core/src/owner-activation";

try{loadEnvFile(".env.clinicos");}catch(error){if((error as NodeJS.ErrnoException).code!=="ENOENT")throw error;}
const here=createRequire(import.meta.url);
const webRequire=createRequire(new URL("../apps/web/package.json",import.meta.url));
const dbRequire=createRequire(new URL("../packages/db/package.json",import.meta.url));
const pg=dbRequire("pg") as typeof import("pg");
const url=new URL(process.env.CLINICOS_MIGRATION_DATABASE_URL??"");
if(!["127.0.0.1","localhost"].includes(url.hostname))throw new Error("Browser tests require a loopback PostgreSQL instance.");
const s3Fixture=process.env.CLINICOS_TEST_S3_ENDPOINT;
if(s3Fixture&&!/^http:\/\/127\.0\.0\.1:\d+$/.test(s3Fixture))throw new Error("S3 browser tests require a loopback fixture.");
const pool=new pg.Client({connectionString:url.href});
const namespace="clinicos_e2e_"+randomBytes(5).toString("hex");
const tmp=await mkdtemp(join(tmpdir(),"clinicos-e2e-"));
await pool.connect();
await pool.query('CREATE DATABASE "'+namespace+'"');
try{
 const runtime=new URL(process.env.CLINICOS_DATABASE_URL??"");
 runtime.pathname="/"+namespace;
 url.pathname="/"+namespace;
 const localHour=Number(new Intl.DateTimeFormat("en",{timeZone:"Asia/Kolkata",hour:"numeric",hourCycle:"h23"}).format(new Date()));
 const adjustment=11-new Date().getUTCHours();
 const testZone=localHour>=10&&localHour<19?"Asia/Kolkata":adjustment===0?"UTC":"Etc/GMT"+(adjustment>0?"-":"+")+Math.abs(adjustment);
 const accounts=Object.fromEntries(["city-care","lakeview"].map(slug=>[slug,{keyId:"rzp_test_"+randomBytes(8).toString("hex"),
   keySecret:randomBytes(24).toString("hex"),webhookSecret:randomBytes(24).toString("hex")} ]));
 const password=randomBytes(16).toString("hex");
 const ownerPassword=Array.from(randomBytes(12),byte=>String.fromCharCode(97+byte%26)).join("");
 const owner={email:"admin@clinicos.test",name:"ClinicOS test administrator"};
 const activation=issueOwnerActivation(owner);
 const env={...process.env,CLINICOS_SEED_TIMEZONE:testZone,CLINICOS_DATABASE_URL:runtime.href,CLINICOS_MIGRATION_DATABASE_URL:url.href,
   CLINICOS_ADMIN_ORIGIN:"http://admin.localhost:3041",CLINICOS_APP_ORIGIN:"http://app.localhost:3041",CLINICOS_INTERNAL_ORIGIN:"http://127.0.0.1:3041",
   CLINICOS_NEXT_DIST_DIR:".next-e2e",CLINICOS_DOMAIN:"localhost",CLINICOS_QUEUE_PREFIX:namespace,
   CLINICOS_S3_BUCKET:s3Fixture?"clinicos-fixture":"",CLINICOS_S3_ENDPOINT:s3Fixture??"",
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
   CLINICOS_SMS_RELAY_URL:"http://127.0.0.1:56381/sms",
   CLINICOS_SMS_RELAY_TOKEN:randomBytes(16).toString("hex"),CLINICOS_TEST_SMS_LOG:join(tmp,"sms.jsonl"),CLINICOS_TEST_SMS_PORT:"56381",NO_PROXY:"localhost,.localhost,127.0.0.1"};
 await run(["--import","tsx","packages/db/scripts/migrate.ts"],env);
 const lighthouse=process.argv[2]==="--lighthouse";
 if(lighthouse){
   await run(["--import","tsx","packages/db/scripts/admin.ts"],env);
   await run(["--import","tsx","tests-clinicos/seed-fixtures.ts"],env);
 }
 const next=webRequire.resolve("next/dist/bin/next");
 await run([next,"build"],env,"apps/web");
 if(lighthouse)await auditWebsite(next,env,run);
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



