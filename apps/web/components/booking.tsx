"use client";

import { useState,type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { CalendarCheck } from "lucide-react";
import { callClinic } from "./actions";
import {callPortal} from "./portal-actions";

export type BookingOptions={
  clinicId?:string; timezone:string; today:string; initial?:{id:string;doctor?:string};
  portal?:{slug:string;hasPatient:boolean;privacyHref:string};portalHref?:string;
  publicLayout?:boolean; prefill?:{department?:string;doctor?:string};
  lead?:{id:string;name:string;branchId:string};
  existingPatient?:{id:string;name:string};
  branches:{id:string;name:string}[]; departments:{id:string;name:string}[];
  services:{id:string;departmentId:string;name:string;online:boolean}[];
  clinicians:{id:string;name:string}[];
  associations:{staffId:string;serviceId:string}[];
};
type Slot={startsAt:string;endsAt:string};
const personFields=[{name:"firstName",label:"First name"},{name:"lastName",label:"Last name"}] as const;

export function Booking(options:BookingOptions) {
 const {clinicId,timezone,branches,departments,services,clinicians,associations,today,initial,portal,portalHref,lead,existingPatient,publicLayout,prefill}=options;
 const router=useRouter();
 const [department,setDepartment]=useState(prefill?.department??"");
 const [branchId,setBranch]=useState(lead?.branchId??(branches.length===1?branches[0].id:""));
 const [serviceId,setService]=useState("");
 const [staffId,setStaff]=useState(initial?.doctor??"");
 const [date,setDate]=useState(today);
 const [current,setCurrent]=useState<Slot[]|null>(null);
 const [selected,setSelected]=useState("");
 const [telephone,setTelephone]=useState("");
 const [challengeId,setChallenge]=useState("");
 const [message,setMessage]=useState("");
 const [loading,setLoading]=useState(false);
 const [confirmed,setConfirmed]=useState<{id:string;startsAt:string}|null>(null);
 const availableServices=services.filter((service)=>(clinicId||service.online)&&(!department||service.departmentId===department)&&
   (!prefill?.doctor||associations.some(association=>association.staffId===prefill.doctor&&association.serviceId===service.id)));
 const providers=clinicians.filter((person)=>associations.some((entry)=>entry.staffId===person.id&&entry.serviceId===serviceId));
 const choices={branchId,serviceId,staffId,date};
 const isReschedule=Boolean(clinicId&&initial?.id);
 const clock=new Intl.DateTimeFormat("en-IN",{timeStyle:"short",timeZone:timezone});
 function clearSelection(){setSelected("");setCurrent(null);setMessage("");}
 async function load(){
   setLoading(true);setMessage("");setSelected("");setCurrent(null);
   try{setCurrent(portal?await callPortal<Slot[]>(portal.slug,"slots",choices):await callClinic<Slot[]>("slots",choices,clinicId));}
   catch(error){setMessage((error as Error).message);}
   finally{setLoading(false);}
 }
 async function sendCode(){
   if(!/^\+[1-9]\d{9,14}$/.test(telephone)){setMessage("Enter a mobile number with its country code.");return;}
   setLoading(true);setMessage("");
   try{const result=await callClinic<{challengeId:string}>("otp",{phone:telephone});setChallenge(result.challengeId);}
   catch(error){setMessage((error as Error).message);}
   finally{setLoading(false);}
 }
 async function confirm(event:FormEvent<HTMLFormElement>){
   event.preventDefault();setLoading(true);setMessage("");
   const values=new FormData(event.currentTarget);
   const input={...Object.fromEntries(values),...choices,phone:telephone,startsAt:selected,challengeId,consent:values.has("consent"),
     whatsappConsent:values.has("whatsappConsent"),id:initial?.id,leadId:lead?.id,patientId:existingPatient?.id};
   const action=lead?"lead.book":isReschedule?"reschedule":existingPatient?"book.patient":"book";
   try{
      const result=portal?await callPortal<{id:string;startsAt?:string}>(portal.slug,"book",input)
        :await callClinic<{id:string;startsAt?:string}>(action,input,clinicId);
      setConfirmed({id:result.id,startsAt:result.startsAt??selected});
      if(clinicId||portal) router.refresh();
   }catch(error){setMessage((error as Error).message);}
   finally{setLoading(false);}
 }
 if(confirmed){
   return <div className="confirmation" role="status"><CalendarCheck size={35} aria-hidden/><h3>{isReschedule?"Appointment rescheduled":"Appointment confirmed"}</h3>
     <p>{new Intl.DateTimeFormat("en-IN",{dateStyle:"full",timeStyle:"short",timeZone:timezone}).format(new Date(confirmed.startsAt))}</p>
     <p>Booking reference <strong>{confirmed.id.slice(0,8).toUpperCase()}</strong></p>
     <div className="row">{!lead&&<button className="button quiet" type="button" onClick={()=>{setConfirmed(null);setTelephone("");setChallenge("");clearSelection();}}>Find another time</button>}
       {portalHref&&<a className="button quiet" href={portalHref}>Open patient portal</a>}</div>
   </div>;
 }
 if(!branches.length||!clinicians.length||!availableServices.length&&(!department||!services.some((service)=>clinicId||service.online))) return <p className="empty">Online scheduling is unavailable for this clinic. {publicLayout&&<a href="/contact">Request a callback</a>}</p>;
 const step=selected?3:current?2:serviceId?1:0;
 return <div className={publicLayout?"public-booking":undefined}>
   {publicLayout&&<ol className="booking-progress" aria-label="Booking progress">{["Service","Doctor","Date & time","Your details"].map((label,index)=><li key={label} aria-current={index===step?"step":undefined} data-done={index<step}><span aria-hidden>{index+1}</span>{label}</li>)}</ol>}
   <form className="action-form booking-form" onSubmit={confirm}>
   {lead&&<p className="notice">Booking for <strong>{lead.name}</strong> using the details from this inquiry.</p>}
   {existingPatient&&<p className="notice">Booking for <strong>{existingPatient.name}</strong> using the existing patient record.</p>}
   <fieldset disabled={loading}><legend>Choose an appointment</legend><div className="form-grid">
     <label className="field"><span>Department</span><select value={department} onChange={(event)=>{setDepartment(event.target.value);setService("");setStaff("");clearSelection();}}><option value="">All departments</option>{departments.map((item)=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
     <label className="field"><span>Service</span><select value={serviceId} onChange={(event)=>{setService(event.target.value);setStaff(prefill?.doctor??"");clearSelection();}} required><option value="">Choose a service</option>{availableServices.map((item)=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
     <label className="field"><span>Doctor</span><select value={staffId} onChange={(event)=>{setStaff(event.target.value);clearSelection();}} required disabled={!serviceId}><option value="">Choose a doctor</option>{providers.map((item)=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
     <label className="field"><span>Location</span><select value={branchId} onChange={(event)=>{setBranch(event.target.value);clearSelection();}} required disabled={!!lead}><option value="">Choose a location</option>{branches.map((item)=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
     <label className="field"><span>Date</span><input type="date" min={today} value={date} onChange={(event)=>{setDate(event.target.value);clearSelection();}} required/></label>
   </div><button className="button quiet" type="button" disabled={!staffId||!serviceId||!branchId||!date} onClick={load}>{loading?"Checking…":"Find times"}</button></fieldset>
   {current&&<fieldset disabled={loading}><legend>Available times</legend><p className="help">Times are shown in {timezone.replaceAll("_"," ")}.</p>
      {current.length?<div className="slot-grid">{current.map((slot)=><label key={slot.startsAt} className="slot"><input type="radio" name="slot" checked={selected===slot.startsAt} onChange={()=>setSelected(slot.startsAt)}/><span>{clock.format(new Date(slot.startsAt))}</span></label>)}</div>:<p className="empty">No available times. Try another date or doctor.</p>}
   </fieldset>}
   {selected&&!isReschedule&&!lead&&!existingPatient&&<fieldset disabled={loading}><legend>{clinicId?"Patient details":"Your details"}</legend>
     {(!portal||!portal.hasPatient)&&<div className="form-grid">{personFields.map((item)=><label className="field" key={item.name}><span>{item.label}</span><input name={item.name} required={item.name==="firstName"} autoComplete={item.name==="firstName"?"given-name":"family-name"}/></label>)}
     {!portal&&<label className="field"><span>Mobile number (with country code)</span><input type="tel" placeholder="+91…" value={telephone} onChange={(event)=>{setTelephone(event.target.value);setChallenge("");}} autoComplete="tel" required/></label>}</div>}
     {!clinicId&&<>
       <label className="check"><input type="checkbox" name="consent" required/>I agree to the clinic using these details to schedule and contact me about this appointment. <a href={portal?.privacyHref??"/privacy"} target="_blank" rel="noreferrer">Booking privacy</a></label>
       {!portal&&<><button className="button quiet" type="button" onClick={sendCode}>{challengeId?"Resend text code":"Send text code"}</button>
       {challengeId&&<label className="field"><span>Six-digit verification code</span><input name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" required/></label>}</>}
     </>}
   </fieldset>}
   {selected&&!isReschedule&&<label className="check"><input type="checkbox" name="whatsappConsent" disabled={loading}/>
     {clinicId?"Patient agreed to appointment updates by WhatsApp":"Send me appointment updates on WhatsApp"}</label>}
   {selected&&(clinicId||challengeId||portal)&&<button type="submit" className={"button primary"+(!clinicId&&!portal?" book-action":"")} disabled={loading}>{loading?"Saving…":isReschedule?"Save new time":"Confirm booking"}</button>}
   {message&&<p role="alert" className="notice error">{message}</p>}
   </form>
   {publicLayout&&<aside className="booking-summary"><h2>Booking summary</h2><dl>
     <div><dt>Service</dt><dd>{availableServices.find(service=>service.id===serviceId)?.name??"Choose a service"}</dd></div>
     <div><dt>Doctor</dt><dd>{clinicians.find(doctor=>doctor.id===staffId)?.name??"Choose a doctor"}</dd></div>
     <div><dt>Location</dt><dd>{branches.find(branch=>branch.id===branchId)?.name??"Choose a location"}</dd></div>
     {selected&&<div><dt>Appointment</dt><dd>{new Intl.DateTimeFormat("en-IN",{dateStyle:"medium",timeStyle:"short",timeZone:timezone}).format(new Date(selected))}</dd></div>}
   </dl><p>No payment is required to book.</p><a href="/contact">Request a callback</a></aside>}
 </div>;
}
