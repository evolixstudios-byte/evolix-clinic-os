import Link from "next/link";
import {notFound} from "next/navigation";
import {PublicDoctorCard} from "../../../components/website-page";
import {Empty,Field} from "../../../components/ui";
import {loadSite} from "../../../lib/site";

export const metadata={title:"Find a doctor"};
export default async function Page({searchParams}:{searchParams:Promise<{q?:string;department?:string}>}){
  const [{clinicians,departments,sections},filters]=await Promise.all([loadSite(),searchParams]);
  if(!sections.some(section=>section.type==="doctor_directory"))notFound();
  const query=typeof filters.q==="string"?filters.q.trim().slice(0,100):"";
  const department=departments.find(item=>item.slug===filters.department);
  const results=clinicians.filter(doctor=>(!department||doctor.departmentId===department.id)&&
    (!query||doctor.name.toLocaleLowerCase().includes(query.toLocaleLowerCase())));
  return <main id="main">
    <div className="site-page-banner"><div className="site-width"><Link href="/">Clinic home</Link><h1>Find a doctor</h1></div></div>
    <section className="site-width site-section site-directory">
      <form className="site-filters" method="get" aria-label="Find a doctor">
        <Field label="Search by name"><input name="q" defaultValue={query} maxLength={100} type="search"/></Field>
        <Field label="Department"><select name="department" defaultValue={department?.slug??""}><option value="">All departments</option>{departments.map(item=><option value={item.slug} key={item.id}>{item.name}</option>)}</select></Field>
        <button className="button primary">Search</button>
      </form>
      {results.length?<div className="public-grid site-doctor-grid">{results.map(doctor=><PublicDoctorCard key={doctor.id} doctor={doctor} department={departments.find(item=>item.id===doctor.departmentId)?.name}/>)}</div>:<Empty>No matching doctors. Try a different search or contact the clinic.</Empty>}
      <div className="site-help"><h2>Need help choosing a doctor?</h2><Link className="button quiet" href="/contact">Request a callback</Link></div>
    </section>
  </main>;
}
