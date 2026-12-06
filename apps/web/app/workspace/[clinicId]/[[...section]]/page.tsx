import Link from "next/link";
import { notFound } from "next/navigation";
import { Activity,CalendarDays,ClipboardList,Globe,Users,Wallet } from "lucide-react";
import { ClinicError,domainSettings,formSettings,recallSettings,websiteSettings,workspace,permissionSets } from "@clinicos/core";
import { requireActor } from "../../../../lib/session";
import { dashboardOrigin,publicOrigin } from "../../../../lib/hosts";
import { localDate } from "../../../../lib/site";
import { ActionForm,Dialog } from "../../../../components/actions";
import { Booking } from "../../../../components/booking";
import { ClinicSettings,StaffSettings } from "../../../../components/settings";
import {FormTemplateEditor,RecallRuleEditor} from "../../../../components/clinical-settings";
import {WebsiteEditor} from "../../../../components/website-editor";
import {WebsiteDomains} from "../../../../components/website-domains";
import {ClinicReports} from "../../../../components/clinic-reports";
import {LeadsInbox} from "../../../../components/leads-inbox";
import {InventoryWorkspace} from "../../../../components/inventory-workspace";
import {WhatsAppTemplates} from "../../../../components/whatsapp-templates";
import {InvoicePayment} from "../../../../components/invoice-payment";
import {clinicReports,inventoryWorkspace,listLeads,whatsappWorkspace} from "@clinicos/core";
import { Empty,Field,Money,Shell,dateTime,statusLabel } from "../../../../components/ui";

