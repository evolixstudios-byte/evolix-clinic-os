"use client";

import { useState } from "react";
import { Building2, Search } from "lucide-react";
import { ActionForm } from "./actions";
import { Empty, Field, statusLabel } from "./ui";

type Plan = { key: string; name: string; allowedModules: string[] };
type DirectoryClinic = { id: string; name: string; slug: string; plan: string; specialty: string; status: string; createdAt: Date };
const createdDate = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

export function CreateClinicForm({plans,packs,domain}:{plans:Plan[];packs:{key:string;label:string}[];domain:string}) {
  const defaultPlan=plans.some(item=>item.key==="starter")?"starter":plans[0]?.key;
  const [plan,setPlan]=useState(defaultPlan);
  const [pack,setPack]=useState("general");
  const available=packs.filter(item=>plans.find(option=>option.key===plan)?.allowedModules.includes(item.key));
  const selectedPack=available.some(item=>item.key===pack)?pack:available[0]?.key;
  return <ActionForm action="provision" submit="Create clinic" success="Clinic created. The owner can sign in to finish setup." reset
    onReset={()=>{setPlan(defaultPlan);setPack("general");}}>
    <fieldset><legend>Clinic details</legend><div className="form-grid">
      <Field label="Clinic name"><input name="name" maxLength={120} required/></Field>
      <Field label="Website address"><div className="platform-domain-input">
        <input name="slug" aria-describedby="clinic-domain-hint" placeholder="clinic-name" maxLength={55} pattern="[a-z0-9]+(-[a-z0-9]+)*" required/>
        <span id="clinic-domain-hint">.{domain}</span>
      </div></Field>
      <Field label="Time zone"><input name="timezone" defaultValue="Asia/Kolkata" required/></Field>
      <Field label="Plan"><select name="plan" value={plan} onChange={event=>setPlan(event.target.value)}>{plans.map(option=><option key={option.key} value={option.key}>{option.name}</option>)}</select></Field>
      <Field label="Specialty pack"><select name="pack" value={selectedPack} onChange={event=>setPack(event.target.value)}>{available.map(item=><option key={item.key} value={item.key}>{item.label}</option>)}</select></Field>
    </div></fieldset>
    <fieldset><legend>Clinic owner</legend><div className="form-grid">
      <Field label="Owner name"><input name="ownerName" maxLength={120} required/></Field>
      <Field label="Owner email"><input name="ownerEmail" type="email" autoComplete="off" required/></Field>
      <Field label="Initial password (12+ characters)"><input name="ownerPassword" type="password" autoComplete="new-password" minLength={12} maxLength={160} required/></Field>
    </div></fieldset>
    {domain.endsWith(".workers.dev")&&<p className="platform-hosting-note">Connect a Cloudflare Worker to the reserved address before sharing the website.</p>}
  </ActionForm>;
}

export function ClinicDirectory({clinics,domain}:{clinics:DirectoryClinic[];domain:string}) {
  const [search,setSearch]=useState("");
  const [status,setStatus]=useState("");
  const query=search.trim().toLowerCase();
  const visible=clinics.filter(clinic=>(!status||clinic.status===status)&&
    [clinic.name,clinic.slug,clinic.specialty,clinic.plan].some(value=>value.toLowerCase().includes(query)));
  return <section className="platform-card platform-directory" id="clinic-directory" aria-labelledby="clinic-directory-title">
    <div className="platform-directory-heading"><div><h2 id="clinic-directory-title">Clinic directory</h2><p>{clinics.length} {clinics.length===1?"clinic":"clinics"}</p></div>
      {clinics.length>0&&<div className="platform-filters">
        <label className="platform-search"><Search width={16} height={16} aria-hidden/><input type="search" aria-label="Search clinics" placeholder="Search clinics" value={search} onChange={event=>setSearch(event.target.value)}/></label>
        <select aria-label="Clinic status" value={status} onChange={event=>setStatus(event.target.value)}>
          <option value="">All statuses</option><option value="active">Active</option><option value="trial">Trial</option><option value="suspended">Suspended</option>
        </select>
      </div>}
    </div>
    {visible.length?<div className="table-scroll"><table><thead><tr><th scope="col">Clinic</th><th scope="col">Plan</th><th scope="col">Status</th><th scope="col">Created</th><th scope="col">Reserved hostname</th></tr></thead>
      <tbody>{visible.map(clinic=><tr key={clinic.id}>
        <th scope="row"><span className="platform-clinic-name"><span className="platform-clinic-icon"><Building2 size={17} aria-hidden/></span><span>{clinic.name}<small>{clinic.specialty}</small><small className="platform-mobile-host">{clinic.slug}.{domain}</small></span></span></th>
        <td>{clinic.plan}</td><td><span className="platform-status" data-status={clinic.status}>{statusLabel(clinic.status)}</span></td>
        <td><time dateTime={clinic.createdAt.toISOString()}>{createdDate.format(clinic.createdAt)}</time></td>
        <td className="platform-hostname">{clinic.slug}.{domain}</td>
      </tr>)}</tbody>
    </table></div>:<Empty>{clinics.length?"No clinics match your search.":"Create a clinic to open its workspace and website draft."}</Empty>}
    {domain.endsWith(".workers.dev")&&<p className="platform-directory-note">Each workers.dev address needs a matching Cloudflare Worker. Publish the site from the clinic workspace after connecting the address.</p>}
  </section>;
}
