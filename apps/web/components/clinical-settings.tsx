"use client";

import {useState,type FormEvent} from "react";
import type {CustomField,formSettings,recallSettings} from "@clinicos/core";
import {callClinic} from "./actions";
import {Field} from "./ui";

type Template=Awaited<ReturnType<typeof formSettings>>;
type Rule=NonNullable<Awaited<ReturnType<typeof recallSettings>>>;
type Question={key:string;label:string;kind:CustomField["kind"];required:boolean;optionsText:string;unit:string};
type Notice={error:boolean;text:string};
const fieldTypes=[
  ["text","Short answer"],["textarea","Long answer"],["number","Number with unit"],["select","Single choice"],
  ["multiselect","Multiple choices"],["checkbox","Checkbox"],["date","Date"],["scale","Scale 0–10"],
] as const;
const message=(error:unknown)=>error instanceof Error?error.message:"The changes could not be saved. Try again.";

function Feedback({notice,label}:{notice:Notice|null;label:string}){
  return notice&&<p role={notice.error?"alert":"status"} aria-label={label} className={notice.error?"notice error":"notice success"}>{notice.text}</p>;
}

export function FormTemplateEditor({clinicId,template}:{clinicId:string;template:Template}){
  const [version,setVersion]=useState(template.version);
  const [hidden,setHidden]=useState(template.schema.hidden);
  const [questions,setQuestions]=useState<Question[]>(()=>template.schema.custom.map(field=>({
    ...field,optionsText:"options" in field?field.options.join("\n"):"",unit:"unit" in field?field.unit:"",
  })));
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState<Notice|null>(null);

  function change(key:string,updates:Partial<Question>){
    setQuestions(previous=>previous.map(field=>field.key===key?{...field,...updates}:field));
  }
  async function publish(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    setBusy(true);
    setNotice(null);
    const custom=questions.map(({optionsText,unit,...field})=>{
      if(field.kind==="number")return {...field,unit};
      if(field.kind==="select"||field.kind==="multiselect")return {...field,options:optionsText.split("\n").map(option=>option.trim()).filter(Boolean)};
      return field;
    });
    try{
      const result=await callClinic<{version:number}>("form.publish",{version,schema:{hidden,custom}},clinicId);
      setVersion(result.version);
      setNotice({error:false,text:"Version "+result.version+" published for new consultations."});
    }catch(error){setNotice({error:true,text:message(error)});}
    finally{setBusy(false);}
  }

  return <section className="panel" aria-labelledby="template-heading">
    <div className="panel-heading"><div><h2 id="template-heading">Consultation form template</h2><p>{template.packName}</p></div>
      <span className="tag" data-status="active">Version {version}</span></div>
    <p className="subtext">Publishing updates new consultations. Existing visits keep their saved form version. Required questions can be left blank in drafts.</p>
    <form onSubmit={publish} className="action-form">
      <fieldset className="medication-fields" disabled={busy||!template.canWrite}>
        <legend>Included pack fields</legend>
        <div className="form-grid template-defaults">{template.defaults.map(field=><label className="check" key={field.key}>
          <input type="checkbox" checked={!hidden.includes(field.key)} onChange={event=>{
            const included=event.currentTarget.checked;
            setHidden(previous=>included?previous.filter(key=>key!==field.key):[...previous,field.key]);
          }}/>{field.label}</label>)}</div>
      </fieldset>
      <div className="action-form" aria-label="Custom questions">
        <h3>Custom questions</h3>
        {questions.length===0&&<p className="subtext">No custom questions have been added.</p>}
        {questions.map((field,index)=><fieldset className="medication-fields" key={field.key} disabled={busy||!template.canWrite}>
          <legend>Question {index+1}</legend>
          <div className="form-grid">
            <Field label="Question label"><input required maxLength={80} value={field.label} onChange={event=>change(field.key,{label:event.target.value})}/></Field>
            <Field label="Answer type"><select value={field.kind} onChange={event=>change(field.key,{kind:event.target.value as Question["kind"]})}>
              {fieldTypes.map(([kind,label])=><option value={kind} key={kind}>{label}</option>)}
            </select></Field>
            {field.kind==="number"&&<Field label="Unit (optional)"><input maxLength={20} value={field.unit} onChange={event=>change(field.key,{unit:event.target.value})}/></Field>}
            {(field.kind==="select"||field.kind==="multiselect")&&<Field label="Choices (one per line)"><textarea required maxLength={459}
              value={field.optionsText} onChange={event=>change(field.key,{optionsText:event.target.value})}/></Field>}
          </div>
          <div className="row"><label className="check"><input type="checkbox" checked={field.required}
            onChange={event=>change(field.key,{required:event.target.checked})}/>Required before signing</label>
            <button type="button" className="button quiet small" aria-label={"Remove question "+(index+1)}
              onClick={()=>setQuestions(previous=>previous.filter(question=>question.key!==field.key))}>Remove</button></div>
        </fieldset>)}
      </div>
      {template.canWrite&&<div className="row">
        <button type="button" className="button quiet" disabled={busy||questions.length>=12} onClick={()=>{
          const key="custom_"+crypto.randomUUID().replaceAll("-","").slice(0,24);
          setQuestions(previous=>[...previous,{key,label:"",kind:"text",required:false,optionsText:"",unit:""}]);
        }}>Add question</button>
        <button type="submit" className="button primary" disabled={busy}>{busy?"Publishing…":"Publish template"}</button>
      </div>}
      <Feedback notice={notice} label="Template update"/>
    </form>
  </section>;
}

export function RecallRuleEditor({clinicId,rule}:{clinicId:string;rule:Rule}){
  const [version,setVersion]=useState(rule.version);
  const [unit,setUnit]=useState(rule.unit);
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState<Notice|null>(null);
  async function save(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    const data=new FormData(event.currentTarget);
    setBusy(true);
    setNotice(null);
    try{
      const result=await callClinic<{version:number}>("recall.rule",{version,enabled:data.has("enabled"),interval:Number(data.get("interval")),unit},clinicId);
      setVersion(result.version);
      setNotice({error:false,text:"Recall rule saved."});
    }catch(error){setNotice({error:true,text:message(error)});}
    finally{setBusy(false);}
  }
  return <section className="panel" aria-labelledby="recall-settings-heading">
    <h2 id="recall-settings-heading">Automatic recall reminders</h2>
    <p className="subtext">After the final signed session, send one SMS at 9:00 AM in the clinic’s time zone when the patient has agreed. Interval changes apply to future plan completions.</p>
    <form onSubmit={save} className="action-form">
      <fieldset className="medication-fields" disabled={!rule.canWrite||busy}>
        <legend>Recall timing</legend>
        <label className="check"><input type="checkbox" name="enabled" defaultChecked={rule.enabled}/>Enable automatic recall SMS</label>
        <div className="form-grid">
          <Field label="Interval after completion"><input type="number" name="interval" min={1} max={unit==="days"?730:24} required defaultValue={rule.interval}/></Field>
          <Field label="Interval unit"><select value={unit} onChange={event=>setUnit(event.target.value as Rule["unit"])}>
            <option value="days">Days</option><option value="months">Calendar months</option></select></Field>
        </div>
      </fieldset>
      <p className="subtext">While this rule is off, no new recalls are scheduled and any recalls that come due are skipped.</p>
      {rule.canWrite&&<div><button type="submit" className="button primary" disabled={busy}>{busy?"Saving…":"Save recall rule"}</button></div>}
      <Feedback notice={notice} label="Recall rule update"/>
    </form>
  </section>;
}
