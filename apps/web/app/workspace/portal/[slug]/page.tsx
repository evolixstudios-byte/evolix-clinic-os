import Link from "next/link";
import {CalendarDays,FileText,ShieldCheck,Wallet} from "lucide-react";
import {ClinicError,patientHome} from "@clinicos/core";
import {Booking} from "../../../../components/booking";
import {PortalSignIn,PortalSignOut} from "../../../../components/portal-actions";
import {Empty,Money,dateTime,statusLabel} from "../../../../components/ui";
import {loadPortal} from "../../../../lib/portal";
import {localDate} from "../../../../lib/site";

export const metadata={title:"Patient portal",robots:{index:false,follow:false}};
export default async function Page({params}:{params:Promise<{slug:string}>}){
  const {slug}=await params;
  const {clinic,published,token,base,site}=await loadPortal(slug);
  const {timezone}=published.clinic;
  const data=await patientHome(clinic,token).catch(error=>{
    if(error instanceof ClinicError&&error.status===401)return null;
    throw error;
  });
  return <div className="portal-page">
    <header className="portal-header"><div className="portal-width">
      <Link href={base} className="portal-brand">{clinic.name}</Link>
      {data?<PortalSignOut slug={slug}/>:<a className="button quiet small" href={site}>Clinic website</a>}
    </div></header>
    <main id="main" className="portal-width portal-main">
      {data?<>
        <div className="portal-intro"><h1>{data.name?"Welcome, "+data.name:"My patient portal"}</h1><p>Manage your appointments, prescriptions and bills.</p>
          <div className="row"><a className="button primary" href="#book"><CalendarDays size={17}/> Book appointment</a>
            <a className="button quiet" href="#invoices"><Wallet size={17}/> My invoices</a></div>
        </div>
        <div className="portal-columns">
          <section className="panel" aria-labelledby="visits-title">
            <h2 id="visits-title">My appointments</h2>
            {data.visits.length?<ul className="portal-list">{data.visits.map(visit=><li key={visit.id}>
              <div className="portal-list-heading"><strong>{visit.service}</strong><span className="tag" data-status={visit.status}>{statusLabel(visit.status)}</span></div>
              <p>{dateTime(visit.startsAt,timezone)} · {visit.doctor}</p>
              <p className="subtext">{visit.branch} · Ref {visit.id.slice(0,8).toUpperCase()}</p>
              {visit.prescription&&<Link className="button quiet small" href={base+"/prescription/"+visit.id} prefetch={false}>
                <FileText size={15}/> View prescription</Link>}
            </li>)}</ul>:<Empty>No appointments yet. Book a visit to get started.</Empty>}
          </section>
          <section className="panel" id="invoices" aria-labelledby="portal-invoices-title">
            <h2 id="portal-invoices-title">My invoices</h2>
            {data.invoices.length?<ul className="portal-list">{data.invoices.map(invoice=><li key={invoice.id}>
              <div className="portal-list-heading"><strong>Invoice #{invoice.number}</strong><span className="tag" data-status={invoice.remaining?"ordered":"active"}>
                {invoice.remaining?"Payment due":"Settled"}</span></div>
              <p>{invoice.service} · {dateTime(invoice.date,timezone)}</p>
              <p>Balance due <strong><Money value={invoice.remaining} currency={invoice.currency}/></strong></p>
              <Link className="button quiet small" href={base+"/invoice/"+invoice.id} prefetch={false}>View invoice</Link>
            </li>)}</ul>:<Empty>Your invoices will appear here once the clinic issues them.</Empty>}
          </section>
        </div>
        <section className="panel" id="book" aria-labelledby="portal-book-title"><h2 id="portal-book-title">Book an appointment</h2>
          <Booking branches={published.branches} departments={published.departments} services={published.services} clinicians={published.clinicians}
            associations={published.associations} today={localDate(timezone)} timezone={timezone} portal={{slug,hasPatient:data.hasPatient,privacyHref:site+"/privacy"}}/>
        </section>
      </>:<section className="panel portal-login" aria-labelledby="portal-login-title">
        <span className="portal-icon"><ShieldCheck size={24}/></span><h1 id="portal-login-title">Patient portal</h1>
        <p>Verify your mobile number to book a visit or view your prescriptions and invoices at {clinic.name}.</p>
        <PortalSignIn slug={slug}/><a className="subtext" href={site+"/privacy"}>Booking privacy</a>
      </section>}
    </main>
  </div>;
}
