import { headers } from "next/headers";
import {NextRequest} from "next/server";
import { handlers } from "../../../../auth";
import { classifyHost } from "../../../../lib/hosts";

function permitted(host: string | null) { const surface=classifyHost(host); return surface==="platform"||surface==="workspace"; }
function authRequest(request:NextRequest,host:string|null){
  if(!process.env.CLINICOS_EDGE_KEY||!host)return request;
  const url=new URL(request.url);
  url.protocol="https:";
  url.host=host;
  return new NextRequest(url,request);
}
export async function GET(request:Parameters<typeof handlers.GET>[0]) {
  const host=(await headers()).get("host");
  return permitted(host) ? handlers.GET(authRequest(request,host)) : new Response(null,{status:404});
}
export async function POST(request:Parameters<typeof handlers.POST>[0]) {
  const host=(await headers()).get("host");
  return permitted(host) ? handlers.POST(authRequest(request,host)) : new Response(null,{status:404});
}
