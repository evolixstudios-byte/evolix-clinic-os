import {randomUUID} from "node:crypto";
import {ActionForm} from "./actions";
import {Field} from "./ui";

export function InvoicePayment({clinicId,invoiceId,currency,due}:{clinicId:string;invoiceId:string;currency:string;due:number}){
  return <ActionForm action="payment" clinicId={clinicId} submit="Save payment" numbers={["amount"]}>
    <input type="hidden" name="invoiceId" value={invoiceId}/><input type="hidden" name="requestId" value={randomUUID()}/>
    <Field label={"Amount ("+currency+")"}><input type="number" name="amount" min="0.01" max={due/100} step="0.01" defaultValue={due/100} required/></Field>
    <Field label="Method"><select name="method"><option value="cash">Cash</option><option value="upi">UPI</option><option value="card">Card</option></select></Field>
    <Field label="Reference (optional)"><input name="reference"/></Field>
  </ActionForm>;
}
