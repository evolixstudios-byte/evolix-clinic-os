import {expect,test} from "@playwright/test";
import {spawn} from "node:child_process";
import {randomBytes} from "node:crypto";
import {createRequire} from "node:module";
import {fileURLToPath} from "node:url";

test("Render origin serves readiness and routes only authenticated Cloudflare requests",async()=>{
  const key=randomBytes(32).toString("hex");
  const appPath=fileURLToPath(new URL("../apps/web",import.meta.url));
  const next=createRequire(new URL("../apps/web/package.json",import.meta.url)).resolve("next/dist/bin/next");
  const port=3048;
  const origin="http://127.0.0.1:"+port;
  const edgeDomain="evolixstudios.workers.dev";
  const host="app."+edgeDomain;
  const ingress={"x-forwarded-proto":"https"};
  const trusted={...ingress,"x-clinicos-edge-key":key,"x-clinicos-edge-host":host};
  const child=spawn(process.execPath,[next,"start","--hostname","0.0.0.0","--port",String(port)],{
    cwd:appPath,stdio:"ignore",env:{...process.env,CLINICOS_EDGE_KEY:key,CLINICOS_DOMAIN:edgeDomain,
      CLINICOS_INTERNAL_ORIGIN:origin,CLINICOS_APP_ORIGIN:"https://"+host,
      CLINICOS_ADMIN_ORIGIN:"https://admin."+edgeDomain,CLINICOS_GATEWAY_ORIGIN:"https://clinicos."+edgeDomain,AUTH_URL:""},
  });
  try{
    await expect.poll(async()=>fetch(origin+"/api/healthz").then(response=>response.status).catch(()=>0),{timeout:30000}).toBe(200);
    expect((await fetch(origin+"/sign-in",{headers:ingress})).status).toBe(404);
    const gateway=await fetch(origin+"/",{headers:{...trusted,"x-clinicos-edge-host":"clinicos."+edgeDomain}});
    expect(gateway.status).toBe(200);
    const gatewayHtml=await gateway.text();
    expect(gatewayHtml).toContain(`href="https://admin.${edgeDomain}"`);
    expect(gatewayHtml).toContain(`href="https://${host}"`);
    const view=await fetch(origin+"/sign-in",{headers:trusted});
    expect(view.status).toBe(200);
    expect(await view.text()).toContain("Your clinic, in one place.");
    const administration=await fetch(origin+"/sign-in",{headers:{...trusted,"x-clinicos-edge-host":"admin."+edgeDomain}});
    expect(administration.status).toBe(200);
    expect(await administration.text()).toContain("Every clinic, one platform.");

    const csrf=await fetch(origin+"/api/auth/csrf",{headers:trusted});
    expect(csrf.status).toBe(200);
    expect((await csrf.json()).csrfToken).toBeTruthy();
    expect(csrf.headers.getSetCookie().some(cookie=>cookie.includes("Secure"))).toBe(true);
    const submit=(source:string)=>fetch(origin+"/api/clinic",{method:"POST",headers:{
      ...trusted,origin:source,"content-type":"application/json"},body:JSON.stringify({action:"probe",data:{}})});
    expect((await submit("https://"+host)).status).toBe(401);
    expect((await submit("https://unknown.example")).status).toBe(403);
  }finally{
    if(child.exitCode===null){
      child.kill();
      await new Promise<void>(resolve=>child.once("exit",()=>resolve()));
    }
  }
});
