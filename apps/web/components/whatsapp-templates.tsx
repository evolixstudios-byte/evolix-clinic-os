"use client";

import {useState,type FormEvent} from "react";
import {useRouter} from "next/navigation";
import type {whatsappWorkspace} from "@clinicos/core";
import {ActionForm,Dialog,callClinic} from "./actions";
import {Empty,Field,statusLabel} from "./ui";

type Workspace=Awaited<ReturnType<typeof whatsappWorkspace>>;
type Template=Workspace["templates"][number];
const events={"appointment.created":"Booking confirmation","appointment.reminder":"Appointment reminder",
  "appointment.rescheduled":"Rescheduled appointment","appointment.cancelled":"Cancelled appointment"};
const fields={clinic:"Clinic name",date:"Appointment date and time",reference:"Booking reference"};

function TemplateForm({clinicId,initial}:{clinicId:string;initial?:Template}){
  const router=useRouter();
  const [body,setBody]=useState(initial?.body??"");
  const [variables,setVariables]=useState<string[]>(initial?.variables??[]);
  const [notice,setNotice]=useState<{error:boolean;text:string}|null>(null);
  const [busy,setBusy]=useState(false);
  const preview=body.replace(/\{\{(\d+)\}\}/g,(match,number)=>{
    const label=fields[variables[Number(number)-1] as keyof typeof fields];
    return label?`[${label}]`:match;
  });
  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();setBusy(true);setNotice(null);
    const form=Object.fromEntries(new FormData(event.currentTarget));
    try{
      await callClinic("whatsapp.save",{...form,body,variables:variables.filter(Boolean),id:initial?.id,version:initial?.version},clinicId);
      setNotice({error:false,text:"Template draft saved."});router.refresh();
    }catch(error){setNotice({error:true,text:error instanceof Error?error.message:"The template could not be saved."});}
    finally{setBusy(false);}
  }
  return <form className="action-form" onSubmit={submit}><fieldset disabled={busy} className="website-fieldset">
    <legend>Template details</legend>
    <div className="form-grid"><Field label="Template name"><input name="name" defaultValue={initial?.name} placeholder="clinic_booking" required maxLength={64}/></Field>
      <Field label="Language code"><input name="language" defaultValue={initial?.language??"en"} required maxLength={6}/></Field></div>
    <Field label="Appointment event"><select name="eventKey" defaultValue={initial?.eventKey??"appointment.created"}>
      {Object.entries(events).map(([key,label])=><option value={key} key={key}>{label}</option>)}</select></Field>
    <Field label="Message body"><textarea value={body} onChange={event=>setBody(event.target.value)} required maxLength={1024} minLength={12}/></Field>
    <p className="subtext">Use numbered placeholders such as {"{{1}}"}. Match each placeholder to an appointment field below.</p>
    <div className="form-grid">{[0,1,2].map(index=><Field label={"Variable "+(index+1)} key={index}><select value={variables[index]??""} onChange={event=>{
      const value=event.target.value;setVariables(previous=>Array.from({length:Math.max(previous.length,index+1)},(_,i)=>i===index?value:previous[i]??""));
    }}><option value="">Not used</option>{Object.entries(fields).map(([key,label])=><option value={key} key={key}>{label}</option>)}</select></Field>)}</div>
    {body&&<div className="whatsapp-preview"><strong>Template preview</strong><p className="written-text">{preview}</p></div>}
    <div><button className="button primary" type="submit">{busy?"Saving…":"Save template draft"}</button></div>
  </fieldset>{notice&&<p role={notice.error?"alert":"status"} aria-label="Template draft update" className={notice.error?"notice error":"notice success"}>{notice.text}</p>}</form>;
}

export function WhatsAppTemplates({clinicId,data}:{clinicId:string;data:Workspace}){
  return <div className="panel-stack"><section className="panel" aria-label="WhatsApp templates">
    <div className="panel-heading"><div><h2>Appointment templates</h2><p>Send approved utility templates to patients who opted in.</p></div>
      <Dialog trigger="New WhatsApp template" title="New WhatsApp template"><TemplateForm clinicId={clinicId}/></Dialog></div>
    <div className="row"><span className="tag" data-status={data.configured?"active":"ordered"}>{data.configured?"Meta account connected":"Meta account required for submissions"}</span>
      <span className="tag" data-status={data.relay?"active":"ordered"}>{data.relay?"Delivery relay configured":"Delivery relay required for sending"}</span></div>
    {data.templates.length?<div className="operations-list">{data.templates.map(template=><article key={template.id} className="operations-card" aria-label={template.name}>
      <div className="panel-heading"><div><h3>{template.name}</h3><p>{events[template.eventKey]} · {template.language}</p></div><div className="row">
        <span className="tag" data-status={template.providerStatus==="APPROVED"?"active":"ordered"}>{statusLabel(template.providerStatus.toLowerCase())}</span>
        {template.enabled&&<span className="tag" data-status="active">Enabled</span>}</div></div>
      <p className="written-text">{template.body}</p>
      {template.variables.length>0&&<p className="subtext">{template.variables.map((variable,index)=>(index+1)+" · "+fields[variable]).join(" / ")}</p>}
      <div className="row">
        {!template.providerId&&<Dialog trigger="Edit draft" title={"Edit "+template.name}><TemplateForm key={template.version} clinicId={clinicId} initial={template}/></Dialog>}
        {data.configured&&(!template.providerId?[true,false]:[false]).map(submit=><ActionForm key={String(submit)} action="whatsapp.sync" clinicId={clinicId}
          inline booleans={["submit"]} submit={submit?"Submit to Meta":"Refresh approval"}>
          <input type="hidden" name="id" value={template.id}/>{submit&&<input type="checkbox" name="submit" hidden defaultChecked/>}
        </ActionForm>)}
        {(template.providerStatus==="APPROVED"||template.enabled)&&<ActionForm action="whatsapp.enable" clinicId={clinicId}
          inline booleans={["enabled"]} submit={template.enabled?"Disable template":"Enable template"}>
          <input type="hidden" name="id" value={template.id}/>{!template.enabled&&<input type="checkbox" name="enabled" hidden defaultChecked/>}
        </ActionForm>}
      </div>
    </article>)}</div>:<Empty>No WhatsApp templates yet.</Empty>}
  </section><section className="panel"><h2>Recent WhatsApp messages</h2>{data.deliveries.length?<div className="table-scroll"><table><thead><tr><th>Template</th><th>Status</th></tr></thead><tbody>
    {data.deliveries.map(row=><tr key={row.id}><td>{row.name??"Appointment update"}</td><td>{row.status==="sent"?"Submitted to relay":statusLabel(row.status)}</td></tr>)}</tbody></table></div>:<Empty>No WhatsApp messages have been submitted.</Empty>}</section></div>;
}
