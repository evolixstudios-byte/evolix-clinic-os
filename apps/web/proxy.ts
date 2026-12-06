import { NextResponse, type NextRequest } from "next/server";
import { classifyHost } from "./lib/hosts";

export function proxy(request: NextRequest) {
  const surface=classifyHost(request.headers.get("host"));
  const path=request.nextUrl.pathname;
  if (path.startsWith("/api/") || path.startsWith("/media/") || path==="/favicon.ico") return NextResponse.next();
  if (/^\/(site|workspace|platform)(\/|$)/.test(path)) return new NextResponse("Page unavailable",{status:404});
  if (surface==="gateway") return path==="/" ? NextResponse.next() : new NextResponse("Page unavailable",{status:404});
  const internal=process.env.CLINICOS_INTERNAL_ORIGIN??("http://127.0.0.1:"+(request.nextUrl.port||"3040"));
  const target=new URL("/"+surface+(path==="/"?"":path)+request.nextUrl.search,internal);
  const response=NextResponse.rewrite(target);
  if(surface==="workspace"&&path.startsWith("/portal/")){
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


