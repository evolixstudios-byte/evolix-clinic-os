import { platformDirectory } from "@clinicos/core";
import {Building2,Check,Layers3} from "lucide-react";
import {packKeys,packs} from "@clinicos/packs";
import { requireActor } from "../../lib/session";
import { ActionForm,Dialog } from "../../components/actions";
import { Empty,Field,Shell,statusLabel } from "../../components/ui";

export const metadata={title:"Platform administration"};
export default async function Page(){
  const actor=await requireActor();
  if(actor.platformRole!=="platform_owner") return <main id="main" className="simple"><h1>Platform access required</h1><p>Sign in with a platform owner account.</p><a href="/sign-in">Sign in</a></main>;
  const {clinics,plans}=await platformDirectory(actor);
  const domain=process.env.CLINICOS_DOMAIN??"localhost";
  return <Shell title="Platform administration" account={actor.name} links={[{name:"Clinics",href:"/",active:true}]}>
    <div className="page-heading"><div><p className="overline">Platform</p><h1>Clinics</h1><p>Manage clinic workspaces and their booking websites.</p></div>
      <Dialog drawer trigger="Create clinic" title="Create a clinic">
        <ActionForm action="provision" submit="Create clinic" reset>
          <fieldset><legend>Clinic details</legend><div className="form-grid">
            <Field label="Clinic name"><input name="name" maxLength={120} required/></Field>
            <Field label="Website address"><input name="slug" placeholder={"clinic-name."+domain} pattern="[a-z0-9]+(-[a-z0-9]+)*" required/></Field>
            <Field label="Time zone"><input name="timezone" defaultValue="Asia/Kolkata" required/></Field>
            <Field label="Plan"><select name="plan">{plans.map((plan)=><option key={plan.key} value={plan.key}>{plan.name}</option>)}</select></Field>
            <Field label="Specialty pack"><select name="pack">{packKeys.map(key=><option key={key} value={key}>{key==="general"?"General practice":packs[key].name}</option>)}</select></Field>
          </div></fieldset>
          <fieldset><legend>Owner account</legend><div className="form-grid"><Field label="Owner name"><input name="ownerName" required/></Field><Field label="Owner email"><input name="ownerEmail" type="email" required/></Field><Field label="Initial password (12+ characters)"><input name="ownerPassword" type="password" autoComplete="new-password" minLength={12} required/></Field></div></fieldset>
        </ActionForm>
      </Dialog>
    </div>
    <div className="metrics platform-metrics"><div className="metric"><Building2 size={18} aria-hidden/><span>Total clinics</span><strong>{clinics.length}</strong></div><div className="metric"><Check size={18} aria-hidden/><span>Active clinics</span><strong>{clinics.filter((clinic)=>clinic.status==="active").length}</strong></div><div className="metric"><Layers3 size={18} aria-hidden/><span>Plans</span><strong>{plans.length}</strong></div></div>
    <section className="panel"><h2>Clinic directory</h2>{clinics.length?<div className="table-scroll"><table><thead><tr><th>Clinic</th><th>Plan</th><th>Status</th><th>Time zone</th><th>Website address</th></tr></thead><tbody>{clinics.map((clinic)=><tr key={clinic.id}><th scope="row">{clinic.name}</th><td>{clinic.plan}</td><td><span className="tag" data-status={clinic.status}>{statusLabel(clinic.status)}</span></td><td>{clinic.timezone}</td><td>{clinic.slug+"."+domain}</td></tr>)}</tbody></table></div>:<Empty>No clinics yet. Create a clinic to give its owner a workspace and a private website draft.</Empty>}</section>
  </Shell>;
}
