import {expect,test} from "@playwright/test";
import {spawn} from "node:child_process";
import {randomBytes} from "node:crypto";
import {createRequire} from "node:module";
import {fileURLToPath} from "node:url";

test("the ClinicOS loader opens the original page after readiness",async({page})=>{
  const host="app.clinicos.test";
  const url=`https://${host}/sign-in?from=workspace`;
  const edge=createRequire(import.meta.url)("../deploy/cloudflare/worker.mjs").default as {
    fetch(request:Request,env:Record<string,string>):Promise<Response>;
  };
  const fetchOrigin=globalThis.fetch;
  const loading=await (async()=>{
    globalThis.fetch=async()=>new Response("<!doctype html><title>Render - Application loading</title>",{
      headers:{"content-type":"text/html"},
    });
    try{
      return await edge.fetch(new Request(url,{headers:{accept:"text/html"}}),{
        CLINICOS_PUBLIC_HOST:host,CLINICOS_RENDER_ORIGIN:"https://fixture.onrender.com",
        CLINICOS_EDGE_KEY:randomBytes(32).toString("hex"),
      });
    }finally{
      globalThis.fetch=fetchOrigin;
    }
  })();
  const html=await loading.text();
  let visits=0;
  let checks=0;
  await page.setViewportSize({width:375,height:667});
  await page.emulateMedia({reducedMotion:"reduce"});
  await page.route(`https://${host}/**`,async route=>{
    const address=route.request().url();
    if(address===`https://${host}/api/healthz`){
      checks+=1;
      await route.fulfill(checks===1?{status:503,json:{status:"unavailable"}}:{json:{status:"ready"}});
      return;
    }
    expect(address).toBe(url);
    visits+=1;
    await route.fulfill(visits===1?{
      status:loading.status,headers:Object.fromEntries(loading.headers),body:html,
    }:{contentType:"text/html",body:"<h1>Clinic sign-in</h1>"});
  });
  await page.goto(url,{waitUntil:"domcontentloaded"});
  await expect(page.getByRole("heading",{name:"Opening ClinicOS"})).toBeVisible();
  await expect(page.locator("#spinner")).toHaveCSS("animation-name","none");
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(375);
  await expect(page.getByRole("heading",{name:"Clinic sign-in"})).toBeVisible();
  expect(page.url()).toBe(url);
  expect(checks).toBe(2);
  expect(visits).toBe(2);
});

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
    await expect.poll(async()=>fetch(origin+"/api/healthz").then(response=>response.status).catch(()=>0),{timeout:60000}).toBe(200);
    expect((await fetch(origin+"/sign-in",{headers:ingress})).status).toBe(404);
    const gateway=await fetch(origin+"/",{headers:{...trusted,"x-clinicos-edge-host":"clinicos."+edgeDomain}});
    expect(gateway.status).toBe(200);
    const gatewayHtml=await gateway.text();
    expect(gatewayHtml).toContain(`href="https://admin.${edgeDomain}"`);
    expect(gatewayHtml).toContain(`href="https://${host}"`);
    const view=await fetch(origin+"/sign-in",{headers:trusted});
    expect(view.status).toBe(200);
    const workspaceSignIn=await view.text();
    expect(workspaceSignIn).toContain("<h1>Clinic workspace sign in</h1>");
    expect(workspaceSignIn).toMatch(/<input[^>]*type="password"[^>]*name="password"/);
    const administration=await fetch(origin+"/sign-in",{headers:{...trusted,"x-clinicos-edge-host":"admin."+edgeDomain}});
    expect(administration.status).toBe(200);
    expect(await administration.text()).toContain("<h1>Platform sign in</h1>");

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
