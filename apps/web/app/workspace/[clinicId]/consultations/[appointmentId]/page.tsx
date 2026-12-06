import Link from "next/link";
import {notFound} from "next/navigation";
import {ClipboardList,UserRound} from "lucide-react";
import {ClinicError,getConsultation,vitalFields} from "@clinicos/core";
import {ConsultationEditor,VitalsEditor} from "../../../../../components/consultation-editor";
import {AttachmentPanel,FollowUpPanel,InvestigationPanel} from "../../../../../components/clinical-extras";
import {TreatmentPanel} from "../../../../../components/treatment-panel";
import {readChart,readSelections,type ObservationField} from "@clinicos/packs";
import {Empty,Shell,dateTime,statusLabel} from "../../../../../components/ui";
import {requireActor} from "../../../../../lib/session";

export const metadata={title:"Consultation"};

function formatObservations(fields:readonly ObservationField[],observations:Record<string,string>){
  return fields.map(field=>{
    const raw=observations[field.key];
    const value=field.kind==="chart"?Object.entries(readChart(raw)).map(([key,condition])=>"Tooth "+key+" · "+condition).join(" / ")
      :field.kind==="select"?field.options.find(option=>option.value===raw)?.label
      :field.kind==="multiselect"?readSelections(raw).join(", ")
      :field.kind==="checkbox"&&raw==="yes"?"Yes":raw;
    return {label:field.label,value};
  }).filter(entry=>entry.value);
}

