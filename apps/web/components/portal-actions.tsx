"use client";

import {useEffect,useState,type FormEvent} from "react";
import {useRouter} from "next/navigation";
import {ExternalLink,LockKeyhole} from "lucide-react";

export async function callPortal<T>(slug:string,action:string,data:unknown):Promise<T>{
  const response=await fetch("/api/portal/"+slug,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({action,data})});
  const result=await response.json();
  if(!response.ok)throw new Error(result.error??"The request could not be completed.");
  return result;
}

const errorMessage=(error:unknown)=>error instanceof Error?error.message:"The request could not be completed.";

export function PortalSignIn({slug}:{slug:string}){
  const router=useRouter();
  const [phone,setPhone]=useState("");
  const [code,setCode]=useState("");
  const [challengeId,setChallenge]=useState("");
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  const [notice,setNotice]=useState("");
  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();setBusy(true);setMessage("");setNotice("");
    try{
      if(challengeId){
        await callPortal(slug,"verify",{phone,challengeId,code});
        router.refresh();
      }else{
        const result=await callPortal<{challengeId:string}>(slug,"otp",{phone});
        setChallenge(result.challengeId);
        setNotice("We sent a six-digit code to your mobile number.");
      }
    }catch(error){setMessage(errorMessage(error));}
    finally{setBusy(false);}
  }
  return <form className="action-form" onSubmit={submit}>
    <label className="field"><span>Mobile number with country code</span><input type="tel" autoComplete="tel" placeholder="+91…"
      required value={phone} disabled={!!challengeId||busy} onChange={event=>setPhone(event.target.value)}/></label>
    {challengeId&&<label className="field"><span>Six-digit verification code</span><input required inputMode="numeric" autoComplete="one-time-code"
      pattern="[0-9]{6}" maxLength={6} value={code} onChange={event=>setCode(event.target.value)}/></label>}
    {notice&&<p role="status" className="notice success">{notice}</p>}
    {message&&<p role="alert" className="notice error">{message}</p>}
    <div className="row"><button className="button primary" disabled={busy} type="submit">{busy?"Please wait…":challengeId?"Verify and sign in":"Send sign-in code"}</button>
    {challengeId&&<button className="button quiet" type="button" disabled={busy} onClick={()=>{setChallenge("");setCode("");setNotice("");setMessage("");}}>Change number or resend</button>}</div>
  </form>;
}

export function PortalSignOut({slug}:{slug:string}){
  const router=useRouter();
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  return <><button className="button quiet small" type="button" disabled={busy} onClick={async()=>{
    setBusy(true);setError("");
    try{await callPortal(slug,"signout",{});router.replace("/portal/"+slug);router.refresh();}
    catch(problem){setError(errorMessage(problem));}
    finally{setBusy(false);}
  }}>Sign out</button>{error&&<span role="alert" className="subtext">{error}</span>}</>;
}

export function PatientPayment({slug,invoiceId,returned,pending,enabled}:{slug:string;invoiceId:string;returned:boolean;pending:boolean;enabled:boolean}){
  const router=useRouter();
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState(returned?"Checking your payment with Razorpay…":"");
  const [error,setError]=useState("");
  useEffect(()=>{
    if(!returned||!enabled)return;
    let current=true;
    callPortal<{status:string}>(slug,"payment",{invoiceId,intent:"check"}).then(result=>{
      if(!current)return;
      if(result.status==="paid")router.refresh();
      setMessage(result.status==="paid"?"Payment confirmed.":"Payment confirmation is pending. Check again shortly.");
    }).catch(problem=>{if(current)setError(errorMessage(problem));});
    return()=>{current=false;};
  },[enabled,invoiceId,returned,router,slug]);

  async function pay(intent:"start"|"check"){
    setBusy(true);setMessage("");setError("");
    try{
      const result=await callPortal<{status:string;url?:string}>(slug,"payment",{invoiceId,intent});
      if(result.url){window.location.assign(result.url);return;}
      setMessage(result.status==="paid"?"Payment confirmed.":result.status==="closed"?"The previous checkout is closed. You can start a new payment.":"Payment confirmation is pending. Check again shortly.");
      if(result.status!=="open")router.refresh();
    }catch(problem){setError(errorMessage(problem));}
    finally{setBusy(false);}
  }

  if(!enabled)return <p className="subtext">Online payment is unavailable for this invoice. Contact the clinic to pay.</p>;
  return <div className="action-form">
    <div className="row"><button type="button" className="button primary" disabled={busy} onClick={()=>void pay("start")}>
      <LockKeyhole size={17}/>{busy?"Checking…":pending?"Resume online checkout":"Pay online"}<ExternalLink size={15}/></button>
      {(pending||returned)&&<button type="button" className="button quiet" disabled={busy} onClick={()=>void pay("check")}>Check payment status</button>}</div>
    <p className="subtext">Payment details are entered on Razorpay’s hosted checkout.</p>
    {message&&<p role="status" className="notice success">{message}</p>}{error&&<p role="alert" className="notice error">{error}</p>}
  </div>;
}
