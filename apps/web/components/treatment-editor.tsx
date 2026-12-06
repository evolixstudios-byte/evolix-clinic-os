"use client";

import {useRef,useState,type FormEvent} from "react";
import {useRouter} from "next/navigation";
import type {TreatmentConfig} from "@clinicos/packs";
import {callClinic} from "./actions";
import {Field} from "./ui";

const errorMessage=(error:unknown)=>error instanceof Error?error.message:"Try again.";

export function TreatmentEditor({clinicId,appointmentId,config,services,currency}:{
  clinicId:string;appointmentId:string;config:TreatmentConfig;services:readonly {id:string;slug:string;name:string}[];currency:string;
}){
  const [rows,setRows]=useState([{id:0,serviceId:"",package:false}]);
  const nextRow=useRef(1);
  const [message,setMessage]=useState<{error:boolean;text:string}|null>(null);
  const [busy,setBusy]=useState(false);
  const router=useRouter();

  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    const form=event.currentTarget;
    const data=new FormData(form);
    const items=rows.map(({id,package:bundle})=>({
      serviceId:String(data.get("service-"+id)),target:String(data.get("target-"+id)),
      details:data.getAll("detail-"+id).map(String),quantity:Number(data.get("quantity-"+id)??1),package:bundle,
      packagePrice:bundle?Math.round(Number(data.get("package-price-"+id))*100):undefined,
    }));
    setBusy(true);
    setMessage(null);
    try{
      await callClinic("treatment.propose",{appointmentId,title:String(data.get("title")),items},clinicId);
      form.reset();
      setRows([{id:nextRow.current++,serviceId:"",package:false}]);
      setMessage({error:false,text:"Plan proposed."});
      router.refresh();
    }catch(error){setMessage({error:true,text:errorMessage(error)});}
    finally{setBusy(false);}
  }

  return <form className="action-form" onSubmit={submit}>
    <Field label="Plan title"><input name="title" maxLength={120} required/></Field>
    {rows.map((row,index)=>{
      const offered=services.some(service=>service.id===row.serviceId&&service.slug===config.offer.serviceSlug);
      return <fieldset className="plan-item" key={row.id}>
        <legend>Item {index+1}</legend>
        <div className="form-grid">
          <Field label="Treatment service"><select name={"service-"+row.id} value={row.serviceId} required onChange={event=>{
            const serviceId=event.currentTarget.value;
            setRows(previous=>previous.map(item=>item.id===row.id?{...item,serviceId,package:false}:item));
          }}><option value="">Choose a service</option>{services.map(service=><option key={service.id} value={service.id}>{service.name}</option>)}</select></Field>
          <Field label={config.targetLabel}><select name={"target-"+row.id} required>
            <option value="">Choose a target</option>{config.targets.map(target=><option key={target.value} value={target.value}>{target.label}</option>)}
          </select></Field>
          <Field label={config.session+"s planned"}><input name={"quantity-"+row.id} type="number" min={1} max={60}
            key={String(row.package)} defaultValue={row.package?config.offer.sessions:1} disabled={row.package} required/></Field>
          {config.detailLimit===1&&<Field label={config.detailLabel}><select name={"detail-"+row.id} required>
            <option value="" disabled>Choose an option</option>{config.details.map(detail=><option key={detail.value} value={detail.value}>{detail.label}</option>)}
          </select></Field>}
        </div>
        {config.detailLimit>1&&<fieldset className="plan-options"><legend>{config.detailLabel} (optional)</legend>
          <div className="row">{config.details.map(detail=><label className="check" key={detail.value}><input type="checkbox" name={"detail-"+row.id} value={detail.value}/>{detail.label}</label>)}</div>
        </fieldset>}
        {offered&&<label className="check"><input type="checkbox" checked={row.package} onChange={event=>{
          const enabled=event.currentTarget.checked;
          setRows(previous=>previous.map(item=>item.id===row.id?{...item,package:enabled}:item));
        }}/>{config.offer.name} ({config.offer.sessions} sessions)</label>}
        {row.package&&<Field label={`Agreed package price (${currency})`}><input type="number" name={"package-price-"+row.id} min="0.01" max="1000000" step="0.01" required/></Field>}
        {rows.length>1&&<button className="button quiet small" type="button" onClick={()=>setRows(previous=>previous.filter(item=>item.id!==row.id))}>Remove item {index+1}</button>}
      </fieldset>;
    })}
    <div className="row">
      <button type="button" className="button quiet" disabled={busy||rows.length>=10} onClick={()=>{
        const id=nextRow.current++;
        setRows(previous=>[...previous,{id,serviceId:"",package:false}]);
      }}>Add treatment item</button>
      <button type="submit" className="button primary" disabled={busy}>{busy?"Saving…":"Propose plan"}</button>
      {message&&<p className={message.error?"notice error":"notice success"} role={message.error?"alert":"status"}>{message.text}</p>}
    </div>
  </form>;
}

export function TreatmentBooking({clinicId,itemId,session,timezone}:{
  clinicId:string;itemId:string;session:string;timezone:string;
}){
  const dateInput=useRef<HTMLInputElement>(null);
  const [date,setDate]=useState("");
  const [slots,setSlots]=useState<{startsAt:string}[]|null>(null);
  const [chosen,setChosen]=useState("");
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState<{error:boolean;text:string}|null>(null);
  const router=useRouter();
  const time=new Intl.DateTimeFormat("en-IN",{hour:"numeric",minute:"2-digit",timeZone:timezone});
  async function search(){
    if(!dateInput.current?.reportValidity())return;
    setBusy(true);
    setSlots(null);
    setChosen("");
    setMessage(null);
    try{setSlots(await callClinic("treatment.slots",{itemId,date},clinicId));}
    catch(error){setMessage({error:true,text:errorMessage(error)});}
    finally{setBusy(false);}
  }
  async function book(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    setBusy(true);
    setMessage(null);
    try{
      await callClinic("treatment.book",{itemId,date,startsAt:chosen},clinicId);
      setMessage({error:false,text:session+" booked."});
      setSlots(null);
      setChosen("");
      router.refresh();
    }catch(error){setMessage({error:true,text:errorMessage(error)});}
    finally{setBusy(false);}
  }
  const today=new Intl.DateTimeFormat("en-CA",{timeZone:timezone,year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
  return <form className="action-form" onSubmit={book}>
    <div className="row treatment-date"><Field label={session+" date"}><input ref={dateInput} type="date" min={today} required value={date}
      onChange={event=>{setDate(event.currentTarget.value);setSlots(null);setChosen("");setMessage(null);}}/></Field>
      <button type="button" className="button quiet" disabled={busy} onClick={search}>Find available times</button></div>
    {slots&&slots.length>0&&<div className="row treatment-date">
      <Field label="Available time"><select value={chosen} onChange={event=>setChosen(event.currentTarget.value)} required>
        <option value="">Choose a time</option>{slots.map(slot=><option value={slot.startsAt} key={slot.startsAt}>{time.format(new Date(slot.startsAt))}</option>)}
      </select></Field>
      <button className="button primary" type="submit" disabled={!chosen||busy}>Book {session.toLowerCase()}</button>
    </div>}
    {slots?.length===0&&<p className="empty">No times available for this date.</p>}
    {message&&<p className={message.error?"notice error":"notice success"} role={message.error?"alert":"status"}>{message.text}</p>}
  </form>;
}

