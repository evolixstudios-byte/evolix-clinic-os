import Link from "next/link";
import {randomUUID} from "node:crypto";
import {ExternalLink,MapPin,Phone} from "lucide-react";
import {InquiryForm} from "../../../components/inquiry-form";
import {weekdays} from "../../../components/website-page";
import {Empty} from "../../../components/ui";
import {loadSite} from "../../../lib/site";

export const metadata={title:"Contact the clinic"};
export default async function Page({searchParams}:{searchParams:Promise<{inquiry?:string}>}){
  const [{clinic,branches,hours,clinicians},{inquiry}]=await Promise.all([loadSite(),searchParams]);
  return <main id="main">
    <div className="site-page-banner"><div className="site-width"><Link href="/">Clinic home</Link><h1>Contact {clinic.name}</h1><p>Find a location or ask the clinic to help arrange your visit.</p></div></div>
    <div className="site-width site-section site-detail-layout">
      <section className="site-detail-content" aria-label="Clinic locations">
        <h2>Locations and hours</h2>
        {branches.length?branches.map(branch=>{
          const schedule=hours.filter(item=>item.branchId===branch.id);
          return <article key={branch.id} className="site-contact-card"><div className="row"><MapPin size={21} aria-hidden/><h3>{branch.name}</h3></div>
            {branch.address&&<p>{branch.address}</p>}
            <div className="row">{branch.phone&&<a className="button quiet" href={"tel:"+branch.phone}><Phone size={16} aria-hidden/>{branch.phone}</a>}
              {branch.address&&<a className="button quiet" href={"https://www.google.com/maps/search/?api=1&query="+encodeURIComponent(branch.address)} target="_blank" rel="noreferrer">Directions <ExternalLink size={15} aria-hidden/></a>}</div>
            {schedule.length>0&&<details><summary>Consultation hours</summary>{schedule.map(item=><div className="opening" key={item.staffId+item.weekday+item.start}><span>{weekdays[item.weekday-1]} · {clinicians.find(doctor=>doctor.id===item.staffId)?.name}</span><span>{item.start.slice(0,5)}–{item.end.slice(0,5)}</span></div>)}</details>}
          </article>;
        }):<Empty>No locations are listed.</Empty>}
      </section>
      <section id="callback" className="site-detail-aside booking-card" aria-label="Website inquiry"><h2>Request a callback</h2>
        {inquiry==="received"?<div className="confirmation" role="status"><h2>Inquiry received</h2><p>The clinic can call you to arrange a visit.</p></div>:<>
          {inquiry==="failed"&&<p className="notice error" role="alert">Your inquiry could not be sent. Check your details and try again.</p>}
          <InquiryForm branches={branches} requestId={randomUUID()}/>
        </>}</section>
    </div>
  </main>;
}
