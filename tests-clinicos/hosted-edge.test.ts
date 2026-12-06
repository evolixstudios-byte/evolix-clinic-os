import {describe,expect,it} from "vitest";
import {trustedEdgeHeaders} from "../apps/web/lib/hosted-edge";

const domain="evolixstudios.workers.dev";
const key="fixture-edge-key-with-at-least-32-characters";
function inbound(host:string,secret=key){
  return new Headers({host:"fixture.onrender.com","x-clinicos-edge-host":host,"x-clinicos-edge-key":secret,
    origin:"https://app."+domain,"x-forwarded-host":"unknown.example","x-forwarded-proto":"http",
    forwarded:"host=unknown.example"});
}

describe("hosted edge request routing",()=>{
  it("uses the Cloudflare hostname and strips the shared key before forwarding",()=>{
    const headers=trustedEdgeHeaders(inbound("app."+domain),key,domain);
    expect(headers?.get("host")).toBe("app."+domain);
    expect(headers?.get("x-forwarded-host")).toBe("app."+domain);
    expect(headers?.get("x-forwarded-proto")).toBe("https");
    expect(headers?.get("origin")).toBe("https://app."+domain);
    expect(headers?.has("x-clinicos-edge-key")).toBe(false);
    expect(headers?.has("forwarded")).toBe(false);
  });

  it("rejects direct or untrusted requests and hosts outside the assigned Workers subdomain",()=>{
    expect(trustedEdgeHeaders(new Headers(),key,domain)).toBeNull();
    expect(trustedEdgeHeaders(inbound("admin."+domain,"wrong"),key,domain)).toBeNull();
    expect(trustedEdgeHeaders(inbound("untrusted.workers.dev"),key,domain)).toBeNull();
    expect(trustedEdgeHeaders(inbound("app.other."+domain),key,domain)).toBeNull();
    expect(trustedEdgeHeaders(inbound("app."+domain+":443"),key,domain)).toBeNull();
    expect(trustedEdgeHeaders(inbound("app."+domain),undefined,domain)).toBeUndefined();
  });
});
