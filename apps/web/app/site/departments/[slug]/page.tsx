import Link from "next/link";
import {randomUUID} from "node:crypto";
import {notFound} from "next/navigation";
import {Stethoscope} from "lucide-react";
import {InquiryForm} from "../../../../components/inquiry-form";
import {PublicDoctorCard} from "../../../../components/website-page";
import {Empty} from "../../../../components/ui";
import {loadSite} from "../../../../lib/site";

export default async function Page({params}:{params:Promise<{slug:string}>}){
  const [{sections,branches,departments,clinicians,services},{slug}]=await Promise.all([loadSite(),params]);
  const department=departments.find(item=>item.slug===slug);
  if(!department||!sections.some(section=>section.type==="department_grid"))notFound();
  const team=sections.some(section=>section.type==="doctor_directory")?clinicians.filter(item=>item.departmentId===department.id):[];
  const catalogue=services.filter(item=>item.departmentId===department.id);
  const book="/book?department="+department.slug;
  return <main id="main">
    <div className="site-page-banner"><div className="site-width"><Link href="/#departments">Departments</Link><h1>{department.name}</h1>{department.description&&<p>{department.description}</p>}</div></div>
    <div className="site-width site-section site-detail-layout">
      <div className="site-detail-content">
        <section><h2>Services and treatments</h2>{catalogue.length?<div className="public-grid">{catalogue.map(service=><article key={service.id} className="specialty"><Stethoscope size={24} aria-hidden/><h3>{service.name}</h3>{service.description&&<p>{service.description}</p>}</article>)}</div>:<Empty>Contact the clinic to ask about services in this department.</Empty>}</section>
        {team.length>0&&<section><h2>Our specialists</h2><div className="public-grid">{team.map(doctor=><PublicDoctorCard key={doctor.id} doctor={doctor} department={department.name}/>)}</div></section>}
        <div className="site-help"><h2>Arrange your visit</h2><Link className="button primary book-action" href={book}>Book appointment</Link></div>
      </div>
      <aside className="site-detail-aside booking-card" aria-label="Department inquiry"><h2>Request a callback</h2><InquiryForm branches={branches} requestId={randomUUID()}/></aside>
    </div>
  </main>;
}
