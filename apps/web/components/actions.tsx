"use client";

import { useRef,useState,type FormEvent,type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { X } from "lucide-react";

export async function callClinic<T>(action:string,data:unknown,clinicId?:string):Promise<T> {
  const response=await fetch("/api/clinic",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({action,clinicId,data})});
  const result=await response.json();
  if(!response.ok) throw new Error(result.error??"The request was unsuccessful.");
  return result;
}
export function ActionForm({action,clinicId,children,submit="Save",success="Saved.",booleans=[],numbers=[],lists=[],reset=false,onReset,goTo,inline=false}:{
  action:string; clinicId?:string; children:ReactNode; submit?:string; booleans?:string[]; numbers?:string[]; lists?:string[];
  reset?:boolean; onReset?:()=>void; goTo?:string; inline?:boolean; success?:string;
}) {
  const router=useRouter();
  const [busy,setBusy]=useState(false);
  const [status,setStatus]=useState<{error:boolean;message:string}|null>(null);
  async function send(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form=event.currentTarget;
    const values=new FormData(form);
    const data:Record<string,unknown>=Object.fromEntries(values);
    for (const key of booleans) data[key]=values.has(key);
    for (const key of lists) data[key]=values.getAll(key);
    for (const key of numbers) data[key]=Math.round(Number(values.get(key))*100);
    setStatus(null);setBusy(true);
    try{
      await callClinic(action,data,clinicId);
      if(goTo) router.push(goTo);
      if(reset) form.reset();
      setStatus({error:false,message:success});
      router.refresh();
    }catch(error){setStatus({error:true,message:error instanceof Error?error.message:"Try again."});}
    finally{setBusy(false);}
  }
  return <form method="post" onSubmit={send} onReset={onReset} className={inline?"inline-action":"action-form"}>
    {children}
    <button className={inline?"button quiet small":"button primary"} type="submit" disabled={busy}>{busy?"Saving…":submit}</button>
    {status&&<span className={status.error?"notice error":"notice success"} role={status.error?"alert":"status"}>{status.message}</span>}
  </form>;
}
export function Dialog({title,trigger,children,drawer=false,icon}:{title:string;trigger:string;children:ReactNode;drawer?:boolean;icon?:ReactNode}) {
  const dialog=useRef<HTMLDialogElement>(null);
  return <>
    <button type="button" className="button primary" onClick={()=>dialog.current?.showModal()}>{icon}{trigger}</button>
    <dialog ref={dialog} className={drawer?"dialog dialog-drawer":"dialog"} aria-label={title}
      onClose={event=>event.currentTarget.querySelectorAll<HTMLInputElement>('input[type="password"]').forEach(input=>input.value="")}>
      <div className="dialog-heading"><h2>{title}</h2><button type="button" className="icon-button" aria-label="Close" onClick={()=>dialog.current?.close()}><X size={20}/></button></div>
      {children}
    </dialog>
  </>;
}
export function PrintButton({label="Print invoice"}:{label?:string}){return <button className="button primary no-print" type="button" onClick={()=>window.print()}>{label}</button>;}


