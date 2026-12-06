import {cookies} from "next/headers";
import {notFound,redirect} from "next/navigation";
import {cache} from "react";
import {ClinicError,publishedSite,resolveHost} from "@clinicos/core";
import {dashboardOrigin,publicOrigin} from "./hosts";

export function resolvePortalClinic(slug:string){
  if(!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)||slug.length>55)return null;
  return resolveHost(slug+"."+(process.env.CLINICOS_DOMAIN??"localhost"));
}

export const portalCookie=(slug:string)=>(new URL(dashboardOrigin()).protocol==="https:"?"__Host-":"")+"clinicos_patient_"+slug;

export const loadPortal=cache(async(slug:string)=>{
  const clinic=await resolvePortalClinic(slug);
  if(!clinic)notFound();
  const published=await publishedSite(clinic);
  if(!published)notFound();
  const token=(await cookies()).get(portalCookie(slug))?.value;
  return {clinic,published,token,base:"/portal/"+slug,site:publicOrigin(clinic.host)};
});

export function portalPageError(error:unknown,base:string):never{
  if(error instanceof ClinicError){
    if(error.status===401)redirect(base);
    if(error.status===403||error.status===404)notFound();
  }
  throw error;
}
