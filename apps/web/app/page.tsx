import { Brand } from "../components/ui";
import { dashboardOrigin,platformOrigin } from "../lib/hosts";

export const dynamic="force-dynamic";

export default function Page(){return <main id="main" className="simple home"><Brand/><h1>ClinicOS</h1><p>Choose the workspace you want to open.</p><div className="row"><a className="button primary" href={platformOrigin()}>Platform administration</a><a className="button quiet" href={dashboardOrigin()}>Clinic workspace</a></div></main>;}
