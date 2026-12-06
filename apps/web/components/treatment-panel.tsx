import Link from "next/link";
import type {getConsultation} from "@clinicos/core";
import {ActionForm} from "./actions";
import {Empty,Field,Money,dateTime,statusLabel} from "./ui";
import {TreatmentBooking,TreatmentEditor} from "./treatment-editor";

type Treatment=NonNullable<Awaited<ReturnType<typeof getConsultation>>["treatment"]>;

export function TreatmentPanel({treatment,clinicId,appointmentId,canManage,timezone,currency}:{
  treatment:Treatment;clinicId:string;appointmentId:string;canManage:boolean;timezone:string;currency:string;
}){
  const {config,plans,services,recall,measurements}=treatment;
  const readableDate=(value:string)=>new Intl.DateTimeFormat("en-IN",{dateStyle:"medium",timeZone:"UTC"}).format(new Date(value+"T00:00:00Z"));
  const today=new Intl.DateTimeFormat("en-CA",{timeZone:timezone,year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
  return <section className="panel" aria-labelledby="treatment-heading">
    <h2 id="treatment-heading">{config.name}s</h2>
    {!plans.length&&<Empty>No plans have been proposed for this patient.</Empty>}
    {plans.map(plan=><article className="clinical-item treatment-card" aria-label={plan.title} key={plan.id}>
      <div className="visit-banner"><h3>{plan.title}</h3><span className="tag" data-status={plan.completedAt?"completed":plan.acceptedAt?"active":"ordered"}>
        {plan.completedAt?"Completed":plan.acceptedAt?"Accepted":"Proposed"}</span></div>
      <p className="subtext">Estimated total before tax · <Money currency={currency} value={plan.items.reduce((total,item)=>total+(item.packagePrice??item.price*item.quantity),0)}/></p>
      {plan.acceptedAt&&<p className="subtext">Acceptance recorded for {plan.acceptedName} · {dateTime(plan.acceptedAt,timezone)}</p>}
      <ul className="clinical-list treatment-items">{plan.items.map(item=>{
        const active=item.sessions.filter(session=>["booked","arrived","completed"].includes(session.status));
        const completed=active.filter(session=>session.status==="completed");
        const expired=!!item.expiresOn&&item.expiresOn<today;
        return <li className="clinical-item" key={item.id}>
          <div className="visit-banner"><strong>{item.title}</strong><span>{completed.length} of {item.quantity} completed</span></div>
          <p>{[item.target.label,...item.target.details].join(" · ")}</p>
          <p className="subtext">{item.packageName?<>{item.packageName} · <Money value={item.packagePrice!} currency={currency}/></>:<><Money value={item.price} currency={currency}/> per {config.session.toLowerCase()}</>}</p>
          {item.packageName&&item.packageTotal!==null&&<div className="package-summary">
            <strong>{item.packageTotal-(item.used??0)} of {item.packageTotal} sessions remaining</strong>
            <span className="tag" data-status={expired?"failed":item.paid?"active":"ordered"}>{expired?"Expired":item.paid?"Package paid":"Payment pending"}</span>
            {item.expiresOn&&<p className="subtext">Valid through {readableDate(item.expiresOn)}</p>}
          </div>}
          {item.sessions.length>0&&<ol className="treatment-sessions">
            {item.sessions.map(session=><li key={session.appointmentId}>
              <div className="row">
                <strong>{dateTime(session.startsAt,timezone)}</strong><span className="tag" data-status={session.status}>{statusLabel(session.status)}</span>
                {(session.status==="arrived"||session.status==="completed")&&session.appointmentId!==appointmentId&&
                  <Link href={"/"+clinicId+"/consultations/"+session.appointmentId} prefetch={false}>Open visit</Link>}
              </div>
              {measurements.filter(field=>session.observations?.[field.key]).map(field=>
                <div className="session-measurement" key={field.key}><strong>{field.label}</strong> {session.observations?.[field.key]}
                  {field.kind==="number"&&<meter min={field.min} max={field.max} value={Number(session.observations?.[field.key])} aria-label={field.label}/>}
                </div>)}
            </li>)}
          </ol>}
          {canManage&&plan.acceptedAt&&!plan.completedAt&&!expired&&active.length<item.quantity&&<details>
            <summary>Schedule {config.session.toLowerCase()}</summary>
            <TreatmentBooking clinicId={clinicId} itemId={item.id} session={config.session} timezone={timezone}/>
          </details>}
        </li>;
      })}</ul>
      {canManage&&!plan.acceptedAt&&<details><summary>Record patient acceptance</summary>
        <ActionForm action="treatment.accept" clinicId={clinicId} submit="Confirm acceptance" booleans={["consent"]}>
          <input type="hidden" name="planId" value={plan.id}/>
          <Field label="Patient or guardian name"><input name="acceptedName" required maxLength={120}/></Field>
          <label className="check"><input type="checkbox" name="consent" required/>The patient or guardian agreed to this plan and its charges.</label>
        </ActionForm>
      </details>}
      {plan.acceptedAt&&<div className="package-summary" role="group" aria-label="Automatic recall">
        <strong>Automatic recall</strong>
        {plan.recallStatus&&<span className="tag" data-status={plan.recallStatus==="sent"?"active":plan.recallStatus==="failed"?"failed":"ordered"}>
          {statusLabel(plan.recallStatus)}</span>}
        {plan.recallDate&&<span>{readableDate(plan.recallDate)} · 9:00 AM</span>}
        {plan.recallSentAt&&<span className="subtext">Submitted to SMS relay {dateTime(plan.recallSentAt,timezone)}</span>}
        {plan.recallStatus==="awaiting completion"&&<p className="subtext">Consent recorded. The reminder is scheduled when the final {config.session.toLowerCase()} is signed.</p>}
        {!plan.recallStatus&&<p className="subtext">{recall?.enabled?"SMS consent has not been recorded for this plan.":"Automatic recalls are off in Settings."}</p>}
        {canManage&&recall?.enabled&&!plan.completedAt&&(!plan.recallStatus||plan.recallStatus==="cancelled")&&<details>
          <summary>Record recall consent</summary>
          <ActionForm action="recall.consent" clinicId={clinicId} submit="Save recall consent" booleans={["consent"]}>
            <input type="hidden" name="planId" value={plan.id}/>
            <label className="check"><input type="checkbox" name="consent" required/>Patient or guardian agreed to receive a recall SMS for this plan.</label>
            <p className="subtext">Current interval after plan completion · {recall.interval} {recall.unit}</p>
          </ActionForm>
        </details>}
        {canManage&&["awaiting completion","scheduled","retrying","failed"].includes(plan.recallStatus??"")&&
          <ActionForm action="recall.consent" clinicId={clinicId} submit="Stop recall" booleans={["consent"]} inline>
            <input type="hidden" name="planId" value={plan.id}/>
          </ActionForm>}
      </div>}
    </article>)}
    {canManage&&services.length>0&&<details><summary>New {config.name.toLowerCase()}</summary>
      <TreatmentEditor clinicId={clinicId} appointmentId={appointmentId} config={config} services={services} currency={currency}/>
    </details>}
  </section>;
}

