import {publishedSite,resolveHost} from "@clinicos/core";
import {hostname} from "./hosts";

export async function loadPublishedSite(hostHeader:string|null){
  const host=await resolveHost(hostname(hostHeader));
  if(!host)return null;
  const site=await publishedSite(host);
  return site?{...site,host:host.host}:null;
}
