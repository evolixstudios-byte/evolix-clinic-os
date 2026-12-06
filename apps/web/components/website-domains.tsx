"use client";

import {useState,type FormEvent} from "react";
import {useRouter} from "next/navigation";
import {ExternalLink} from "lucide-react";
import type {domainSettings} from "@clinicos/core";
import {callClinic} from "./actions";
import {Field} from "./ui";

type DomainSettings=Awaited<ReturnType<typeof domainSettings>>;
type Message={error:boolean;description:string};

export function WebsiteDomains({clinicId,settings,origin}:{clinicId:string;settings:DomainSettings;origin:string}){
  const [host,setHost]=useState("");
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState<Message|null>(null);
  const router=useRouter();
  function websiteUrl(hostname:string){
    const url=new URL(origin);
    url.hostname=hostname;
    return url.origin;
  }
  async function action(type:"add"|"verify"|"change",hostname:string,operation?:"primary"|"disconnect"|"cancel"){
    if(operation==="disconnect"&&!window.confirm("Disconnect "+hostname+" from this clinic’s website?"))return;
    setBusy(true);setMessage(null);
    try{
      const result=await callClinic<{verified?:boolean;ownership?:boolean;routing?:boolean}>("website.domain."+type,{host:hostname,operation},clinicId);
      if(result.verified===false){
        const ownership=result.ownership?"Ownership TXT found.":"Ownership TXT is missing or has not propagated.";
        const routing=result.routing?"Routing record found.":"Routing does not point to the configured website address yet.";
        setMessage({error:true,description:ownership+" "+routing});
        return;
      }
      if(type==="add")setHost("");
      const description=type==="add"?"Domain added. Follow the DNS instructions below.":type==="verify"?"Domain verified and connected.":
        operation==="primary"?"Primary website address updated.":operation==="cancel"?"Domain setup cancelled.":"Domain disconnected.";
      setMessage({error:false,description});
      router.refresh();
    }catch(error){setMessage({error:true,description:error instanceof Error?error.message:"Domain changes could not be saved."});}
    finally{setBusy(false);}
  }
  function add(event:FormEvent<HTMLFormElement>){event.preventDefault();void action("add",host);}

  return <section className="panel website-domain-panel" id="website-domains" aria-labelledby="website-domains-heading">
    <h2 id="website-domains-heading">Website addresses</h2>
    <p>Publishing updates the assigned subdomain and every connected custom domain.</p>
    <ul className="website-domain-list">{settings.domains.map(domain=><li key={domain.host}>
      <div><a className="website-domain-link" href={websiteUrl(domain.host)} target="_blank" rel="noreferrer"><strong>{domain.host}</strong><ExternalLink size={14}/></a>
        <p className="subtext">{domain.type==="subdomain"?"Evolix subdomain":"Verified custom domain"}</p></div>
      <div className="row">
        {domain.primary?<span className="tag" data-status="active">Primary address</span>:settings.editable&&<button type="button" className="button quiet small" disabled={busy} onClick={()=>void action("change",domain.host,"primary")}>Set {domain.host} as primary</button>}
        {domain.type==="custom"&&settings.editable&&<button type="button" className="button quiet small" disabled={busy} onClick={()=>void action("change",domain.host,"disconnect")}>Disconnect {domain.host}</button>}
      </div>
    </li>)}</ul>
    {settings.editable&&settings.allowed?<form className="row website-domain-form" onSubmit={add}>
      <Field label="Custom domain"><input value={host} type="text" autoCapitalize="none" spellCheck={false} placeholder="www.yourclinic.com" maxLength={253}
        onChange={event=>setHost(event.target.value)} required disabled={busy}/></Field>
      <button type="submit" className="button primary" disabled={busy}>Connect domain</button>
    </form>:<p className="subtext">{settings.allowed?"A clinic-wide administrator manages website addresses.":"The Pro plan includes custom domains."}</p>}
    {settings.claims.map(claim=><article className="clinical-item domain-claim" aria-label={"DNS instructions for "+claim.host} key={claim.host}>
      <div className="panel-heading"><div><h3>{claim.host}</h3><p>Add these records at your DNS provider, then verify the domain here.</p></div>
        <span className="tag" data-status="ordered">Waiting for DNS</span></div>
      <div className="table-scroll"><table><thead><tr><th>Type</th><th>Name</th><th>Value</th></tr></thead><tbody>
        <tr><td>TXT</td><td><code>{claim.name}</code></td><td><code>{claim.value}</code></td></tr>
        <tr><td>CNAME</td><td><code>{claim.host}</code></td><td><code>{settings.target}</code></td></tr>
        {settings.addresses.map(address=><tr key={address}><td>{address.includes(":")?"AAAA":"A"}</td><td><code>{claim.host}</code></td><td><code>{address}</code></td></tr>)}
      </tbody></table></div>
      {settings.addresses.length>0&&<p className="subtext">Use either the CNAME or the listed address records for routing. Root domains usually need address records.</p>}
      <div className="row"><button type="button" className="button primary" onClick={()=>void action("verify",claim.host)} disabled={busy}>Verify DNS</button>
        <button type="button" className="button quiet" onClick={()=>void action("change",claim.host,"cancel")} disabled={busy}>Cancel setup</button></div>
    </article>)}
    {message&&<p role={message.error?"alert":"status"} aria-label="Domain update" className={message.error?"notice error":"notice success"}>{message.description}</p>}
  </section>;
}
