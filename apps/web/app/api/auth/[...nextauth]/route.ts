import { headers } from "next/headers";
import { handlers } from "../../../../auth";
import { classifyHost } from "../../../../lib/hosts";

function permitted(host: string | null) { const surface=classifyHost(host); return surface==="platform"||surface==="workspace"; }
export async function GET(request:Parameters<typeof handlers.GET>[0]) {
  return permitted((await headers()).get("host")) ? handlers.GET(request) : new Response(null,{status:404});
}
export async function POST(request:Parameters<typeof handlers.POST>[0]) {
  return permitted((await headers()).get("host")) ? handlers.POST(request) : new Response(null,{status:404});
}
