import { notFound } from "next/navigation";
import { ClinicError,invoiceReceipt } from "@clinicos/core";
import { requireActor } from "../../../../../lib/session";
import {ActionForm} from "../../../../../components/actions";
import {InvoiceDocument} from "../../../../../components/patient-documents";
import {InvoicePayment} from "../../../../../components/invoice-payment";

export const metadata={title:"Invoice"};
export default async function Page({params}:{params:Promise<{clinicId:string;invoiceId:string}>}){
 const {clinicId,invoiceId}=await params;
 if(![clinicId,invoiceId].every((id)=>/^[a-f\d-]{36}$/i.test(id)))notFound();
 const actor=await requireActor();
 let data:Awaited<ReturnType<typeof invoiceReceipt>>;
 try{data=await invoiceReceipt(actor,clinicId,invoiceId);}
 catch(error){if(error instanceof ClinicError)notFound();throw error;}
 const due=data.invoice.total-data.invoice.paid;
 return <InvoiceDocument staff data={data} back={"/"+clinicId+"/billing"} label="Back to billing" actions={data.invoice.onlinePending?
  <div className="action-form"><p className="subtext">An online checkout is open for this invoice. Close it before collecting payment at the clinic.</p>
    {data.canCloseCheckout&&<ActionForm action="billing.checkout.close" clinicId={clinicId} submit="Close online checkout" inline>
      <input type="hidden" name="invoiceId" value={invoiceId}/>
    </ActionForm>}</div>:data.canCloseCheckout&&due>0?<><h2>Collect payment</h2><InvoicePayment clinicId={clinicId} invoiceId={invoiceId} currency={data.invoice.currency} due={due}/></>:undefined}/>;
}
