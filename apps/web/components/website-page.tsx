/* eslint-disable @next/next/no-img-element */
import {ArrowRight,CalendarDays,ClipboardList,MapPin,Phone,Plus,Stethoscope} from "lucide-react";
import type {CSSProperties,ReactNode} from "react";
import type {previewWebsite} from "@clinicos/core";
import {websiteThemes} from "@clinicos/packs";
import {portalUrl} from "../lib/hosts";
import {Empty,Money} from "./ui";
import {PublicMenu} from "./public-menu";

type Site=Awaited<ReturnType<typeof previewWebsite>>;
export const weekdays=["Monday","Tuesday","Wednesday","Thursday","Friday","Saturday","Sunday"];
const navigation=[["department_grid","departments","Departments"],["doctor_directory","doctors","Find a Doctor"],["service_list","services","Services"]] as const;

function siteSections(data:Site,preview:boolean){
  if(preview)return data.sections;
  const populated={department_grid:data.departments.length,doctor_directory:data.clinicians.length,service_list:data.services.length};
  return data.sections.filter(section=>!Object.hasOwn(populated,section.type)||populated[section.type as keyof typeof populated]>0);
}

function onlineBookingAvailable(data:Site){
  return data.associations.some(link=>data.hours.some(hours=>hours.staffId===link.staffId)&&
    data.services.some(service=>service.id===link.serviceId&&service.online));
}

export function WebsiteFrame({data,children,preview=false}:{data:Site;children:ReactNode;preview?:boolean}){
  const {clinic,site,branches}=data;
  const sections=siteSections(data,preview);
  const canBook=preview||onlineBookingAvailable(data);
  const theme=websiteThemes[site.theme];
  const location=branches.find(branch=>branch.isMain)??branches[0];
  const home=preview?"#main":"/";
  const book=preview?"#main":"/book";
  const portal=preview?"#main":portalUrl(clinic.slug);
  const contact=preview?"#locations":"/contact";
  const doctorHref=preview?"#doctors":"/doctors";
  const shown=navigation.filter(([type])=>sections.some(section=>section.type===type));
  const navLinks=<>{shown.map(([,id,label])=><a key={id} href={id==="doctors"?doctorHref:(preview?"":"/")+"#"+id}>{label}</a>)}<a href={contact}>Contact</a></>;
  return <div className="public-site" data-theme={site.theme} style={{"--site-primary":theme.primary,"--site-accent":theme.accent,"--site-surface":theme.surface} as CSSProperties}>
    <header className="public-header">
    <div className="utility"><div className="site-width">
      <div className="utility-contact">{location?.phone&&<a href={preview?"#main":"tel:"+location.phone}><Phone size={14} aria-hidden/>{location.phone}</a>}{location?.address&&<span><MapPin size={15} aria-hidden/>{location.address}</span>}</div>
      <a href={portal}>Patient portal</a>
    </div></div>
    <div className="site-width public-header-main">
      <a className="site-brand" href={home}><span className="site-emblem"><Plus size={23}/></span>{clinic.name}</a>
      <nav aria-label="Patient website">{navLinks}</nav>
      <div className="row public-header-actions">{canBook?<a className="button primary book-action" href={book}><CalendarDays size={17} aria-hidden/> Book appointment</a>:
        <a className="button quiet" href={contact}><Phone size={17} aria-hidden/> Request a callback</a>}</div>
      <PublicMenu>{navLinks}<a href={portal}>Patient portal</a></PublicMenu>
    </div></header>
    {children}
    <footer className="public-footer"><div className="site-width footer-grid">
      <div><h2>{clinic.name}</h2><p>{location?.address}</p>{location?.phone&&<a href={preview?"#main":"tel:"+location.phone}>{location.phone}</a>}</div>
      <div><h3>Patients</h3>{canBook&&<a href={book}>Book an appointment</a>}
        {shown.some(([,id])=>id==="doctors")&&<a href={doctorHref}>Find a doctor</a>}<a href={portal}>Patient portal</a></div>
      <div><h3>Information</h3>{sections.some(section=>section.type==="timings_card")&&<a href={(preview?"":"/")+"#locations"}>Locations and hours</a>}
        <a href={contact}>Request a callback</a><a href={preview?"#main":"/privacy"}>Booking privacy</a></div>
    </div></footer>
    <div className="mobile-book no-print">{location?.phone&&<a className="button quiet" href={preview?"#main":"tel:"+location.phone}><Phone size={16}/> Call clinic</a>}
      {canBook?<a className="button primary book-action" href={book}><CalendarDays size={17} aria-hidden/> Book appointment</a>:
        <a className="button quiet" href={contact}><Phone size={16} aria-hidden/> Request a callback</a>}</div>
  </div>;
}

