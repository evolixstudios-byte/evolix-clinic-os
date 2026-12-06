import type {ClinicalAttachment,FollowUpReminder,InvestigationOrder} from "@clinicos/core";
import {ActionForm} from "./actions";
import {AttachmentUpload} from "./attachment-upload";
import {Empty,Field,dateTime,statusLabel} from "./ui";
import {RefreshReminder} from "./reminder-refresh";

type Target={clinicId:string;appointmentId:string};
const pathFor=({clinicId,appointmentId}:Target)=>"/api/clinical-files/"+clinicId+"/"+appointmentId;

function FileLink({file,url}:{file:ClinicalAttachment;url:string}){
  return <a className="clinical-download" href={url+"?attachment="+file.id} download>{file.label}</a>;
}

export function InvestigationPanel({target,orders,attachments,canOrder,canManage,timezone}:{
  target:Target;orders:InvestigationOrder[];attachments:ClinicalAttachment[];
  canOrder:boolean;canManage:boolean;timezone:string;
}){
  const filesUrl=pathFor(target);
  return <section className="panel" aria-labelledby="investigations-heading">
    <h2 id="investigations-heading">Investigation orders</h2>
    {orders.length===0&&<Empty>No investigation orders for this consultation.</Empty>}
    {orders.length>0&&<ul className="clinical-list">
      {orders.map(order=>{
        const reports=attachments.filter(file=>file.investigationId===order.id);
        const open=order.status==="ordered"||order.status==="in_progress";
        const orderFields=<><input type="hidden" name="appointmentId" value={target.appointmentId}/><input type="hidden" name="orderId" value={order.id}/></>;
        return <li key={order.id} className="clinical-item">
          <article aria-label={order.name}>
            <div className="visit-banner"><h3>{order.name}</h3><span className="tag" data-status={order.status}>{statusLabel(order.status)}</span></div>
            <p className="subtext">{order.kind==="lab"?"Laboratory":"Imaging"} · Ordered {dateTime(order.orderedAt,timezone)}</p>
            {order.instructions&&<p className="written-text">{order.instructions}</p>}
            {order.completedAt&&<p className="subtext">Result recorded {dateTime(order.completedAt,timezone)}</p>}
            {order.resultNotes&&<p className="written-text">{order.resultNotes}</p>}
            {reports.length>0&&<ul className="clinical-links" aria-label="Investigation reports">{reports.map(file=><li key={file.id}><FileLink file={file} url={filesUrl}/></li>)}</ul>}
            {canManage&&open&&<div className="clinical-actions">
              <div className="row">
                {order.status==="ordered"&&<ActionForm action="consultation.order.update" clinicId={target.clinicId} submit="Mark in progress" inline>
                  {orderFields}<input type="hidden" name="status" value="in_progress"/>
                </ActionForm>}
                <ActionForm action="consultation.order.update" clinicId={target.clinicId} submit="Cancel order" inline>
                  {orderFields}<input type="hidden" name="status" value="cancelled"/>
                </ActionForm>
              </div>
              <details>
                <summary>Record result</summary>
                <ActionForm action="consultation.order.update" clinicId={target.clinicId} submit="Save result">
                  {orderFields}<input type="hidden" name="status" value="completed"/>
                  <Field label="Result notes"><textarea name="resultNotes" maxLength={3000} rows={3}/></Field>
                  <p className="subtext">Enter a summary or link the report under Clinical attachments.</p>
                </ActionForm>
              </details>
            </div>}
          </article>
        </li>;
      })}
    </ul>}
    {canOrder&&<details>
      <summary>Add investigation order</summary>
      <ActionForm action="consultation.order.create" clinicId={target.clinicId} submit="Place order" reset>
        <input type="hidden" name="appointmentId" value={target.appointmentId}/>
        <div className="form-grid">
          <Field label="Investigation type"><select name="kind"><option value="lab">Laboratory</option><option value="imaging">Imaging</option></select></Field>
          <Field label="Investigation name"><input name="name" maxLength={160} required/></Field>
        </div>
        <Field label="Order instructions (optional)"><textarea name="instructions" rows={2} maxLength={2000}/></Field>
      </ActionForm>
    </details>}
  </section>;
}

export function AttachmentPanel({target,attachments,orders,canManage,timezone}:{
  target:Target;attachments:ClinicalAttachment[];orders:InvestigationOrder[];canManage:boolean;timezone:string;
}){
  const url=pathFor(target);
  return <section className="panel" aria-labelledby="attachments-heading">
    <h2 id="attachments-heading">Clinical attachments</h2>
    {attachments.length===0?<Empty>No files have been attached.</Empty>:<ul className="clinical-list">
      {attachments.map(file=><li className="clinical-item visit-banner" key={file.id}>
        <div><FileLink file={file} url={url}/><p className="subtext">{file.filename} · {Math.ceil(file.size/1024)} KB</p></div>
        <p className="subtext">{orders.find(order=>order.id===file.investigationId)?.name??"Consultation"} · {dateTime(file.uploadedAt,timezone)}</p>
      </li>)}
    </ul>}
    {canManage&&<AttachmentUpload url={url} orders={orders.filter(order=>order.status!=="cancelled")}/>}
  </section>;
}

export function FollowUpPanel({reminder,target,date,timezone,canManage}:{
  reminder:FollowUpReminder|null;target:Target;date:string;timezone:string;canManage:boolean;
}){
  const dateLabel=date?new Intl.DateTimeFormat("en-IN",{dateStyle:"long",timeZone:"UTC"}).format(new Date(date+"T00:00:00Z")):"";
  const cancellable=reminder&&["scheduled","retrying","failed"].includes(reminder.status);
  return <section className="panel" aria-labelledby="follow-up-heading">
    <div className="visit-banner"><h2 id="follow-up-heading">Follow-up reminder</h2>{reminder&&
      <span className="tag" data-status={reminder.status==="sent"?"completed":reminder.status}>{statusLabel(reminder.status)}</span>}</div>
    {!date?<Empty>No follow-up date was recorded.</Empty>:<p>Follow-up on <strong>{dateLabel}</strong></p>}
    {reminder?<p className="subtext">
      {reminder.sentAt?"Accepted by the SMS relay on "+dateTime(reminder.sentAt,timezone):"Scheduled for "+dateTime(reminder.scheduledAt,timezone)}
    </p>:date&&<p className="subtext">No SMS permission was recorded. The date appears on the prescription.</p>}
    {cancellable&&canManage&&<div className="clinical-actions"><ActionForm action="consultation.reminder.cancel" clinicId={target.clinicId} submit="Stop reminder" inline>
      <input type="hidden" name="appointmentId" value={target.appointmentId}/>
    </ActionForm></div>}
    {reminder&&["scheduled","sending","retrying"].includes(reminder.status)&&<RefreshReminder scheduledAt={reminder.scheduledAt.getTime()}/>}
  </section>;
}

