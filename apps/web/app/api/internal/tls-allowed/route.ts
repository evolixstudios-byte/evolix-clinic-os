import {normalizeDomain,resolveHost} from "@clinicos/core";

export async function GET(request:Request){
  const input=new URL(request.url).searchParams.get("domain")??"";
  const host=normalizeDomain(input);
  if(!host||host.length>253||host!==input.toLowerCase().replace(/\.$/,""))return new Response(null,{status:403});
  const clinic=await resolveHost(host);
  return new Response(null,{status:clinic?204:403,headers:{"Cache-Control":"no-store"}});
}
