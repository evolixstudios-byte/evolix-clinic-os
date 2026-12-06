"use client";

import {useRef,useState,type FormEvent} from "react";
import {useRouter} from "next/navigation";
import type {ClinicalDocument,VitalMeasurements} from "@clinicos/core";
import type {ObservationField} from "@clinicos/packs";
import {callClinic} from "./actions";
import {Check,Field} from "./ui";
import {ObservationInput} from "./specialty-observation";

type Target = {clinicId:string; appointmentId:string; version:number};
type VitalField = {key:keyof VitalMeasurements; label:string; unit:string};
type Alert = {message:string; error:boolean};

function SaveMessage({alert,label}:{alert:Alert|null;label:string}){
  if(!alert) return null;
  return <p className={alert.error?"notice error":"notice success"} role={alert.error?"alert":"status"} aria-label={label}>{alert.message}</p>;
}

export function VitalsEditor({clinicId,appointmentId,version,fields,measurements}:Target&{
  fields:readonly VitalField[]; measurements:VitalMeasurements;
}){
  const [revision,setRevision]=useState(version);
  const [busy,setBusy]=useState(false);
  const [alert,setAlert]=useState<Alert|null>(null);
  const router=useRouter();

  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    const values=Object.fromEntries(new FormData(event.currentTarget));
    setAlert(null);
    setBusy(true);
    try{
      const result=await callClinic<{version:number}>("consultation.vitals",{appointmentId,version:revision,measurements:values},clinicId);
      setRevision(result.version);
      setAlert({error:false,message:"Vitals saved."});
      router.refresh();
    }catch(error){
      setAlert({error:true,message:error instanceof Error?error.message:"Vitals could not be saved."});
    }finally{setBusy(false);}
  }

  return <form className="action-form" onSubmit={submit}>
    <div className="form-grid">
      {fields.map(({key,label,unit})=><Field key={key} label={label+" ("+unit+")"}>
        <input name={key} type="text" inputMode="decimal" maxLength={8} defaultValue={measurements[key]??""}/>
      </Field>)}
    </div>
    <div className="row"><button type="submit" className="button quiet" disabled={busy}>{busy?"Saving…":"Save vitals"}</button><SaveMessage alert={alert} label="Vitals update"/></div>
  </form>;
}

const medicationFields=[
  {key:"medicine",label:"Medicine",limit:150},
  {key:"dose",label:"Dose",limit:100},
  {key:"frequency",label:"Frequency",limit:120},
  {key:"duration",label:"Duration",limit:100},
  {key:"instructions",label:"Medication instructions",limit:400},
] as const;

