import { notFound } from "next/navigation";
import { headers } from "next/headers";
import { cache } from "react";
import { loadPublishedSite } from "./published-site";

export const loadSite=cache(async()=>{
  const data=await loadPublishedSite((await headers()).get("host"));
  if(!data) notFound();
  return data;
});
export function localDate(timezone:string) {
  return new Intl.DateTimeFormat("en-CA",{timeZone:timezone,year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
}
