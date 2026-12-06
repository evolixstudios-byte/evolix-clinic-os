import Link from "next/link";
import type {ReactNode} from "react";
import type {getPrescription,invoiceReceipt} from "@clinicos/core";
import {PrintButton} from "./actions";
import {Money,dateTime,statusLabel} from "./ui";

export function PrescriptionDocument({result,back,label}:{result:Awaited<ReturnType<typeof getPrescription>>;back:string;label:string}){
  const {prescription:rx,signedAt}=result;
  return <main id="main" className="receipt prescription">
    <div className="row no-print"><Link href={back} className="button quiet" prefetch={false}>{label}</Link><PrintButton label="Print prescription"/></div>
    <header>
      <div><h1>Prescription</h1><p>{rx.clinic}{rx.branch===rx.clinic?"":" · "+rx.branch}</p>{rx.address&&<p>{rx.address}</p>}{rx.phone&&<p>{rx.phone}</p>}</div>
      <div><strong>{dateTime(signedAt,rx.timezone)}</strong><p>Reference {result.id.slice(0,8).toUpperCase()}</p></div>
    </header>
    <section aria-label="Patient details" className="prescription-patient"><strong>{rx.patient}</strong><p>Patient ID {rx.uhid}</p></section>
    <section aria-labelledby="medicines-heading"><h2 id="medicines-heading">Medication</h2>
      {rx.medications.length>0
        ?<div className="table-scroll"><table><thead><tr><th>Medicine</th><th>Dose</th><th>Frequency</th><th>Duration</th></tr></thead><tbody>
          {rx.medications.map((entry,index)=><tr key={index}><td><strong>{entry.medicine}</strong>{entry.instructions&&<span className="subtext">{entry.instructions}</span>}</td><td>{entry.dose}</td><td>{entry.frequency}</td><td>{entry.duration}</td></tr>)}
        </tbody></table></div>:<p>No medication was recorded.</p>}
    </section>
    {rx.patientInstructions&&<section><h2>Patient instructions</h2><p className="written-text">{rx.patientInstructions}</p></section>}
    {rx.followUp&&<section><h2>Follow-up</h2><p>{new Intl.DateTimeFormat("en-IN",{dateStyle:"long",timeZone:"UTC"}).format(new Date(rx.followUp+"T00:00:00Z"))}</p></section>}
    <footer><strong>Signed by {rx.doctor}</strong>{rx.qualifications.length>0&&<p>{rx.qualifications.join(", ")}</p>}</footer>
  </main>;
}

type BillDocument=Pick<Awaited<ReturnType<typeof invoiceReceipt>>,"invoice"|"items"|"payments">;
export function InvoiceDocument({data,back,label,actions,paidLabel,staff=false}:{data:BillDocument;back:string;label:string;actions?:ReactNode;paidLabel?:string;staff?:boolean}){
  const {invoice,items,payments}=data;
  const money=(value:number)=><Money value={value} currency={invoice.currency}/>;
  return <main id="main" className={staff?"receipt staff-invoice":"receipt"}>
    <div className="no-print row"><Link className="button quiet" href={back} prefetch={false}>{label}</Link><PrintButton/></div>
    <header><div><h1>{invoice.clinic}</h1>{invoice.address&&<p>{invoice.address}</p>}{invoice.phone&&<p>{invoice.phone}</p>}</div>
      <div><h2>Invoice #{invoice.number}</h2><p>{dateTime(invoice.date,invoice.timezone)}</p></div></header>
    <div className="invoice-layout"><div className="invoice-content"><p><strong>Patient</strong> {invoice.patient}</p>
    <div className="table-scroll"><table><thead><tr><th>Description</th><th>Quantity</th><th>Unit price</th></tr></thead><tbody>
      {items.map(item=><tr key={item.id}><td>{item.description}</td><td>{item.quantity}</td><td>{money(item.price)}</td></tr>)}
    </tbody></table></div>
    <dl><dt>Subtotal</dt><dd>{money(invoice.subtotal)}</dd><dt>Tax</dt><dd>{money(invoice.tax)}</dd><dt>Total</dt><dd>{money(invoice.total)}</dd>
      <dt>Paid</dt><dd>{money(invoice.paid)}</dd><dt>Balance due</dt><dd>{money(invoice.total-invoice.paid)}</dd></dl>
    {paidLabel&&invoice.paid===invoice.total&&<p role="status" className="notice success no-print">{paidLabel}</p>}
    {payments.length>0&&<section><h2>Payments</h2><div className="table-scroll"><table><thead><tr><th>Received</th><th>Method</th><th>Reference</th><th>Amount</th></tr></thead><tbody>
      {payments.map(payment=><tr key={payment.id}><td>{dateTime(payment.date,invoice.timezone)}</td><td>{statusLabel(payment.method)}</td><td>{payment.reference??"—"}</td><td>{money(payment.amount)}</td></tr>)}
    </tbody></table></div></section>}</div>
    {actions&&<section aria-label="Invoice actions" className="invoice-actions no-print">{actions}</section>}</div>
  </main>;
}
