import type { ReactNode } from "react";
import Link from "next/link";
import { Activity,ArrowUpRight,Building2,CalendarDays,ClipboardList,Globe,Home,Inbox,Package,Search,Settings,Shuffle,Users,Wallet,MessageSquare,ChartColumn,History } from "lucide-react";
import { LogoutButton } from "./session-forms";

export function Brand({label="ClinicOS"}:{label?:string}) {return <span className="brand"><span className="brand-icon"><Activity size={18}/></span>{label}</span>;}
export function Field({label,children}:{label:string;children:ReactNode}){return <label className="field"><span>{label}</span>{children}</label>;}
export function Check({label,name,checked=false}:{label:string;name:string;checked?:boolean}) {return <label className="check"><input name={name} type="checkbox" defaultChecked={checked}/>{label}</label>;}
export function Empty({children}:{children:ReactNode}){return <p className="empty">{children}</p>;}
export function Money({value,currency="INR"}:{value:number;currency?:string}){return new Intl.NumberFormat("en-IN",{style:"currency",currency}).format(value/100);}
export function dateTime(date:Date,timezone:string){return new Intl.DateTimeFormat("en-IN",{dateStyle:"medium",timeStyle:"short",timeZone:timezone}).format(date);}
export function statusLabel(status:string){return status.replaceAll("_"," ").replace(/^./,(letter)=>letter.toUpperCase());}
const sectionIcons:Record<string,typeof Home>={Overview:Home,Appointments:CalendarDays,Patients:Users,Billing:Wallet,"Staff & hours":Users,Settings,Website:Globe,"Leads inbox":Inbox,Inventory:Package,Reports:ChartColumn,WhatsApp:MessageSquare,"Audit log":History,"Switch clinic":Shuffle,Clinics:Building2};
export function Shell({title,account,links,children,site,patientSearch}:{title:string;account:string;links:{name:string;href:string;active?:boolean}[];children:ReactNode;site?:string;patientSearch?:string}){
 return <div className="shell">
   <header className="shell-header"><Link href="/" className="wordmark"><Brand/></Link><span className="shell-title"><Building2 size={16} aria-hidden/>{title}</span>
     {patientSearch&&<form className="shell-search" action={patientSearch} method="get" role="search"><Search size={16} aria-hidden/><input type="search" name="q" aria-label="Find a patient" placeholder="Search patients" maxLength={100}/></form>}
     <div className="shell-user"><span>{account}</span><LogoutButton/></div></header>
   <aside className="sidebar"><nav aria-label="Workspace">{links.map((link)=>{const Icon=sectionIcons[link.name]??ClipboardList;return <Link key={link.href} href={link.href} aria-current={link.active?"page":undefined}><Icon size={17} aria-hidden/>{link.name}</Link>;})}</nav>{site&&<a className="external-link" href={site} target="_blank" rel="noreferrer">Public website <ArrowUpRight size={15} aria-hidden/></a>}</aside>
   <main className="main" id="main">{children}</main>
 </div>;
}