export default async function Page({params}:{params:Promise<{clinicId:string;appointmentId:string}>}){
  const {clinicId,appointmentId}=await params;
  if(![clinicId,appointmentId].every(id=>/^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(id))) notFound();
  const actor=await requireActor();
  let data:Awaited<ReturnType<typeof getConsultation>>;
  try{data=await getConsultation(actor,clinicId,appointmentId);}
  catch(error){if(error instanceof ClinicError&&(error.status===403||error.status===404))notFound();throw error;}
  const {visit,vitals,document,fields,signedAt}=data;
  const base="/"+clinicId;
  const revisit=base+"/consultations/"+visit.id;
  const target={clinicId,appointmentId};
  const summary=document&&[
    {label:"Chief complaint",value:document.chiefComplaint},
    ...formatObservations(fields,document.observations),
    {label:"Primary diagnosis",value:document.primaryDiagnosis},
    {label:"Diagnosis code",value:document.diagnosisCode},
  ].filter(entry=>entry.value);

  return <Shell title={visit.clinic} account={actor.name+" · "+statusLabel(data.role)} links={[
    {name:"Overview",href:base},{name:"Appointments",href:base+"/appointments",active:true},{name:"Switch clinic",href:"/"},
  ]}>
    <div className="page-heading">
      <div><p className="overline">{visit.service}</p><h1>{visit.title}</h1><p>{visit.doctor} · {dateTime(visit.startsAt,visit.timezone)}</p></div>
      <div className="row">
        <Link className="button quiet" href={base+"/appointments"}>Back to appointments</Link>
        {signedAt&&document&&<Link className="button primary" href={revisit+"/prescription"} prefetch={false}>View prescription</Link>}
      </div>
    </div>
    <section className="panel visit-banner consultation-patient" aria-label="Patient details">
        <div className="row"><span className="profile-avatar"><UserRound aria-hidden size={25}/></span><div><h2>{visit.patient}</h2><p>Patient ID {visit.uhid} · {visit.branch}</p></div></div>
        <div><span className="tag" data-status={signedAt?"completed":"arrived"}>{signedAt?"Signed":"Checked in"}</span>
          {signedAt&&<p className="subtext">Signed {dateTime(signedAt,visit.timezone)} · Invoice ready in Billing</p>}</div>
    </section>
    <div className="consultation-workspace" data-pack={visit.pack}>
      <nav className="panel consultation-steps" aria-label="Visit sections"><h2>Visit sections</h2>
        {vitals&&<a href="#vitals-heading">Vitals</a>}
        {document&&<a href="#assessment-heading">{visit.pack==="physio"?"Assessment":"Clinical notes"}</a>}
        {data.canWrite&&<a href="#rx-heading">Prescription</a>}
        {document&&<><a href="#visit-orders">Investigations</a><a href="#visit-attachments">Attachments</a></>}
        {data.treatment&&<a href="#treatment-heading">{visit.pack==="physio"?"Rehab plans":"Treatment plans"}</a>}
      </nav>
      <div className="panel-stack">
      {vitals&&<section className="panel" aria-labelledby="vitals-heading">
        <h2 id="vitals-heading">Vitals</h2>
        {vitals.recordedAt&&<p className="subtext">Recorded by {vitals.recordedBy} · {dateTime(vitals.recordedAt,visit.timezone)}</p>}
        {data.canRecordVitals
          ?<VitalsEditor clinicId={clinicId} appointmentId={appointmentId} version={vitals.version} fields={vitalFields} measurements={vitals.measurements}/>
          :vitals.recordedAt?<dl className="form-grid visit-details">{vitalFields.filter(({key})=>vitals.measurements[key]!==null).map(({key,label,unit})=><div key={key}><dt>{label}</dt><dd>{vitals.measurements[key]} {unit}</dd></div>)}</dl>
          :<Empty>No vitals have been recorded.</Empty>}
      </section>}
      {document&&data.canWrite&&data.templateVersion&&<ConsultationEditor clinicId={clinicId} appointmentId={appointmentId} version={data.version}
        templateVersion={data.templateVersion} fields={fields} document={document}/>}
      {document&&<div id="visit-orders"><InvestigationPanel target={target} orders={data.investigations} attachments={data.attachments}
        canManage={data.canManageClinicalRecords} canOrder={data.canWrite} timezone={visit.timezone}/></div>}
      {document&&<div id="visit-attachments"><AttachmentPanel target={target} attachments={data.attachments} orders={data.investigations}
        canManage={data.canManageClinicalRecords} timezone={visit.timezone}/></div>}
      {data.treatment&&<TreatmentPanel treatment={data.treatment} clinicId={clinicId} appointmentId={appointmentId}
        canManage={data.canManageClinicalRecords} timezone={visit.timezone} currency={visit.currency}/>}
      {document&&signedAt&&<FollowUpPanel target={target} reminder={data.reminder} date={document.followUp}
        canManage={data.canManageClinicalRecords} timezone={visit.timezone}/>}
      {summary&&!data.canWrite&&<section className="panel">
        <h2 id="assessment-heading">Clinical notes and diagnosis</h2>
        {summary.length?<dl className="visit-details">{summary.map(({label,value})=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>:<Empty>The doctor has not saved any clinical notes.</Empty>}
      </section>}
      </div>
      {document&&<aside className="panel consultation-history" aria-label="Previous visits"><div className="panel-heading"><h2>Previous visits</h2><ClipboardList size={18} aria-hidden/></div>
        {data.history.length?<ul className="staff-timeline">{data.history.map(entry=>{
          const findings=formatObservations(data.historyFields,entry.findings);
          return <li key={entry.id}><strong>{entry.service}</strong><p>{dateTime(entry.signedAt,visit.timezone)}</p>
            <Link href={base+"/consultations/"+entry.id}>View visit</Link> · <Link href={base+"/consultations/"+entry.id+"/prescription"}>Prescription</Link>
            {findings.length>0&&<details><summary>Recorded findings</summary><dl className="visit-details">{findings.map(finding=>
              <div key={finding.label}><dt>{finding.label}</dt><dd>{finding.value}</dd></div>)}</dl></details>}
          </li>;
        })}</ul>:<Empty>No previous signed visits in your clinic access.</Empty>}
      </aside>}
    </div>
  </Shell>;
}

