import assert from "node:assert/strict";
import {test} from "node:test";
import edge from "../deploy/cloudflare/worker.mjs";

const config={
  CLINICOS_PUBLIC_HOST:"app.evolixstudios.workers.dev",
  CLINICOS_RENDER_ORIGIN:"https://fixture.onrender.com",
  CLINICOS_EDGE_KEY:"fixture-edge-key-with-at-least-32-characters",
};

test("the Cloudflare worker passes a booking request to Render without caching it",async t=>{
  const outbound=t.mock.method(globalThis,"fetch",async (url,options)=>{
    assert.equal(url.href,"https://fixture.onrender.com/api/clinic?clinic=test");
    assert.equal(options.method,"POST");
    assert.equal(options.headers.get("x-clinicos-edge-host"),config.CLINICOS_PUBLIC_HOST);
    assert.equal(options.headers.get("x-clinicos-edge-key"),config.CLINICOS_EDGE_KEY);
    assert.equal(options.headers.get("origin"),"https://"+config.CLINICOS_PUBLIC_HOST);
    assert.equal(options.headers.has("host"),false);
    assert.equal(options.redirect,"manual");
    assert.equal(options.cache,"no-store");
    assert.equal(await new Response(options.body).text(),'{"action":"slots"}');
    return new Response(null,{status:303,headers:{location:"https://fixture.onrender.com/sign-in"}});
  });
  const result=await edge.fetch(new Request("https://"+config.CLINICOS_PUBLIC_HOST+"/api/clinic?clinic=test",{
    method:"POST",body:'{"action":"slots"}',headers:{origin:"https://"+config.CLINICOS_PUBLIC_HOST,
      host:"untrusted.example","x-clinicos-edge-host":"untrusted.example","x-clinicos-edge-key":"untrusted"},
  }),config);
  assert.equal(result.status,303);
  assert.equal(result.headers.get("location"),"https://"+config.CLINICOS_PUBLIC_HOST+"/sign-in");
  assert.equal(result.headers.get("cache-control"),"private, no-store");
  assert.equal(outbound.mock.callCount(),1);
});

test("the worker only serves its configured public hostname and a Render origin",async t=>{
  const outbound=t.mock.method(globalThis,"fetch",()=>{throw new Error("Unexpected network request");});
  assert.equal((await edge.fetch(new Request("https://untrusted.example/"),config)).status,404);
  assert.equal((await edge.fetch(new Request("https://"+config.CLINICOS_PUBLIC_HOST+"/"),
    {...config,CLINICOS_RENDER_ORIGIN:"http://untrusted.example"})).status,503);
  assert.equal(outbound.mock.callCount(),0);
});

test("a successful-status Render loading page becomes a ClinicOS loader",async t=>{
  const loading=new ReadableStream({start(controller){
    const encoder=new TextEncoder();
    controller.enqueue(encoder.encode("<!doctype html><html><head><tit"));
    controller.enqueue(encoder.encode("le>Render - Application loading</title></head></html>"));
    controller.close();
  }});
  t.mock.method(globalThis,"fetch",async()=>new Response(loading,{headers:{"content-type":"text/html"}}));
  const result=await edge.fetch(new Request("https://"+config.CLINICOS_PUBLIC_HOST+"/sign-in?from=home",{
    headers:{"sec-fetch-mode":"navigate","accept":"text/html"},
  }),config);
  const body=await result.text();
  assert.equal(result.status,503);
  assert.equal(result.headers.get("cache-control"),"private, no-store");
  assert.match(body,/Opening ClinicOS/);
  assert.match(body,/\/api\/healthz/);
  assert.doesNotMatch(body,/Render - Application loading/);
});

test("the worker returns a retryable JSON error without replaying API writes",async t=>{
  const origin=t.mock.method(globalThis,"fetch",async()=>new Response("<title>Render - Application loading</title>",{
    status:503,headers:{"content-type":"text/html","x-render-routing":"hibernate-wake-error"},
  }));
  const result=await edge.fetch(new Request("https://"+config.CLINICOS_PUBLIC_HOST+"/api/clinic",{
    method:"POST",body:"{}",headers:{"accept":"application/json"},
  }),config);
  assert.equal(result.status,503);
  assert.equal(result.headers.get("retry-after"),"5");
  assert.match(result.headers.get("content-type"),/^application\/json/);
  assert.match((await result.json()).error,/Try again/);
  assert.equal(origin.mock.callCount(),1);
});

test("the worker preserves warm sign-in pages and ClinicOS health responses",async t=>{
  const page="<!doctype html><head><title>ClinicOS</title></head><body>Sign in</body>";
  const origin=t.mock.method(globalThis,"fetch",async url=>url.pathname==="/api/healthz"
    ?Response.json({status:"ready"})
    :new Response(page,{headers:{"content-type":"text/html","set-cookie":"fixture=1; Secure; HttpOnly"}}));
  const host="https://"+config.CLINICOS_PUBLIC_HOST;
  const pageResponse=await edge.fetch(new Request(host+"/sign-in",{headers:{accept:"text/html"}}),config);
  assert.equal(await pageResponse.text(),page);
  assert.equal(pageResponse.headers.get("set-cookie"),"fixture=1; Secure; HttpOnly");
  const health=await edge.fetch(new Request(host+"/api/healthz"),config);
  assert.deepEqual(await health.json(),{status:"ready"});
  assert.equal(origin.mock.callCount(),2);
});
