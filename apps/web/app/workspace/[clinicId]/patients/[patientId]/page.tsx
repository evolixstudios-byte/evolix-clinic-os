import Link from "next/link";
import {notFound} from "next/navigation";
import {CalendarDays,Phone,UserRound,Wallet} from "lucide-react";
import {ClinicError,patientProfile} from "@clinicos/core";
import {Empty,Money,Shell,dateTime,statusLabel} from "../../../../../components/ui";
import {Booking} from "../../../../../components/booking";
import {Dialog} from "../../../../../components/actions";
import {requireActor} from "../../../../../lib/session";
import {localDate} from "../../../../../lib/site";

export const metadata={title:"Patient profile"};
export default async function Page({params}:{params:Promise<{clinicId:string;patientId:string}>}){
  const {clinicId,patientId}=await params;
  if(![clinicId,patientId].every(id=>/^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(id)))notFound();
  const actor=await requireActor();
  let profile:Awaited<ReturnType<typeof patientProfile>>;
  try{profile=await patientProfile(actor,clinicId,patientId);}
  catch(error){if(error instanceof ClinicError&&[403,404].includes(error.status))notFound();throw error;}
  const {patient,visits,balance,permissions,role,booking}=profile;
  const base="/"+clinicId;
  const recent=visits.filter(visit=>visit.status!=="booked"||visit.startsAt<=new Date()).sort((a,b)=>b.startsAt.getTime()-a.startsAt.getTime());
  const upcoming=visits.find(visit=>visit.status==="booked"&&visit.startsAt>new Date());
  const canConsult=permissions.includes("clinical.read")||permissions.includes("vitals.read");
  return <Shell title={patient.clinic} account={actor.name+" · "+statusLabel(role)} patientSearch={base+"/patients"} links={[
    {name:"Overview",href:base},...(permissions.includes("appointment.read")?[{name:"Appointments",href:base+"/appointments"}]:[]),
    {name:"Patients",href:base+"/patients",active:true},...(balance?[{name:"Billing",href:base+"/billing"}]:[]),{name:"Switch clinic",href:"/"}]}>
    <p className="profile-back"><Link href={base+"/patients"}>Patient directory</Link></p>
    <header className="panel profile-header"><div className="profile-avatar"><UserRound aria-hidden size={30}/></div><div><h1>{patient.name}</h1><p>Patient ID {patient.uhid}</p></div>
      <div className="row">
        {permissions.includes("appointment.read")&&<Link className="button quiet" href={base+"/appointments"}>View schedule</Link>}
        {booking&&<Dialog title="Book return visit" trigger="Book return visit">
          <Booking {...booking} clinicId={clinicId} timezone={patient.timezone} today={localDate(patient.timezone)}
            existingPatient={{id:patient.id,name:patient.name}}/>
        </Dialog>}
      </div>
    </header>
    <div className="patient-profile-grid">
      <section className="panel" aria-labelledby="contact-heading"><h2 id="contact-heading">Contact details</h2><dl className="visit-details"><div><dt>Mobile</dt><dd><a href={"tel:"+patient.phone}><Phone size={15} aria-hidden/> {patient.phone}</a></dd></div><div><dt>WhatsApp consent</dt><dd>{patient.whatsappConsent?"Opted in":"No opt-in recorded"}</dd></div></dl></section>
      <section className="panel" aria-labelledby="visits-heading"><h2 id="visits-heading">Recent visits</h2>{recent.length?<ul className="staff-timeline">{recent.map(visit=><li key={visit.id}><strong>{visit.service}</strong><time dateTime={visit.startsAt.toISOString()}>{dateTime(visit.startsAt,patient.timezone)}</time><p>{visit.doctor} · {visit.branch}</p><div className="row"><span className="tag" data-status={visit.status}>{statusLabel(visit.status)}</span>{canConsult&&visit.hasEncounter&&["arrived","completed"].includes(visit.status)&&<Link href={base+"/consultations/"+visit.id}>View consultation</Link>}</div></li>)}</ul>:<Empty>No recent visits in your clinic access.</Empty>}</section>
      <div className="panel-stack">{balance&&<section className="metric"><Wallet size={18} aria-hidden/><h2>Outstanding balance</h2><strong><Money value={balance.outstanding} currency={patient.currency}/></strong><Link href={base+"/billing"}>Open billing</Link></section>}
        <section className="metric"><CalendarDays size={18} aria-hidden/><h2>Upcoming appointment</h2>{upcoming?<><strong className="profile-next">{upcoming.service}</strong><p>{dateTime(upcoming.startsAt,patient.timezone)} · {upcoming.doctor}</p></>:<p>No upcoming appointment.</p>}</section></div>
    </div>
  </Shell>;
}
