import Link from "next/link";
import { redirect } from "next/navigation";
import { listMemberships } from "@clinicos/core";
import { requireActor } from "../../lib/session";
import { Empty,Shell,statusLabel } from "../../components/ui";

export const metadata={title:"Clinic workspace"};
export default async function Page(){
 const actor=await requireActor();
 const clinics=await listMemberships(actor);
 if(clinics.length===1) redirect("/"+clinics[0].id);
 return <Shell title="Clinic workspace" account={actor.name} links={[{name:"Your clinics",href:"/",active:true}]}>
   <div className="page-heading"><div><h1>Your clinics</h1><p>Choose a clinic to open its workspace.</p></div></div>
   {clinics.length?<div className="metrics">{clinics.map((clinic)=><Link key={clinic.id} href={"/"+clinic.id} className="metric"><strong>{clinic.name}</strong><span>{statusLabel(clinic.role)}</span></Link>)}</div>:<Empty>There are no clinic memberships on this account.</Empty>}
 </Shell>;
}