type Work=Awaited<ReturnType<typeof workspace>>;
type Permission=(typeof permissionSets.clinic_owner)[number];
const tabs:{path:string;name:string;permission?:Permission;description:string}[]=[
 {path:"",name:"Overview",description:"Today’s activity and upcoming appointments."},
 {path:"appointments",name:"Appointments",permission:"appointment.read",description:"Manage the schedule and hand checked-in patients to their care team."},
 {path:"patients",name:"Patients",permission:"patient.read",description:"Find and register patients at this clinic."},
 {path:"billing",name:"Billing",permission:"billing.read",description:"Review invoices, record payments and print receipts."},
 {path:"staff",name:"Staff & hours",permission:"staff.write",description:"Manage staff accounts, doctor profiles and consultation hours."},
 {path:"settings",name:"Settings",permission:"settings.read",description:"Manage clinic details, consultation forms and reminders."},
 {path:"website",name:"Website",permission:"website.write",description:"Update and publish the public clinic website."},
 {path:"leads",name:"Leads inbox",permission:"lead.write",description:"Follow up on website inquiries and book a visit."},
 {path:"inventory",name:"Inventory",permission:"inventory.read",description:"Track quantities, expiry dates and stock movements by location."},
 {path:"reports",name:"Reports",permission:"reports.read",description:"Review activity and revenue by period and location."},
 {path:"whatsapp",name:"WhatsApp",permission:"messages.write",description:"Manage approval and delivery of appointment templates."},
 {path:"audit",name:"Audit log",permission:"audit.read",description:"Review recorded activity in this clinic."},
];
const statuses={booked:[["arrived","Check in"],["no_show","No-show"],["cancelled","Cancel"]],arrived:[],completed:[],cancelled:[],no_show:[]} as const;
function AppointmentTable({work,actions=false}:{work:Work;actions?:boolean}){
 if(work.appointments.length===0) return <Empty>No appointments in this date range.</Empty>;
 const clinic=work.clinic;
 const canWrite=actions&&work.permissions.includes("appointment.write");
 const canConsult=actions&&(work.permissions.includes("clinical.read")||work.permissions.includes("vitals.read"));
 const consultationLabel=work.permissions.includes("clinical.read")?"Open consultation":"Record vitals";
 const options=work.settings;
 const visitDay=new Intl.DateTimeFormat("en-CA",{timeZone:clinic.timezone,year:"numeric",month:"2-digit",day:"2-digit"});
 const now=new Date();
 return <div className="table-scroll"><table><thead><tr><th>Time</th><th>Patient</th><th>Service</th><th>Doctor</th><th>Status</th>{(canWrite||canConsult)&&<th>Actions</th>}</tr></thead>
  <tbody>{work.appointments.map((item)=><tr key={item.id}>
    <td className="nowrap">{dateTime(item.startsAt,clinic.timezone)}</td><th scope="row">{work.permissions.includes("patient.read")?<Link href={"/"+clinic.id+"/patients/"+item.patientId}>{item.name}</Link>:item.name}<span className="subtext">{item.source==="lead"?"Website inquiry":item.source==="portal"?"Patient portal":item.source==="website"?"Online booking":"Reception"}</span></th><td>{item.service}</td><td>{item.doctor}<span className="subtext">{item.branch}</span></td>
    <td><span className="tag" data-status={item.status}>{item.status==="arrived"&&item.hasEncounter?"In consultation":statusLabel(item.status)}</span></td>
    {(canWrite||canConsult)&&<td><div className="inline-list">
    {canConsult&&(item.status==="arrived"||(item.status==="completed"&&item.hasEncounter))&&<Link prefetch={false} className="button quiet small" href={"/"+clinic.id+"/consultations/"+item.id}>{item.status==="completed"?"View consultation":consultationLabel}</Link>}
    {canWrite&&statuses[item.status].filter(([status])=>status==="arrived"?visitDay.format(item.startsAt)<=visitDay.format(now):status==="no_show"?item.startsAt<=now:true).map(([status,label])=><ActionForm action="status" clinicId={clinic.id} inline submit={label} key={status}><input type="hidden" name="id" value={item.id}/><input type="hidden" name="status" value={status}/></ActionForm>)}
    {canWrite&&item.status==="booked"&&options&&<details className="row-reschedule"><summary>Reschedule</summary><Booking {...options} clinicId={clinic.id} timezone={clinic.timezone} today={localDate(clinic.timezone)} initial={{id:item.id}}/></details>}
    </div></td>}
  </tr>)}</tbody>
 </table></div>;
}
function Overview({work}:{work:Work}){
 const {metrics,balance,clinic}=work;
 const labelDay=new Intl.DateTimeFormat("en-CA",{timeZone:clinic.timezone,month:"2-digit",day:"2-digit",year:"numeric"});
 const mark=new Intl.DateTimeFormat("en-IN",{timeZone:clinic.timezone,weekday:"short"});
 const series=Array.from({length:7},(_,index)=>{
   const date=new Date(work.window.start.getTime()+index*86400000+3600000);
   return {label:mark.format(date),key:labelDay.format(date),count:work.appointments.filter((item)=>labelDay.format(item.startsAt)===labelDay.format(date)&&item.status!=="cancelled").length};
 });
 const max=Math.max(1,...series.map((item)=>item.count));
 const today=work.appointments.filter(item=>labelDay.format(item.startsAt)===labelDay.format(work.window.today)&&!["cancelled","no_show"].includes(item.status));
 const queue=today.filter(item=>item.status==="arrived");
 const websiteBookings=work.appointments.filter(item=>["website","portal","lead"].includes(item.source)&&item.status==="booked");
 const schedule="/"+clinic.id+"/appointments?date="+labelDay.format(work.window.today)+"&view=day";
 return <div className="panel-stack">
   <div className="metrics">
   {metrics&&<><div className="metric"><CalendarDays size={18}/><span>Appointments today</span><strong>{metrics.booked}</strong></div><div className="metric"><Users size={18}/><span>Patients checked in</span><strong>{metrics.arrived}</strong></div></>}
   {balance&&<><div className="metric"><Wallet size={18}/><span>Collected today</span><strong><Money value={balance.paid} currency={clinic.currency}/></strong></div><div className="metric"><ClipboardList size={18}/><span>Outstanding balance</span><strong><Money value={balance.outstanding} currency={clinic.currency}/></strong></div></>}
   </div>
   {metrics&&<div className="staff-overview-grid">
     <section className="panel"><div className="panel-heading"><h2>Today&apos;s schedule</h2><Link href={schedule}>Open schedule</Link></div><AppointmentTable work={{...work,appointments:today}}/></section>
     <section className="panel" aria-label="Live queue"><div className="panel-heading"><h2>Live queue</h2><span className="tag" data-status="arrived">{queue.length} checked in</span></div>
       {queue.length?<ul className="staff-timeline">{queue.map(item=><li key={item.id}><strong>{item.name}</strong><p>{item.service} · {item.doctor}</p><span className="tag" data-status="arrived">{item.hasEncounter?"In consultation":"Arrived"}</span></li>)}</ul>:<Empty>No patients have checked in today.</Empty>}</section>
     <section className="panel"><div className="panel-heading"><h2>Website bookings this week</h2><Globe size={18} aria-hidden/></div><AppointmentTable work={{...work,appointments:websiteBookings}}/></section>
     <section className="panel"><div className="panel-heading"><div><h2>Appointments this week</h2><p>Scheduled visits by day</p></div><Activity size={20} aria-hidden/></div>
       <ul className="chart" aria-label="Appointments this week">{series.map(item=><li key={item.key}><span className="bar-track"><span style={{height:(item.count/max*100)+"%"}}><span>{item.count}</span></span></span>{item.label}</li>)}</ul></section>
   </div>}
   {!metrics&&!balance&&<Empty>Use the workspace navigation to open the tools available to your role.</Empty>}
 </div>;
}
function DaySchedule({work}:{work:Work}){
 const groups=new Map<string,Work["appointments"]>();
 for(const visit of work.appointments){
   const entries=groups.get(visit.doctorId);
   if(entries)entries.push(visit);
   else groups.set(visit.doctorId,[visit]);
 }
 if(!groups.size)return null;
 const clock=new Intl.DateTimeFormat("en-IN",{timeZone:work.clinic.timezone,timeStyle:"short"});
 return <div className="schedule-board" aria-label="Appointments by doctor">
   {Array.from(groups.values(),group=><section key={group[0].doctorId} className="schedule-column" aria-label={group[0].doctor}>
     <h3>{group[0].doctor}</h3><ul>{group.map(visit=><li key={visit.id} data-status={visit.status}><time dateTime={visit.startsAt.toISOString()}>{clock.format(visit.startsAt)} – {clock.format(visit.endsAt)}</time><strong>{visit.name}</strong><p>{visit.service} · {visit.branch}</p><span className="tag" data-status={visit.status}>{statusLabel(visit.status)}</span></li>)}</ul>
   </section>)}
 </div>;
}
const invoiceFilters=[{id:"",label:"All invoices"},{id:"paid",label:"Paid"},{id:"partial",label:"Partially paid"},{id:"pending",label:"Pending"}];
function Billing({work,filter}:{work:Work;filter?:string}){
 const {clinic,invoices}=work;
 const selected=invoiceFilters.find(item=>item.id===filter)?.id??"";
 const visible=invoices.filter(bill=>!selected||selected===(bill.total===bill.paid?"paid":bill.paid>0?"partial":"pending"));
 return <div className="panel-stack">{work.balance&&<div className="metrics billing-metrics">
   <div className="metric"><Wallet aria-hidden/><span>Collected today</span><strong><Money value={work.balance.paid} currency={clinic.currency}/></strong></div>
   <div className="metric"><ClipboardList aria-hidden/><span>Outstanding balance</span><strong><Money value={work.balance.outstanding} currency={clinic.currency}/></strong></div>
 </div>}
 <section className="panel"><div className="panel-heading"><h2>Invoices</h2><nav className="staff-tabs" aria-label="Invoice status">{invoiceFilters.map(item=><Link key={item.id} href={"/"+clinic.id+"/billing"+(item.id?"?status="+item.id:"")} aria-current={item.id===selected?"page":undefined}>{item.label}</Link>)}</nav></div>{visible.length?<div className="table-scroll"><table><thead><tr><th>Invoice</th><th>Patient</th><th>Service</th><th>Total</th><th>Paid</th><th>Balance</th><th>Actions</th></tr></thead><tbody>{visible.map((bill)=><tr key={bill.id}>
   <th scope="row"><Link href={"/"+clinic.id+"/receipt/"+bill.id}>#{bill.number}</Link><span className="subtext">{dateTime(bill.date,clinic.timezone)}</span></th><td>{bill.patient}</td><td>{bill.service}</td>
   <td><Money value={bill.total} currency={bill.currency}/></td><td><Money value={bill.paid} currency={bill.currency}/></td><td>{bill.total===bill.paid?<span className="tag" data-status="active">{bill.packageCovered?"Covered by package":"Paid"}</span>:<Money value={bill.total-bill.paid} currency={bill.currency}/>}</td>
   <td className="inline-list">{bill.onlinePending&&<span className="tag" data-status="ordered">Online checkout open</span>}
   {bill.total>bill.paid&&!bill.onlinePending&&work.permissions.includes("billing.write")&&<Dialog trigger="Record payment" title={"Record payment · Invoice #"+bill.number}>
    <InvoicePayment clinicId={clinic.id} invoiceId={bill.id} currency={bill.currency} due={bill.total-bill.paid}/>
   </Dialog>}<Link className="button quiet small" href={"/"+clinic.id+"/receipt/"+bill.id}>View invoice</Link></td>
 </tr>)}</tbody></table></div>:<Empty>{selected?"No recent invoices match this status.":"No invoices yet. An invoice is issued when the doctor signs a consultation."}</Empty>}</section></div>;
}
export default async function Page({params,searchParams}:{params:Promise<{clinicId:string;section?:string[]}>;searchParams:Promise<{date?:string;view?:string;q?:string;branch?:string;from?:string;to?:string;status?:string}>}){
 const [{clinicId,section},query,actor]=await Promise.all([params,searchParams,requireActor()]);
 const path=section?.[0]??"";
 const selected=tabs.find((tab)=>tab.path===path);
 if(!selected||(section?.length??0)>1||!/^[a-f\d-]{36}$/i.test(clinicId)) notFound();
 const view=query.view==="day"?"day":"week";
 const date=/^\d{4}-\d{2}-\d{2}$/.test(query.date??"")&&!Number.isNaN(Date.parse(query.date??""))?query.date:undefined;
 let work:Work;
 try{work=await workspace(actor,clinicId,{date:path==="appointments"?date:undefined,view:path==="appointments"?view:"week",query:query.q});}
 catch(error){if(error instanceof ClinicError&&error.status===403)notFound();throw error;}
 if(selected.permission&&!work.permissions.includes(selected.permission))notFound();
 const clinicalSettings=path==="settings"?await Promise.all([formSettings(actor,clinicId),recallSettings(actor,clinicId)]):null;
 const website=path==="website"?await Promise.all([websiteSettings(actor,clinicId),domainSettings(actor,clinicId)]):null;
 const operations=await (async()=>{
   try{
     switch(path){
       case "leads":return <LeadsInbox work={work} leads={await listLeads(actor,clinicId,query.status)} filter={query.status}/>;
       case "inventory":return <InventoryWorkspace clinicId={clinicId} data={await inventoryWorkspace(actor,clinicId,query.branch)}/>;
       case "reports":return <ClinicReports clinicId={clinicId} report={await clinicReports(actor,clinicId,query)}/>;
       case "whatsapp":return <WhatsAppTemplates clinicId={clinicId} data={await whatsappWorkspace(actor,clinicId)}/>;
       default:return null;
     }
   }catch(error){if(error instanceof ClinicError&&[403,404].includes(error.status))notFound();throw error;}
 })();
 const liveHost=website?.[1].domains.find(domain=>domain.primary)?.host??work.host;
 const {clinic,settings}=work;
 const visible=tabs.filter((tab)=>!tab.permission||work.permissions.includes(tab.permission));
 const base="/"+clinicId;
 const canBook=work.permissions.includes("appointment.write")&&settings;
 return <Shell title={clinic.name} account={actor.name+" · "+statusLabel(work.role)} links={[...visible.map((tab)=>({name:tab.name,href:base+(tab.path?"/"+tab.path:""),active:tab===selected})),{name:"Switch clinic",href:"/"}]} site={work.sitePublished&&work.host?publicOrigin(work.host):undefined} patientSearch={work.permissions.includes("patient.read")?base+"/patients":undefined}>
  <div className="page-heading"><div><p className="overline">{clinic.name}</p><h1>{selected.name}</h1><p>{selected.description}</p></div>
    <div className="row">{(path===""||path==="appointments")&&canBook&&<Dialog drawer trigger="New appointment" title="Book an appointment"><Booking {...settings} clinicId={clinic.id} timezone={clinic.timezone} today={localDate(clinic.timezone)}/></Dialog>}
    {(path==="patients"||path==="")&&work.permissions.includes("patient.write")&&<Dialog trigger="Register patient" title="Register a patient">
       <ActionForm action="patient" clinicId={clinic.id} submit="Register patient" reset><Field label="First name"><input name="firstName" required/></Field><Field label="Last name"><input name="lastName"/></Field><Field label="Phone (with country code)"><input name="phone" type="tel" placeholder="+91…" required/></Field></ActionForm>
    </Dialog>}</div>
  </div>
  {path===""&&work.permissions.includes("catalogue.write")&&settings?.services.length===0&&<section className="panel"><h2>Set up your clinic</h2>
    <p>Add services and fees, then assign them to your clinicians and set working hours.</p><div className="row"><Link className="button primary" href={base+"/settings"}>Set up services</Link><Link className="button quiet" href={base+"/staff"}>Add staff and hours</Link></div></section>}
  {path===""&&<Overview work={work}/>}
  {path==="appointments"&&<section className="panel"><div className="panel-heading"><h2>Schedule</h2>
    <form className="filters" method="get" aria-label="Filter schedule"><Field label="Date"><input name="date" type="date" defaultValue={work.window.target}/></Field><Field label="View"><select name="view" defaultValue={view}><option value="day">Day</option><option value="week">Week</option></select></Field><button className="button quiet">Show</button></form>
  </div>{view==="day"&&<DaySchedule work={work}/>}<AppointmentTable work={work} actions/></section>}
  {path==="patients"&&<section className="panel"><div className="panel-heading"><h2>Patient directory</h2><form className="filters" method="get"><Field label="Search"><input name="q" defaultValue={query.q??""} placeholder="Name, phone or patient ID"/></Field><button className="button quiet">Search</button></form></div>
  {work.patients.length?<div className="table-scroll"><table><thead><tr><th>Patient ID</th><th>Patient</th><th>Phone</th><th>WhatsApp consent</th></tr></thead><tbody>{work.patients.map((item)=><tr key={item.id}><td>{item.uhid}</td><th scope="row"><Link href={base+"/patients/"+item.id}>{item.name}</Link></th><td>{item.phone}</td>
    <td><span className="subtext">{item.whatsappConsent?"Opted in":"No opt-in recorded"}</span>{work.permissions.includes("patient.write")&&
      <ActionForm action="whatsapp.consent" clinicId={clinicId} inline booleans={["granted"]} submit={item.whatsappConsent?"Revoke opt-in":"Record opt-in"}>
        <input type="hidden" name="patientId" value={item.id}/>{!item.whatsappConsent&&<input type="checkbox" name="granted" hidden defaultChecked/>}
      </ActionForm>}</td></tr>)}</tbody></table></div>:<Empty>{query.q?"No patients match your search.":"No patients registered yet."}</Empty>}</section>}
  {path==="billing"&&<Billing work={work} filter={query.status}/>}
  {operations}
  {path==="staff"&&<StaffSettings work={work}/>}
  {clinicalSettings&&<><nav aria-label="Settings sections" className="row">
    <a className="button quiet" href="#template-heading">Consultation form</a>
    {clinicalSettings[1]&&<a className="button quiet" href="#recall-settings-heading">Automatic recalls</a>}
  </nav><ClinicSettings work={work}/><FormTemplateEditor clinicId={clinicId} template={clinicalSettings[0]}/>
  {clinicalSettings[1]&&<RecallRuleEditor clinicId={clinicId} rule={clinicalSettings[1]}/>}</>}
  {website&&<><nav aria-label="Website tools" className="row"><a className="button quiet" href="#website-editor">Editor and preview</a>
    <a className="button quiet" href="#website-domains">Website addresses</a></nav>
    <WebsiteEditor clinicId={clinicId} website={website[0]} liveUrl={liveHost?publicOrigin(liveHost):undefined}/>
    <WebsiteDomains clinicId={clinicId} settings={website[1]} origin={dashboardOrigin()}/></>}
  {path==="audit"&&<section className="panel"><h2>Recent activity</h2>{work.audit.length?<div className="table-scroll"><table><thead><tr><th>Time</th><th>Action</th><th>Actor</th></tr></thead><tbody>{work.audit.map((row)=><tr key={row.id}><td>{dateTime(row.at,clinic.timezone)}</td><td>{row.action}</td><td>{row.name??"Public website"}</td></tr>)}</tbody></table></div>:<Empty>No audit activity yet.</Empty>}</section>}
 </Shell>;
}



