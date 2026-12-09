import type { ReactNode } from "react";
import { Brand } from "./ui";
import { LoginForm } from "./session-forms";

export function AccountAccess({title,children}:{title:string;children:ReactNode}) {
 return <main id="main" className="login account-access"><div className="account-access-inner">
   <Brand/>
   <section className="account-access-card"><h1>{title}</h1>{children}</section>
 </div></main>;
}

export function SignIn({platform=false,invalid=false,activated=false}:{platform?:boolean;invalid?:boolean;activated?:boolean}){
 return <AccountAccess title={platform?"Platform sign in":"Clinic workspace sign in"}>
    {activated&&<p className="notice success" role="status">Account activated. Sign in with your new password.</p>}
    {invalid&&<p className="notice error" role="alert">Check your email and password and try again.</p>}
    <LoginForm/>
  </AccountAccess>;
}
