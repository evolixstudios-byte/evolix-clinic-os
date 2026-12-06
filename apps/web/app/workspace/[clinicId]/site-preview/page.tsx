import {notFound} from "next/navigation";
import {ClinicError,previewWebsite} from "@clinicos/core";
import {WebsiteFrame,WebsiteHome} from "../../../../components/website-page";
import {requireActor} from "../../../../lib/session";

export const metadata={title:"Private website preview",robots:{index:false,follow:false}};
export default async function Page({params}:{params:Promise<{clinicId:string}>}){
  const {clinicId}=await params;
  if(!/^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(clinicId))notFound();
  const actor=await requireActor();
  const data=await previewWebsite(actor,clinicId).catch(error=>{
    if(error instanceof ClinicError&&[403,404].includes(error.status))notFound();
    throw error;
  });
  return <WebsiteFrame data={data} preview><WebsiteHome data={data} preview/></WebsiteFrame>;
}