export function WebsiteHome({data,preview=false}:{data:Site;preview?:boolean}){
  const {clinic,site,branches,departments,services,clinicians,hours}=data;
  const sections=siteSections(data,preview);
  const canBook=preview||onlineBookingAvailable(data);
  const book=preview?"#main":"/book";
  const doctors=sections.some(section=>section.type==="doctor_directory");
  const classic=site.theme==="hospital-classic";
  return <main id="main">
    {!sections.some(section=>section.type==="hero")&&<div className="site-width site-section"><h1>{site.headline}</h1></div>}
    {sections.map(section=>{
      const heading=(fallback:string)=><><h2>{section.heading||fallback}</h2>{section.text&&<p className="site-section-copy">{section.text}</p>}</>;
      switch(section.type){
        case "hero":{
          const hero=section.variant!=="plain"&&site.hero;
          return <div key={section.type}><section className={"site-hero "+(hero?"has-image":"")} data-image-left={section.variant==="image-left"}>
            <div className="site-width hero-grid"><div><h1>{site.headline}</h1>{site.intro&&<p>{site.intro}</p>}
              <div className="row">{canBook?<a className="button primary book-action" href={book}>Book an appointment <ArrowRight size={18} aria-hidden/></a>:
                <a className="button quiet" href="/contact">Request a callback <ArrowRight size={18} aria-hidden/></a>}
                {doctors&&<a className="button quiet" href={preview?"#doctors":"/doctors"}>Find a doctor</a>}</div></div>
              {hero&&<img className="hero-photo" referrerPolicy="no-referrer" src={hero} alt={site.heroAlt} fetchPriority="high" width={720} height={480}/>}</div>
          </section>{classic&&<nav aria-label="Quick actions" className="site-width site-quick-actions">
            {canBook&&<a href={book}><CalendarDays aria-hidden/>Book appointment</a>}
            {doctors&&<a href={preview?"#doctors":"/doctors"}><Stethoscope aria-hidden/>Find a doctor</a>}
            <a href={preview?"#locations":"/contact"}><Phone aria-hidden/>Request a callback</a>
            <a href={preview?"#main":portalUrl(clinic.slug)}><ClipboardList aria-hidden/>Patient portal</a>
          </nav>}</div>;
        }
        case "department_grid":return <section className="site-width site-section" id="departments" key={section.type}><p className="overline">Specialties</p>{heading("Departments")}
          {departments.length?<div className="public-grid">{departments.map(department=><article className="specialty" key={department.id}><Stethoscope size={23}/>
            <h3>{department.name}</h3><p>{department.description}</p><a href={preview?book:"/departments/"+department.slug}>Learn more <ArrowRight size={16} aria-hidden/></a></article>)}</div>:<Empty>Contact the clinic for department information.</Empty>}</section>;
        case "doctor_directory":return <section className="site-band" id="doctors" key={section.type}><div className="site-width site-section"><p className="overline">Medical team</p>{heading("Find a doctor")}
          {clinicians.length?<div className="public-grid site-doctor-grid">{clinicians.map(doctor=><PublicDoctorCard key={doctor.id} doctor={doctor} department={departments.find(department=>department.id===doctor.departmentId)?.name} preview={preview}/>)}</div>:<Empty>Contact the clinic to find a doctor.</Empty>}</div></section>;
        case "service_list":return <section className="site-width site-section" id="services" key={section.type}><p className="overline">Care options</p>{heading("Services")}
          {services.length?<div className="public-grid">{services.map(service=><article className="specialty" key={service.id}>
            <h3>{service.name}</h3><p>{service.description}</p><p className="muted">{service.minutes} minutes · <Money value={service.price} currency={clinic.currency}/></p>
          </article>)}</div>:<Empty>Contact the clinic for available services.</Empty>}</section>;
        case "timings_card":return <section className="site-band" id="locations" key={section.type}><div className="site-width site-section"><p className="overline">Visit us</p>{heading("Locations and consultation hours")}
          <div className="public-grid">{branches.map(branch=><article className="specialty" key={branch.id}><MapPin size={22}/><h3>{branch.name}</h3>
            {branch.address&&<p>{branch.address}</p>}{branch.phone&&<a href={preview?"#main":"tel:"+branch.phone}>{branch.phone}</a>}
            {hours.filter(item=>item.branchId===branch.id).map(item=><div className="opening" key={item.staffId+item.weekday+item.start}>
              <span>{weekdays[item.weekday-1]} · {clinicians.find(doctor=>doctor.id===item.staffId)?.name}</span><span>{item.start.slice(0,5)}–{item.end.slice(0,5)}</span></div>)}
          </article>)}</div><p><a className="button quiet" href={preview?"#main":"/contact"}>Request a callback <ArrowRight size={16}/></a></p></div></section>;
        case "appointment_cta":return <section className="cta-band" key={section.type}><div className="site-width"><div>{heading("Book your next visit")}</div>
          {canBook?<a className="button primary book-action" href={book}>Book appointment <ArrowRight size={17} aria-hidden/></a>:
            <a className="button quiet" href="/contact">Request a callback <ArrowRight size={17} aria-hidden/></a>}</div></section>;
        case "announcement":return <section className="site-notice" key={section.type}><div className="site-width">{heading("Clinic notice")}</div></section>;
        case "rich_text":return <section className="site-width site-section" key={section.type}>{heading("About the clinic")}</section>;
        case "image_text_split":return <section className="site-width site-section site-image-split" key={section.type} data-image-left={section.variant==="image-left"}>
          <div>{heading("Clinic information")}</div>{section.image?.url&&<img src={section.image.url} alt={section.image.alt} referrerPolicy="no-referrer" width={540} height={340} loading="lazy"/>}</section>;
        case "faq_accordion":return <section className="site-band" key={section.type}><div className="site-width site-section">{heading("Frequently asked questions")}
          <div className="site-faq">{section.questions.filter(item=>item.question).map((item,index)=><details key={index}><summary>{item.question}</summary><p>{item.answer}</p></details>)}</div></div></section>;
        case "gallery_grid":return <section className="site-width site-section" key={section.type}>{heading("Clinic gallery")}<div className="public-grid site-gallery">
          {section.images.filter(item=>item.url).map((item,index)=><img key={index} src={item.url} alt={item.alt} referrerPolicy="no-referrer" width={360} height={240} loading="lazy"/>)}</div></section>;
      }
    })}
  </main>;
}

export function PublicDoctorCard({doctor,department,preview=false}:{doctor:Site["clinicians"][number];department?:string;preview?:boolean}){
  return <article className="doctor-card">
    {doctor.photo&&<img src={doctor.photo} referrerPolicy="no-referrer" alt={doctor.name} width={320} height={230} loading="lazy"/>}
    <div className="doctor-card-content">{department&&<p className="overline">{department}</p>}<h3>{doctor.name}</h3>
      {doctor.qualification.length>0&&<p>{doctor.qualification.join(", ")}</p>}
      <div className="row"><a href={preview?"#doctors":"/doctors/"+doctor.slug}>View profile <ArrowRight size={15} aria-hidden/></a><a className="button primary book-action" href={preview?"#main":"/book?doctor="+doctor.id}>Book with this doctor</a></div>
    </div>
  </article>;
}
