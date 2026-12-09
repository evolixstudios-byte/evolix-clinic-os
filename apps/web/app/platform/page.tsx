import Link from "next/link";
import { ArrowUpRight, Building2, CalendarDays, CircleCheck, LayoutDashboard, Plus, Stethoscope } from "lucide-react";
import { platformDirectory } from "@clinicos/core";
import { packKeys, packs } from "@clinicos/packs";
import { Dialog } from "../../components/actions";
import { ClinicDirectory, CreateClinicForm } from "../../components/platform-clinics";
import { LogoutButton } from "../../components/session-forms";
import { Brand } from "../../components/ui";
import { dashboardOrigin } from "../../lib/hosts";
import { requireActor } from "../../lib/session";
import "./platform.css";

export const metadata = { title: "Platform administration" };

const monthLabel = new Intl.DateTimeFormat("en-IN", { month: "short", timeZone: "UTC" });
const dateLabel = new Intl.DateTimeFormat("en-IN", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });

export default async function Page() {
  const actor = await requireActor();
  if (actor.platformRole !== "platform_owner") return <main id="main" className="simple"><h1>Platform access required</h1><p>Sign in with a platform owner account.</p><a href="/sign-in">Sign in</a></main>;

  const { clinics, plans } = await platformDirectory(actor);
  const domain = process.env.CLINICOS_DOMAIN ?? "localhost";
  const specialties = packKeys.map(key => ({ key, label: key === "general" ? "General practice" : packs[key].name }));
  const now = new Date();
  const lastThirtyDays = now.getTime() - 30 * 86_400_000;
  const stats = [
    { label: "Total clinics", value: clinics.length, icon: Building2 },
    { label: "Active clinics", value: clinics.filter(clinic => clinic.status === "active").length, icon: CircleCheck },
    { label: "Added in last 30 days", value: clinics.filter(clinic => clinic.createdAt.getTime() >= lastThirtyDays).length, icon: CalendarDays },
    { label: "Specialties in use", value: new Set(clinics.map(clinic => clinic.specialty)).size, icon: Stethoscope },
  ];
  const months = Array.from({ length: 6 }, (_, index) => {
    const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 5 + index, 1));
    const end = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 1));
    return { label: monthLabel.format(start), count: clinics.filter(clinic => clinic.createdAt >= start && clinic.createdAt < end).length };
  });
  const scale = Math.max(1, ...months.map(month => month.count));
  const statuses = [
    { key: "active", label: "Active" },
    { key: "trial", label: "Trial" },
    { key: "suspended", label: "Suspended" },
  ];
  const initials = actor.name.trim().split(/\s+/).slice(0, 2).map(word => word[0]).join("").toUpperCase();

  return <div className="platform-shell">
    <aside className="platform-sidebar">
      <Link className="platform-brand" href="/"><Brand/></Link>
      <nav aria-label="Platform administration">
        <a className="platform-nav-current" href="#main"><LayoutDashboard size={18} aria-hidden/> Overview</a>
        <a href="#clinic-directory"><Building2 size={18} aria-hidden/> Clinic directory</a>
      </nav>
      <a className="platform-workspace" href={dashboardOrigin()+"/sign-in"}>Clinic workspace <ArrowUpRight size={16} aria-hidden/></a>
    </aside>
    <header className="platform-topbar">
      <span>Platform administration</span>
      <div className="platform-account"><span aria-hidden className="platform-avatar">{initials}</span><strong>{actor.name}</strong><LogoutButton/></div>
    </header>
    <main className="platform-main" id="main">
      <header className="platform-heading">
        <div><time dateTime={now.toISOString().slice(0, 10)}>{dateLabel.format(now)}</time><h1>Clinic overview</h1></div>
        <Dialog drawer trigger="Create clinic" title="Create a clinic" icon={<Plus size={17} aria-hidden/>}>
          <CreateClinicForm plans={plans} packs={specialties} domain={domain}/>
        </Dialog>
      </header>
      <section className="platform-stats" aria-label="Clinic metrics">
        {stats.map(({ label, value, icon: Icon }) => <article className="platform-card platform-stat" key={label}>
          <span>{label}</span><Icon size={18} aria-hidden/><strong>{value.toLocaleString("en-IN")}</strong>
        </article>)}
      </section>
      <div className="platform-insights">
        <section className="platform-card platform-chart" aria-labelledby="platform-registrations">
          <div><h2 id="platform-registrations">Clinic registrations</h2><p>Clinics created each month</p></div>
          <ul className="platform-bars">{months.map(({ label, count }) => <li key={label} aria-label={label + ": " + count}>
            <div className="platform-bar-track" aria-hidden><span className="platform-bar-fill" style={{ height: (count / scale) * 100 + "%" }}><b>{count || ""}</b></span></div>
            <span aria-hidden>{label}</span>
          </li>)}</ul>
        </section>
        <section className="platform-card platform-chart" aria-labelledby="platform-statuses">
          <div><h2 id="platform-statuses">Clinic status</h2><p>Current status across the platform</p></div>
          <ul className="platform-status-list">{statuses.map(({ key, label }) => {
            const count = clinics.filter(clinic => clinic.status === key).length;
            return <li key={key} data-status={key}>
              <span>{label}</span><strong>{count}</strong>
              <div aria-hidden className="platform-status-track"><span style={{width:(clinics.length ? 100 * count / clinics.length : 0)+"%"}}/></div>
            </li>;
          })}</ul>
        </section>
      </div>
      <ClinicDirectory clinics={clinics.map(clinic => ({ ...clinic, specialty: specialties.find(item => item.key === clinic.specialty)?.label ?? clinic.specialty }))} domain={domain}/>
    </main>
  </div>;
}
