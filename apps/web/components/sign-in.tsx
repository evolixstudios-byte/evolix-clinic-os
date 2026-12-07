import { Brand } from "./ui";
import { LoginForm } from "./session-forms";

export function SignIn({platform=false,invalid=false,activated=false}:{platform?:boolean;invalid?:boolean;activated?:boolean}){
 return <main id="main" className="login"><div className="login-inner">
  <section className="login-info"><Brand/><div><p className="overline">{platform?"Platform administration":"Clinic workspace"}</p>
   <h1>{platform?"Every clinic, one platform.":"Your clinic, in one place."}</h1><p>{platform?"Provision clinics and manage their workspace access.":"Manage the day’s appointments, patients and clinic operations."}</p></div>
  </section>
  <section className="login-form"><h2>Sign in</h2><p>Use the email and password for your account.</p>
    {activated&&<p className="notice success" role="status">Account activated. Sign in with your new password.</p>}
    {invalid&&<p className="notice error" role="alert">Check your email and password and try again.</p>}
    <LoginForm/>
  </section></div></main>;
}
