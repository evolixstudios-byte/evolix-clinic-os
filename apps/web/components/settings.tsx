import type { workspace } from "@clinicos/core";
import { ActionForm } from "./actions";
import { Check,Empty,Field,statusLabel } from "./ui";

type Work=Awaited<ReturnType<typeof workspace>>;
const roles=["clinic_admin","doctor","receptionist","nurse_assistant","accountant","pharmacist_lab","content_manager"];
const days=["Monday","Tuesday","Wednesday","Thursday","Friday","Saturday","Sunday"];
type Settings=NonNullable<Work["settings"]>;

function BranchForm({clinicId,branch}:{clinicId:string;branch?:Settings["branches"][number]}){
 return <ActionForm action="settings" clinicId={clinicId} submit={branch?"Save location":"Add location"} reset={!branch}>
  <input type="hidden" name="kind" value="branch"/>{branch&&<input type="hidden" name="id" value={branch.id}/>}
  <div className="form-grid"><Field label="Location name"><input name="name" defaultValue={branch?.name} required/></Field><Field label="Address"><input name="address" defaultValue={branch?.address??""}/></Field>
  <Field label="Phone (with country code)"><input name="phone" type="tel" defaultValue={branch?.phone??""}/></Field></div>
 </ActionForm>;
}
function DepartmentForm({clinicId,department}:{clinicId:string;department?:Settings["departments"][number]}){
 return <ActionForm action="settings" clinicId={clinicId} submit={department?"Save department":"Add department"} booleans={["visible"]} reset={!department}>
  <input type="hidden" name="kind" value="department"/>{department&&<input type="hidden" name="id" value={department.id}/>}
  <div className="form-grid"><Field label="Department name"><input name="name" defaultValue={department?.name} required/></Field><Field label="URL name"><input name="slug" defaultValue={department?.slug} pattern="[a-z0-9]+(-[a-z0-9]+)*" required/></Field></div>
  <Field label="Description"><textarea name="description" defaultValue={department?.description}/></Field><Check name="visible" label="Show on website" checked={department?.visible}/>
 </ActionForm>;
}
function ServiceForm({clinicId,departments,service}:{clinicId:string;departments:Settings["departments"];service?:Settings["services"][number]}){
 return <ActionForm action="settings" clinicId={clinicId} submit={service?"Save service":"Add service"} booleans={["visible","online"]} numbers={["price","tax"]} reset={!service}>
  <input type="hidden" name="kind" value="service"/>{service&&<input type="hidden" name="id" value={service.id}/>}
  <div className="form-grid">
    <Field label="Service name"><input name="name" defaultValue={service?.name} required/></Field><Field label="URL name"><input name="slug" defaultValue={service?.slug} pattern="[a-z0-9]+(-[a-z0-9]+)*" required/></Field>
    <Field label="Department"><select name="departmentId" defaultValue={service?.departmentId} required>{departments.map((item)=><option key={item.id} value={item.id}>{item.name}</option>)}</select></Field>
    <Field label="Duration in minutes"><input type="number" name="minutes" min="5" max="480" defaultValue={service?.minutes??30} required/></Field>
    <Field label="Price"><input type="number" name="price" min="0" step="0.01" defaultValue={(service?.price??0)/100} required/></Field>
    <Field label="Tax (%)"><input type="number" name="tax" min="0" max="100" step="0.01" defaultValue={(service?.tax??0)/100} required/></Field>
  </div>
  <Field label="Description"><textarea name="description" defaultValue={service?.description}/></Field>
  <div className="row"><Check name="visible" label="Show on website" checked={service?.visible}/><Check name="online" label="Allow online booking" checked={service?.online}/></div>
 </ActionForm>;
}
export function ClinicSettings({work}:{work:Work}){
 const {clinic,settings}=work;
 if(!settings) return <Empty>Clinic settings are unavailable.</Empty>;
 return <div className="panel-stack">
  <section className="panel"><h2>Clinic profile</h2><ActionForm action="settings" clinicId={clinic.id}>
    <input type="hidden" name="kind" value="clinic"/><div className="form-grid"><Field label="Clinic name"><input name="name" defaultValue={clinic.name} required/></Field><Field label="Time zone"><input name="timezone" defaultValue={clinic.timezone} required/></Field></div>
  </ActionForm></section>
  <section className="panel"><h2>Locations</h2>{settings.branches.map((branch)=><details key={branch.id}><summary>{branch.name}{branch.isMain?" · Main location":""}</summary><BranchForm clinicId={clinic.id} branch={branch}/></details>)}<details><summary>Add a location</summary><BranchForm clinicId={clinic.id}/></details></section>
  <section className="panel"><h2>Departments</h2>{settings.departments.map((department)=><details key={department.id}><summary>{department.name}</summary><DepartmentForm clinicId={clinic.id} department={department}/></details>)}<details><summary>Add a department</summary><DepartmentForm clinicId={clinic.id}/></details></section>
  <section className="panel"><h2>Services and prices</h2>{settings.services.map((service)=><details key={service.id}><summary>{service.name}</summary><ServiceForm clinicId={clinic.id} service={service} departments={settings.departments}/></details>)}<details><summary>Add a service</summary><ServiceForm clinicId={clinic.id} departments={settings.departments}/></details></section>
 </div>;
}
export function StaffSettings({work}:{work:Work}){
 const {clinic,settings,staff,role}=work;
 if(!settings) return <Empty>Staff settings are unavailable.</Empty>;
 return <div className="panel-stack"><section className="panel"><h2>Staff directory</h2><div className="table-scroll"><table><thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Access</th><th>Action</th></tr></thead><tbody>{staff.map((item)=><tr key={item.id}><th scope="row">{item.name}</th><td>{item.email}</td><td>{statusLabel(item.role)}</td><td>{item.active?"Active":"Disabled"}</td><td>{item.role!=="clinic_owner"&&(role==="clinic_owner"||item.role!=="clinic_admin")&&<ActionForm action="settings" clinicId={clinic.id} booleans={["active"]} submit={item.active?"Disable access":"Restore access"} inline>
   <input type="hidden" name="kind" value="staff-access"/><input type="hidden" name="id" value={item.id}/>{!item.active&&<input type="hidden" name="active" value="true"/>}
 </ActionForm>}</td></tr>)}</tbody></table></div>
 <details><summary>Add staff member</summary><ActionForm action="settings" clinicId={clinic.id} submit="Create staff account" reset>
  <input type="hidden" name="kind" value="staff"/><div className="form-grid">
    <Field label="Full name"><input name="name" required/></Field><Field label="Email"><input name="email" type="email" required/></Field>
    <Field label="Initial password (12+ characters)"><input name="password" type="password" autoComplete="new-password" minLength={12} required/></Field>
    <Field label="Role"><select name="role" defaultValue="receptionist">{roles.filter((entry)=>role==="clinic_owner"||entry!=="clinic_admin").map((entry)=><option key={entry} value={entry}>{statusLabel(entry)}</option>)}</select></Field>
  </div>
 </ActionForm></details></section>
 <section className="panel"><h2>Doctor profiles</h2>
   {!staff.some((item)=>item.role==="doctor"&&item.active)&&<Empty>Add a staff account with the Doctor role to set up a doctor profile.</Empty>}
   {staff.filter((item)=>item.role==="doctor"&&item.active).map((item)=>{
     const doctor=settings.clinicians.find((profile)=>profile.membershipId===item.id);
     return <details key={item.id}><summary>{doctor?.name??item.name}</summary><ActionForm action="settings" clinicId={clinic.id} submit="Save doctor profile" booleans={["visible"]} lists={["serviceIds"]}>
       <input type="hidden" name="kind" value="doctor"/><input type="hidden" name="membershipId" value={item.id}/>
       <div className="form-grid">
         <Field label="Display name"><input name="name" defaultValue={doctor?.name??item.name} required/></Field><Field label="URL name"><input name="slug" defaultValue={doctor?.slug} pattern="[a-z0-9]+(-[a-z0-9]+)*" required/></Field>
         <Field label="Department"><select name="departmentId" defaultValue={doctor?.departmentId} required>{settings.departments.map((d)=><option key={d.id} value={d.id}>{d.name}</option>)}</select></Field>
         <Field label="Qualifications (comma-separated)"><input name="qualification" defaultValue={doctor?.qualification.join(", ")}/></Field>
         <Field label="Photo URL"><input name="photo" defaultValue={doctor?.photo??""} placeholder="https://…"/></Field>
       </div>
       <Field label="Biography"><textarea name="bio" defaultValue={doctor?.bio}/></Field>
       <fieldset><legend>Services offered</legend><div className="row">{settings.services.map((service)=><label className="check" key={service.id}><input type="checkbox" name="serviceIds" value={service.id} defaultChecked={settings.associations.some((value)=>value.staffId===doctor?.id&&value.serviceId===service.id)}/>{service.name}</label>)}</div></fieldset>
       <Check name="visible" label="Show on the public website" checked={doctor?.visible}/>
     </ActionForm></details>;
   })}
 </section>
 <section className="panel"><h2>Doctor schedules</h2>{settings.clinicians.length?<><div className="table-scroll"><table><thead><tr><th>Doctor</th><th>Location</th><th>Day</th><th>Hours</th></tr></thead><tbody>{settings.hours.map((item)=><tr key={item.staffId+item.branchId+item.weekday}><td>{settings.clinicians.find((doctor)=>doctor.id===item.staffId)?.name}</td><td>{settings.branches.find((branch)=>branch.id===item.branchId)?.name}</td><td>{days[item.weekday-1]}</td><td>{item.start.slice(0,5)}–{item.end.slice(0,5)}</td></tr>)}</tbody></table></div>
   <details><summary>Set or update weekly hours</summary><ActionForm action="settings" clinicId={clinic.id} submit="Save weekly hours">
    <input type="hidden" name="kind" value="hours"/><div className="form-grid">
      <Field label="Doctor"><select name="staffId">{settings.clinicians.map((item)=><option key={item.id} value={item.id}>{item.name}</option>)}</select></Field>
      <Field label="Location"><select name="branchId">{settings.branches.map((item)=><option key={item.id} value={item.id}>{item.name}</option>)}</select></Field>
      <Field label="Day"><select name="weekday">{days.map((item,index)=><option key={item} value={index+1}>{item}</option>)}</select></Field>
      <Field label="Starts at"><input name="start" type="time" defaultValue="09:00" required/></Field>
      <Field label="Ends at"><input name="end" type="time" defaultValue="17:00" required/></Field>
    </div>
   </ActionForm></details><details><summary>Block time off</summary><ActionForm action="settings" clinicId={clinic.id} submit="Block time" reset><input type="hidden" name="kind" value="time-off"/><div className="form-grid">
     <Field label="Doctor"><select name="staffId">{settings.clinicians.map((item)=><option key={item.id} value={item.id}>{item.name}</option>)}</select></Field>
     <Field label="Start (ISO date, time and offset)"><input name="startsAt" placeholder="2027-01-13T09:00:00+05:30" required/></Field>
     <Field label="End (ISO date, time and offset)"><input name="endsAt" placeholder="2027-01-13T17:00:00+05:30" required/></Field>
   </div></ActionForm></details>
 </>:<Empty>Save a doctor profile before setting consultation hours.</Empty>}</section></div>;
}
