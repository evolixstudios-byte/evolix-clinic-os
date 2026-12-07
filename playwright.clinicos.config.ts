import { defineConfig } from "@playwright/test";
import { existsSync } from "node:fs";

const chrome="C:/Program Files/Google/Chrome/Application/chrome.exe";
export default defineConfig({
 testDir:"./tests-clinicos",timeout:175000,workers:1,expect:{timeout:20000},
 projects:[
   {name:"platform setup",testMatch:"platform-activation.setup.ts"},
   {name:"clinic workflows",testMatch:"**/*.e2e.ts",dependencies:["platform setup"]},
 ],
 outputDir:"output/clinicos-playwright",
 use:{actionTimeout:15000,launchOptions:{executablePath:existsSync(chrome)?chrome:undefined,
   args:["--host-resolver-rules=MAP www.website-demo.example 127.0.0.1","--no-proxy-server"]},screenshot:"only-on-failure",trace:"retain-on-failure"},
 webServer:[
   {command:"node tests-clinicos/local-sms.mjs",port:56381,timeout:30000},
   {command:"node tests-clinicos/local-payments.mjs",port:56382,timeout:30000},
   {command:"node tests-clinicos/local-dns.mjs",port:56384,timeout:30000},
   {command:"node tests-clinicos/local-whatsapp.mjs",port:56385,timeout:30000},
   {command:"node --import tsx packages/notifications/src/worker.ts",wait:{stdout:/notification worker started/},timeout:30000},
   {command:"pnpm --filter @clinicos/web exec next start --hostname 127.0.0.1 --port 3041",port:3041,timeout:90000},
 ],
});