export function ConsultationEditor({clinicId,appointmentId,version,templateVersion,fields,document}:Target&{
  fields:readonly ObservationField[];document:ClinicalDocument;templateVersion:number;
}){
  const [revision,setRevision]=useState(version);
  const [busy,setBusy]=useState(false);
  const [signed,setSigned]=useState(false);
  const [alert,setAlert]=useState<Alert|null>(null);
  const [medications,setMedications]=useState(document.medications.map((entry,id)=>({id,entry})));
  const nextMedication=useRef(document.medications.length);
  const router=useRouter();

  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    const submitter=(event.nativeEvent as SubmitEvent).submitter;
    const sign=submitter?.getAttribute("value")==="sign";
    const form=new FormData(event.currentTarget);
    const value=(key:string)=>String(form.get(key)??"");
    const observations=Object.fromEntries(fields.map(field=>{
      const selected=field.kind==="multiselect"?form.getAll(field.key):[];
      return [field.key,field.kind==="multiselect"?(selected.length?JSON.stringify(selected):""):value(field.key)];
    }));
    const submitted={
      chiefComplaint:value("chiefComplaint"),
      observations,
      primaryDiagnosis:value("primaryDiagnosis"), diagnosisCode:value("diagnosisCode"),
      medications:medications.map(({id})=>Object.fromEntries(medicationFields.map(({key})=>[key,value(key+"-"+id)]))),
      patientInstructions:value("patientInstructions"),followUp:value("followUp"),
      followUpSms:form.has("followUpSms"),
    };
    setBusy(true);
    setAlert(null);
    try{
      const action=sign?"consultation.complete":"consultation.save";
      const saved=await callClinic<{version?:number}>(action,{appointmentId,version:revision,templateVersion,document:submitted},clinicId);
      if(sign) setSigned(true);
      else if(saved.version!==undefined) setRevision(saved.version);
      setAlert({error:false,message:sign?"Consultation signed. Invoice sent to billing.":"Draft saved."});
      router.refresh();
    }catch(error){
      setAlert({error:true,message:error instanceof Error?error.message:"The consultation could not be saved."});
    }finally{setBusy(false);}
  }

  return <form className="panel-stack consultation-form" onSubmit={submit}>
    <section className="panel" aria-labelledby="assessment-heading">
      <h2 id="assessment-heading">Clinical notes and diagnosis</h2>
      {fields.some(field=>field.required)&&<p className="subtext">Fields marked * are required when signing.</p>}
      <div className="action-form">
        <Field label="Chief complaint"><textarea name="chiefComplaint" maxLength={1000} defaultValue={document.chiefComplaint}/></Field>
        {fields.map(field=><ObservationInput key={field.key} field={field} value={document.observations[field.key]}/>)}
        <div className="form-grid">
          <Field label="Primary diagnosis"><input name="primaryDiagnosis" maxLength={300} defaultValue={document.primaryDiagnosis}/></Field>
          <Field label="Diagnosis code (optional)"><input name="diagnosisCode" maxLength={24} defaultValue={document.diagnosisCode}/></Field>
        </div>
      </div>
    </section>
    <section className="panel" aria-labelledby="rx-heading">
      <h2 id="rx-heading">Prescription</h2>
      <div className="action-form">
        {medications.map(({id,entry},position)=><fieldset className="medication-fields" key={id}>
          <legend>Medication {position+1}</legend>
          <div className="form-grid">
            {medicationFields.map(({key,label,limit})=><Field key={key} label={label}>
              <input name={key+"-"+id} maxLength={limit} defaultValue={entry?.[key]??""}/>
            </Field>)}
          </div>
          <button type="button" className="button quiet small" aria-label={"Remove medication "+(position+1)} disabled={busy||signed} onClick={()=>setMedications(rows=>rows.filter(row=>row.id!==id))}>Remove</button>
        </fieldset>)}
        <div><button type="button" className="button quiet" disabled={busy||signed||medications.length>=12} onClick={()=>{
          const id=nextMedication.current++;
          setMedications(rows=>[...rows,{id,entry:{medicine:"",dose:"",frequency:"",duration:"",instructions:""}}]);
        }}>Add medication</button></div>
        <Field label="Patient instructions"><textarea name="patientInstructions" maxLength={2000} defaultValue={document.patientInstructions}/></Field>
        <Field label="Follow-up date (optional)"><input name="followUp" type="date" defaultValue={document.followUp}/></Field>
        <Check name="followUpSms" label="Patient agreed to a follow-up SMS" checked={document.followUpSms}/>
        <p className="subtext">With permission, signing schedules a text for 9:00 AM on the follow-up date in the clinic’s time zone. A same-day reminder goes out once it is due.</p>
      </div>
    </section>
    <section className="panel consultation-submit">
      <p>Signing locks the consultation and creates the invoice for the booked service.</p>
      <div className="row">
        <button type="submit" className="button quiet" value="draft" disabled={busy||signed}>Save draft</button>
        <button type="submit" className="button primary" value="sign" disabled={busy||signed}>Sign &amp; send to billing</button>
        <SaveMessage alert={alert} label="Consultation update"/>
      </div>
    </section>
  </form>;
}

