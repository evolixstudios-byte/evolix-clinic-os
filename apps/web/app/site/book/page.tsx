import Link from "next/link";
import { Booking } from "../../../components/booking";
import { loadSite,localDate } from "../../../lib/site";
import {portalUrl} from "../../../lib/hosts";

export const metadata={title:"Book an appointment"};
export default async function Page({searchParams}:{searchParams:Promise<{doctor?:string;department?:string}>}){
  const {clinic,branches,departments,services,clinicians,associations}=await loadSite();
  const query=await searchParams;
  const selected=clinicians.find((doctor)=>doctor.id===query.doctor);
  const department=selected?.departmentId??departments.find(item=>item.slug===query.department)?.id;
  return <main id="main" className="site-width booking-page site-booking"><div><Link className="muted" href="/">Clinic home</Link><h1>Book an appointment</h1><p>Choose an appointment time and verify your mobile number to confirm.</p>{selected&&<p>Booking with <strong>{selected.name}</strong></p>}</div>
  <section className="booking-card" aria-label="Appointment booking"><Booking publicLayout branches={branches} departments={selected?departments.filter(item=>item.id===department):departments} services={services} clinicians={selected?[selected]:clinicians} associations={associations} today={localDate(clinic.timezone)} timezone={clinic.timezone} portalHref={portalUrl(clinic.slug)} prefill={{department,doctor:selected?.id}}/></section></main>;
}
