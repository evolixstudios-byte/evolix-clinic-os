import {createHash,timingSafeEqual} from "node:crypto";

const digest=(input:string)=>createHash("sha256").update(input).digest();

export function trustedEdgeHeaders(incoming:Headers,key:string|undefined,domain:string){
  if(!key)return undefined;
  const received=incoming.get("x-clinicos-edge-key");
  if(key.length<32||!received||!timingSafeEqual(digest(key),digest(received)))return null;

  const host=incoming.get("x-clinicos-edge-host")??"";
  const suffix="."+domain;
  const service=host.endsWith(suffix)?host.slice(0,-suffix.length):"";
  if(!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(service))return null;

  const headers=new Headers(incoming);
  headers.delete("x-clinicos-edge-key");
  headers.delete("x-clinicos-edge-host");
  headers.delete("forwarded");
  headers.set("host",host);
  headers.set("x-forwarded-host",host);
  headers.set("x-forwarded-proto","https");
  headers.set("x-forwarded-port","443");
  return headers;
}
