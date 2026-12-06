import Link from "next/link";
import type {listLeads,workspace} from "@clinicos/core";
import {ActionForm,Dialog} from "./actions";
import {Booking} from "./booking";
import {Empty,Field,dateTime,statusLabel} from "./ui";
import {localDate} from "../lib/site";

type Leads=Awaited<ReturnType<typeof listLeads>>;
type Work=Awaited<ReturnType<typeof workspace>>;
const statuses=["new","contacted","booked","closed"];

export function LeadsInbox({work,leads,filter}:{work:Work;leads:Leads;filter?:string}){
  const {clinic,settings}=work;
  const formatter=new Intl.DateTimeFormat("en-CA",{year:"numeric",month:"2-digit",day:"2-digit",timeZone:clinic.timezone});
  return <section className="panel" aria-label="Leads inbox">
    <div className="panel-heading"><div><h2>Website inquiries</h2><p>Follow up with patients and book a time from their inquiry.</p></div>
      <form className="filters" method="get"><Field label="Inquiry status"><select name="status" defaultValue={filter??""}><option value="">All inquiries</option>
        {statuses.map(status=><option key={status} value={status}>{statusLabel(status)}</option>)}</select></Field><button className="button quiet">Apply</button></form></div>
    {leads.length?<div className="operations-list">{leads.map(lead=><article className="operations-card" key={lead.id} aria-label={lead.name}>
      <div className="panel-heading"><div><h3>{lead.name}</h3><p>{lead.branch} · {dateTime(lead.createdAt,clinic.timezone)}</p></div>
        <span className="tag" data-status={lead.status==="booked"?"active":lead.status==="new"?"ordered":"completed"}>{statusLabel(lead.status)}</span></div>
      <p className="written-text">{lead.message||"Callback requested"}</p><a href={"tel:"+lead.phone}>{lead.phone}</a>
      {lead.assigned&&<p className="subtext">Handled by {lead.assigned}</p>}
      <div className="row">
        {lead.appointmentId&&lead.startsAt?<Link className="button quiet small" href={"/"+clinic.id+"/appointments?date="+formatter.format(lead.startsAt)+"&view=day"}>
          View booking · {lead.appointmentId.slice(0,8).toUpperCase()}</Link>:null}
        {lead.status!=="closed"&&lead.status!=="booked"&&settings&&work.permissions.includes("appointment.write")&&<Dialog trigger="Book from inquiry" title={"Book for "+lead.name}>
          <Booking {...settings} clinicId={clinic.id} timezone={clinic.timezone} today={localDate(clinic.timezone)} lead={{id:lead.id,name:lead.name,branchId:lead.branchId}}/>
        </Dialog>}
        {(lead.status==="new"||lead.status==="contacted"||lead.status==="closed")&&
          (lead.status==="closed"?[["new","Reopen inquiry"]]:lead.status==="contacted"?[["closed","Close inquiry"]]:[["contacted","Mark contacted"],["closed","Close inquiry"]]).map(([status,label])=>
            <ActionForm key={status} action="lead.update" clinicId={clinic.id} inline submit={label}>
              <input type="hidden" name="id" value={lead.id}/><input type="hidden" name="status" value={status}/>
            </ActionForm>)}
      </div>
    </article>)}</div>:<Empty>No website inquiries match this view.</Empty>}
  </section>;
}
