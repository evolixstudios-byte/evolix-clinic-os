import { NextResponse, type NextRequest } from "next/server";
import { classifyHost } from "./lib/hosts";
import {trustedEdgeHeaders} from "./lib/hosted-edge";

export function proxy(request: NextRequest) {
  const path=request.nextUrl.pathname;
  if(path==="/api/healthz"&&["GET","HEAD"].includes(request.method))return NextResponse.next();
  const forwarded=trustedEdgeHeaders(request.headers,process.env.CLINICOS_EDGE_KEY,process.env.CLINICOS_DOMAIN??"localhost");
  if(forwarded===null)return new NextResponse("Page unavailable",{status:404,headers:{"Cache-Control":"no-store"}});
  const options=forwarded?{request:{headers:forwarded}}:undefined;
  const surface=classifyHost((forwarded??request.headers).get("host"));
  if (path.startsWith("/api/") || path.startsWith("/media/") || path==="/favicon.ico") return NextResponse.next(options);
  if (/^\/(site|workspace|platform)(\/|$)/.test(path)) return new NextResponse("Page unavailable",{status:404});
  if (surface==="gateway") return path==="/" ? NextResponse.next(options) : new NextResponse("Page unavailable",{status:404});
  if(path==="/activate"&&surface!=="platform")return new NextResponse("Page unavailable",{status:404});
  const internal=process.env.CLINICOS_INTERNAL_ORIGIN??("http://127.0.0.1:"+(request.nextUrl.port||"3040"));
  // Keep hosted rewrites on Next's incoming origin so they stay inside the request.
  const target=new URL("/"+surface+(path==="/"?"":path)+request.nextUrl.search,forwarded?request.url:internal);
  const response=NextResponse.rewrite(target,options);
  if((surface==="workspace"&&path.startsWith("/portal/"))||(surface==="platform"&&path==="/activate")){
    response.headers.set("Cache-Control","private, no-store");
    response.headers.set("Referrer-Policy","no-referrer");
  }
  if(surface==="workspace"&&/^\/[^/]+\/site-preview\/?$/.test(path)){
    response.headers.set("Cache-Control","private, no-store");
    response.headers.set("Referrer-Policy","no-referrer");
    response.headers.set("X-Frame-Options","SAMEORIGIN");
  }
  return response;
}
export const config={matcher:["/((?!_next/).*)"]};


