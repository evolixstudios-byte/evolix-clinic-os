import {notFound} from "next/navigation";
import {onlinePaymentsEnabled,patientInvoice} from "@clinicos/core";
import {InvoiceDocument} from "../../../../../../components/patient-documents";
import {PatientPayment} from "../../../../../../components/portal-actions";
import {loadPortal,portalPageError} from "../../../../../../lib/portal";

export const metadata={title:"My invoice",robots:{index:false,follow:false}};
export default async function Page({params,searchParams}:{params:Promise<{slug:string;invoiceId:string}>;searchParams:Promise<{returned?:string}>}){
  const [{slug,invoiceId},query]=await Promise.all([params,searchParams]);
  if(!/^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(invoiceId))notFound();
  const {clinic,token,base}=await loadPortal(slug);
  const data=await patientInvoice(clinic,token,invoiceId).catch(error=>portalPageError(error,base));
  return <InvoiceDocument data={data} back={base+"#invoices"} label="Back to my invoices" paidLabel="This invoice is settled."
    actions={data.invoice.paid<data.invoice.total&&<PatientPayment slug={slug} invoiceId={invoiceId} returned={query.returned==="1"}
      pending={data.invoice.onlinePending} enabled={onlinePaymentsEnabled(slug,data.invoice.currency)}/>}/>;
}
