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
