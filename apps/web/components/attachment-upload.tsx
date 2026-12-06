"use client";

import {useRef,useState,type FormEvent} from "react";
import {useRouter} from "next/navigation";
import {Field} from "./ui";

export function AttachmentUpload({url,orders}:{url:string;orders:{id:string;name:string}[]}){
  const router=useRouter();
  const revision=useRef<string|null>(null);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState<{error:boolean;text:string}|null>(null);
  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    const form=event.currentTarget;
    const data=new FormData(form);
    revision.current??=crypto.randomUUID();
    data.set("attachmentId",revision.current);
    setBusy(true);
    setMessage(null);
    try{
      const response=await fetch(url,{method:"POST",body:data});
      if(!response.ok){
        const result=await response.json().catch(()=>null);
        throw new Error(result?.error??"The upload could not be completed.");
      }
      revision.current=null;
      form.reset();
      setMessage({error:false,text:"Attachment uploaded."});
      router.refresh();
    }catch(error){
      setMessage({error:true,text:error instanceof Error?error.message:"The upload could not be completed."});
    }finally{setBusy(false);}
  }
  return <form className="action-form" onSubmit={submit} onChange={()=>{revision.current=null;setMessage(null);}}>
    <fieldset disabled={busy} className="upload-fields">
      <div className="form-grid">
        <Field label="File"><input type="file" name="file" accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg" required/></Field>
        <Field label="Label (optional)"><input name="label" maxLength={120}/></Field>
        <Field label="Link to investigation"><select name="investigationId"><option value="">Consultation only</option>{orders.map(order=><option value={order.id} key={order.id}>{order.name}</option>)}</select></Field>
      </div>
    </fieldset>
    <p className="subtext">PDF, PNG or JPEG, up to 5 MB per file.</p>
    <div className="row">
      <button type="submit" className="button quiet" disabled={busy}>{busy?"Uploading…":"Upload attachment"}</button>
      {message&&<span className={message.error?"notice error":"notice success"} role={message.error?"alert":"status"}>{message.text}</span>}
    </div>
  </form>;
}

