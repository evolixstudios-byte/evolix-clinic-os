"use client";

import { useState,type FormEvent } from "react";
import { signIn as authenticate,signOut } from "next-auth/react";

export function LoginForm(){
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    const form=event.currentTarget;
    const data=new FormData(form);
    setBusy(true);setError("");
    try{
      const result=await authenticate("credentials",{email:String(data.get("email")),password:String(data.get("password")),redirect:false,redirectTo:window.location.origin+"/"});
      if(!result?.ok||result.error){setError("Check your email and password and try again.");return;}
      window.location.assign(window.location.origin+"/");
    }catch{setError("Sign-in is unavailable. Try again.");}
    finally{
      const password=form.elements.namedItem("password");
      if(password instanceof HTMLInputElement)password.value="";
      setBusy(false);
    }
  }
  return <form method="post" onSubmit={submit} className="action-form">
    <label className="field"><span>Email address</span><input name="email" type="email" autoComplete="username" required/></label>
    <label className="field"><span>Password</span><input name="password" type="password" autoComplete="current-password" required/></label>
    <button className="button primary" disabled={busy}>{busy?"Signing in…":"Sign in"}</button>
    {error&&<p className="notice error" role="alert">{error}</p>}
  </form>;
}
export function LogoutButton(){
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState(false);
  async function logout(){
    setBusy(true);
    try{await signOut({redirect:false,redirectTo:window.location.origin+"/sign-in"});window.location.assign(window.location.origin+"/sign-in");}
    catch{setError(true);setBusy(false);}
  }
  return <span><button className="button quiet small" type="button" onClick={logout} disabled={busy}>{busy?"Signing out…":"Sign out"}</button>{error&&<span role="alert">Sign-out failed.</span>}</span>;
}

