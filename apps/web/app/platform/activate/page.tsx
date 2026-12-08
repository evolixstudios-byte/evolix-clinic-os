import { accountPasswordMax, ownerActivationAvailable, platformOwnerPasswordMin } from "@clinicos/core";
import { ActionForm } from "../../../components/actions";
import { Brand } from "../../../components/ui";

export const metadata = { title: "Activate platform owner" };
export const dynamic = "force-dynamic";

export default function Page() {
  return <main id="main" className="login"><div className="login-inner">
    <section className="login-info"><Brand/><div><p className="overline">Platform administration</p>
      <h1>Set up your account</h1><p>Activate the first ClinicOS platform owner.</p></div>
    </section>
    <section className="login-form">
      <h2>Activate platform owner</h2>
      {ownerActivationAvailable() ? <>
        <p>Enter your email and one-time code, then choose the password you’ll use to sign in.</p>
        <ActionForm action="owner.activate" submit="Activate account" goTo="/sign-in?activated=1" reset>
          <label className="field"><span>Email address</span><input name="email" type="email" autoComplete="username" maxLength={254} required/></label>
          <label className="field"><span>One-time code</span><input name="code" autoComplete="one-time-code" autoCapitalize="characters" spellCheck={false} maxLength={20} required/></label>
          <label className="field"><span>New password</span><input name="password" type="password" autoComplete="new-password" minLength={platformOwnerPasswordMin} maxLength={accountPasswordMax} aria-describedby="password-length" required/></label>
          <p id="password-length">Use at least {platformOwnerPasswordMin} characters. You can use letters only.</p>
          <label className="field"><span>Confirm password</span><input name="confirmation" type="password" autoComplete="new-password" minLength={platformOwnerPasswordMin} maxLength={accountPasswordMax} required/></label>
        </ActionForm>
      </> : <p>There’s no active invitation. Use platform sign-in if your account is already set up.</p>}
      <a href="/sign-in">Back to sign in</a>
    </section>
  </div></main>;
}
