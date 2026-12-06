import {notFound} from "next/navigation";
import {patientPrescription} from "@clinicos/core";
import {PrescriptionDocument} from "../../../../../../components/patient-documents";
import {loadPortal,portalPageError} from "../../../../../../lib/portal";

export const metadata={title:"My prescription",robots:{index:false,follow:false}};
export default async function Page({params}:{params:Promise<{slug:string;appointmentId:string}>}){
  const {slug,appointmentId}=await params;
  if(!/^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(appointmentId))notFound();
  const {clinic,token,base}=await loadPortal(slug);
  const result=await patientPrescription(clinic,token,appointmentId).catch(error=>portalPageError(error,base));
  return <PrescriptionDocument result={result} back={base} label="Back to patient portal"/>;
}
