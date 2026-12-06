import {notFound} from "next/navigation";
import {ClinicError,getPrescription} from "@clinicos/core";
import {PrescriptionDocument} from "../../../../../../components/patient-documents";
import {requireActor} from "../../../../../../lib/session";

export const metadata={title:"Prescription"};

export default async function Page({params}:{params:Promise<{clinicId:string;appointmentId:string}>}){
  const {clinicId,appointmentId}=await params;
  if(![clinicId,appointmentId].every(id=>/^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(id))) notFound();
  const actor=await requireActor();
  let result:Awaited<ReturnType<typeof getPrescription>>;
  try{result=await getPrescription(actor,clinicId,appointmentId);}
  catch(error){if(error instanceof ClinicError&&(error.status===403||error.status===404))notFound();throw error;}
  return <PrescriptionDocument result={result} back={"/"+clinicId+"/consultations/"+appointmentId} label="Back to consultation"/>;
}

