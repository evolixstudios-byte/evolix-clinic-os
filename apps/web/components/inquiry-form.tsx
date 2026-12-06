"use client";

import {useRef,useState,type FormEvent} from "react";
import {callClinic} from "./actions";
import {Field} from "./ui";

export function InquiryForm({branches,requestId}:{branches:{id:string;name:string}[];requestId:string}){
  const [busy,setBusy]=useState(false);
  const [sent,setSent]=useState(false);
  const [error,setError]=useState("");
  const request=useRef(requestId);
  async function send(event:FormEvent<HTMLFormElement>){
    event.preventDefault();setBusy(true);setError("");
    const form=new FormData(event.currentTarget);
    try{
      await callClinic("lead.capture",{...Object.fromEntries(form),consent:form.has("consent"),requestId:request.current});
      setSent(true);
    }catch(problem){setError(problem instanceof Error?problem.message:"Your inquiry could not be sent. Try again.");}
    finally{setBusy(false);}
  }
  if(sent)return <div className="confirmation" role="status"><h2>Inquiry received</h2><p>The clinic can call you to arrange a visit.</p></div>;
  return <form method="post" action="/contact" onSubmit={send} className="action-form"><fieldset disabled={busy}>
    <legend>Your contact details</legend><div className="form-grid">
      <Field label="First name"><input name="firstName" autoComplete="given-name" required minLength={2} maxLength={120}/></Field>
      <Field label="Last name"><input name="lastName" autoComplete="family-name" maxLength={120}/></Field>
      <Field label="Mobile number with country code"><input type="tel" name="phone" autoComplete="tel" placeholder="+91…" required/></Field>
      <Field label="Clinic location"><select name="branchId" defaultValue={branches.length===1?branches[0].id:""} required>
        <option value="">Choose a location</option>{branches.map(branch=><option key={branch.id} value={branch.id}>{branch.name}</option>)}</select></Field>
    </div>
    <input type="hidden" name="requestId" value={requestId}/>
    <Field label="Scheduling request (optional)"><textarea name="message" maxLength={600} placeholder="For example, weekday afternoon"/></Field>
    <label hidden aria-hidden="true">Website<input name="website" tabIndex={-1} autoComplete="off"/></label>
    <label className="check"><input name="consent" type="checkbox" required/>I agree to be contacted about this request. <a href="/privacy">Booking privacy</a></label>
    <button className="button primary" type="submit">{busy?"Sending…":"Send inquiry"}</button>
  </fieldset>{error&&<p role="alert" className="notice error">{error}</p>}</form>;
}
