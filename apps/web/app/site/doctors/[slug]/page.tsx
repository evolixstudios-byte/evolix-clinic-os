/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import {notFound} from "next/navigation";
import {Booking} from "../../../../components/booking";
import {PublicDoctorCard,weekdays} from "../../../../components/website-page";
import {Money} from "../../../../components/ui";
import {loadSite,localDate} from "../../../../lib/site";
import {portalUrl} from "../../../../lib/hosts";

export default async function Page({params}:{params:Promise<{slug:string}>}){
  const [data,{slug}]=await Promise.all([loadSite(),params]);
  const {branches,clinicians,services,departments,associations,hours,clinic,sections}=data;
  const doctor=clinicians.find(item=>item.slug===slug);
  if(!doctor||!sections.some(section=>section.type==="doctor_directory"))notFound();
  const department=departments.find(item=>item.id===doctor.departmentId)!;
  const bookingServices=services.filter(service=>service.online&&associations.some(item=>item.staffId===doctor.id&&item.serviceId===service.id));
  const otherDoctors=clinicians.filter(item=>item.departmentId===department.id&&item.id!==doctor.id);
  const schedule=hours.filter(item=>item.staffId===doctor.id);
  return <main id="main">
    <div className="site-page-banner"><div className="site-width"><Link href="/doctors">Find a doctor</Link><h1>{doctor.name}</h1><p>{department.name}</p></div></div>
    <div className="site-width site-section site-detail-layout">
      <div className="site-detail-content">
        <section className={doctor.photo?"site-profile":""}>{doctor.photo&&<div className="site-profile-portrait">
          <img src={doctor.photo} alt={doctor.name} referrerPolicy="no-referrer" width={304} height={304}/>
        </div>}<div><p className="overline">{department.name}</p><h2>About {doctor.name}</h2>{doctor.qualification.length>0&&<p><strong>{doctor.qualification.join(", ")}</strong></p>}{doctor.bio&&<p>{doctor.bio}</p>}</div></section>
        {bookingServices.length>0&&<section><h2>Consultation services</h2><ul className="site-service-list">{bookingServices.map(service=><li key={service.id}><span>{service.name}</span><Money value={service.price} currency={clinic.currency}/></li>)}</ul></section>}
        {schedule.length>0&&<section><h2>Consultation hours</h2>{schedule.map(item=><div className="opening" key={item.branchId+item.weekday+item.start}><span>{weekdays[item.weekday-1]} · {branches.find(branch=>branch.id===item.branchId)?.name}</span><span>{item.start.slice(0,5)}–{item.end.slice(0,5)}</span></div>)}</section>}
        {otherDoctors.length>0&&<section><h2>Related specialists</h2><div className="public-grid">{otherDoctors.map(item=><PublicDoctorCard key={item.id} doctor={item} department={department.name}/>)}</div></section>}
      </div>
      <aside className="site-detail-aside booking-card" aria-label="Book with this doctor"><h2>Book appointment</h2>
        {bookingServices.length>0?<Booking branches={branches} departments={[department]} services={bookingServices} clinicians={[doctor]} associations={associations} prefill={{department:department.id,doctor:doctor.id}} today={localDate(clinic.timezone)} timezone={clinic.timezone} portalHref={portalUrl(clinic.slug)}/>:<p>Contact the clinic to ask about availability.</p>}
        <Link href="/contact">Request a callback</Link>
      </aside>
    </div>
  </main>;
}
