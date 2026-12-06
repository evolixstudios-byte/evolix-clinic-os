"use strict";

const root = document.querySelector("#platform-root");
const statusArea = document.querySelector("#platform-status");
const escapeHTML = (value) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
let platformSession,
  clinics = [],
  auditEvents = [],
  notification,
  onboarding = location.hash === "#onboarding",
  search = "",
  stateFilter = "All statuses",
  handoff = null;

async function platformAPI(path, body) {
  const r = await fetch(
    "/admin/api" + path,
    body === undefined
      ? undefined
      : {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        },
  );
  const data = await r.json();
  if (!r.ok) throw Error(data.error || "Request failed.");
  return data;
}
function message(value) {
  statusArea.textContent = value;
  clearTimeout(notification);
  notification = setTimeout(() => (statusArea.textContent = ""), 5500);
}
function input(name, label, attrs = "") {
  return `<div class="field"><label for="platform-${name}">${label}</label><input id="platform-${name}" name="${name}" required ${attrs}></div>`;
}
function layout(main) {
  const signedIn = !!platformSession?.user;
  const nav = signedIn ? `<aside class="platform-sidebar"><div class="platform-id"><span class="platform-mark">E</span><div><strong>Evolix Clinic OS</strong><small>Platform administration</small></div></div><nav aria-label="Platform navigation"><a href="#directory" ${!onboarding ? 'aria-current="page"' : ""}>Clinic directory</a><a href="#onboarding" ${onboarding ? 'aria-current="page"' : ""}>Create clinic</a><a href="/subscribe/">Clinic subscriptions</a></nav><div class="platform-user"><strong>${escapeHTML(platformSession.user.name)}</strong><small>Super-admin</small></div></aside>` : "";
  return `<div class="platform-frame ${signedIn ? "platform-console" : ""}">${nav}<div class="platform-workspace"><header class="platform-header"><a href="/admin/" class="platform-brand">${signedIn ? "Platform administration" : "Evolix Clinic OS"}</a>${signedIn ? '<button class="btn outline" data-action="logout">Sign out</button>' : ""}</header>${main}</div></div>`;
}
const clinicStatus = (clinic) => clinic.active ? clinic.hasOwner ? "Active" : "Awaiting owner" : "Suspended";
function renderPlatform() {
  if (!platformSession.user) {
    const setup = platformSession.setupRequired;
    root.innerHTML = layout(
      `<main class="panel platform-login"><h1>${setup ? "Create the super-admin account" : "Super-admin sign in"}</h1><p>${setup ? "This account manages clinic onboarding and access." : "Manage clinic workspaces and owner onboarding."}</p><form data-form="${setup ? "setup" : "login"}">${setup ? input("name", "Your name", 'autocomplete="name" maxlength="100"') : ""}${input("username", "Username", 'autocomplete="username" minlength="3" maxlength="50"')}${input("password", "Password", `type="password" autocomplete="${setup ? "new-password" : "current-password"}" maxlength="128" ${setup ? 'minlength="10"' : ""}`)}${setup && platformSession.setupTokenRequired ? input("setupToken", "Server setup token", 'type="password" autocomplete="off"') : ""}<p class="platform-error" role="alert"></p><button class="btn full-button">${setup ? "Create super-admin" : "Sign in"}</button></form></main>`,
    );
    return;
  }
  if (onboarding) {
    root.innerHTML = layout(renderOnboarding());
    return;
  }
  const counts = [["Total clinics", clinics.length], ["Active clinics", clinics.filter((c) => c.active && c.hasOwner).length], ["Awaiting owner", clinics.filter((c) => c.active && !c.hasOwner).length]];
  root.innerHTML = layout(`<main class="platform-main platform-directory"><div class="platform-heading"><div><h1>Platform dashboard &amp; clinic directory</h1><p>Provision clinics and manage owner access.</p></div><a class="btn" href="#onboarding">Create clinic</a></div>
    <section class="platform-stats" aria-label="Platform totals">${counts.map(([label, count]) => `<div class="platform-stat">${label}<b class="num">${count}</b></div>`).join("")}</section>
    <section class="panel"><div class="panelhead"><h2>Clinic directory</h2></div><div class="platform-filter"><div class="field"><label for="platform-search">Search clinics</label><input type="search" id="platform-search" value="${escapeHTML(search)}" placeholder="Search by clinic name or slug"></div><div class="field"><label for="platform-status-filter">Status</label><select id="platform-status-filter">${["All statuses", "Active", "Awaiting owner", "Suspended"].map((item) => `<option ${item === stateFilter ? "selected" : ""}>${item}</option>`).join("")}</select></div></div>
      <div class="tablewrap"><table><thead><tr>${["Clinic", "Status", "Staff", "Actions"].map((title) => `<th scope="col">${title}</th>`).join("")}</tr></thead><tbody id="clinic-directory-rows"></tbody></table></div><p id="directory-result-count" class="platform-result-count" role="status"></p></section>
    <section class="panel"><div class="panelhead"><h2>Recent platform audit history</h2></div><div class="tablewrap"><table><thead><tr><th scope="col">Time (IST)</th><th scope="col">Actor</th><th scope="col">Action</th></tr></thead><tbody>${auditEvents.map((e) => `<tr><td class="num">${escapeHTML(new Date(e.at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" }))}</td><td>${escapeHTML(e.actor)}</td><td>${escapeHTML(e.event)}</td></tr>`).join("") || '<tr><td colspan="3" class="empty">No platform activity yet.</td></tr>'}</tbody></table></div></section></main>`);
  renderDirectoryRows();
}
function renderDirectoryRows() {
  const rows = document.querySelector("#clinic-directory-rows");
  if (!rows) return;
  const term = search.trim().toLowerCase();
  const matching = clinics.filter((c) => (c.name.toLowerCase().includes(term) || c.slug.includes(term)) && (stateFilter === "All statuses" || clinicStatus(c) === stateFilter));
  rows.innerHTML = matching.map(clinicRow).join("") || '<tr><td colspan="4" class="empty">No matching clinics.</td></tr>';
  document.querySelector("#directory-result-count").textContent = matching.length + " of " + clinics.length + " clinics";
}
function clinicRow(c) {
  const slug = escapeHTML(c.slug);
  const url = escapeHTML(c.url);
  const statusLabel = clinicStatus(c);
  const tone = statusLabel === "Active" ? "success" : statusLabel === "Awaiting owner" ? "warning" : "";
  return `<tr><td><strong>${escapeHTML(c.name)}</strong><small class="cell-note">${slug}${c.subscription ? " · " + (c.subscription.active ? "Paid subscription" : "Subscription expired") : ""}</small></td><td><span class="workspace-tag ${tone}">${statusLabel}</span></td><td class="num">${c.activeStaff}</td><td><div class="actions">${c.active ? `<a class="btn outline sm" href="${url}">Patient website</a>` : ""}${c.active && c.hasOwner ? `<a class="btn outline sm" href="${url}#roles">Staff sign in</a>` : ""}${c.active && !c.hasOwner ? `<button class="btn outline sm" data-action="token" data-clinic="${slug}">Generate owner setup code</button>` : ""}<button class="btn ghost sm" data-action="toggle" data-clinic="${slug}">${c.active ? "Suspend" : "Reactivate"}</button></div></td></tr>`;
}
function renderOnboarding() {
  const clinic = handoff && clinics.find((item) => item.url === handoff.url);
  const form = `<section class="panel"><div class="panelhead"><h2>Clinic details</h2></div><form class="panelbody stack" data-form="clinic">${input("name", "Clinic name", 'maxlength="120" autocomplete="organization"')}${input("slug", "Clinic web address", 'maxlength="45" minlength="3" placeholder="lotus-family-clinic" pattern="[a-z0-9]+(-[a-z0-9]+)*"')}<p class="muted">Use lowercase letters, numbers and hyphens.</p><div class="platform-error" role="alert"></div><button class="btn">Create clinic &amp; generate code</button></form></section>`;
  const result = handoff ? `<section class="panel"><div class="panelhead"><h2>${escapeHTML(clinic?.name || "Clinic")} owner setup</h2><span class="workspace-tag success">Ready to hand off</span></div><div class="panelbody stack"><p>Share this single-use code privately with the clinic owner.</p><code class="platform-code">${escapeHTML(handoff.setupToken)}</code><div class="actions"><button class="btn outline" type="button" data-action="copy-code">Copy handoff</button><a class="btn" href="${escapeHTML(handoff.url.split("#")[0] + "#roles")}" target="_blank" rel="noopener">Open owner setup</a></div>${clinic?.active && !clinic.hasOwner ? `<div class="actions"><button class="btn ghost" data-action="token" data-clinic="${escapeHTML(clinic.slug)}">Regenerate code</button><button class="btn ghost" data-action="toggle" data-clinic="${escapeHTML(clinic.slug)}">Suspend clinic</button></div>` : ""}</div></section>` : '<section class="panel"><div class="panelhead"><h2>Owner handoff</h2></div><p class="panelbody muted">Create the clinic to issue its one-time setup code.</p></section>';
  return `<main class="platform-main platform-onboarding"><div class="platform-heading"><div><h1>Create clinic &amp; owner handoff</h1><p>Give the owner a secure way to set up their clinic workspace.</p></div><a class="btn outline" href="#directory">Back to directory</a></div><div class="platform-onboarding-grid">${form}${result}</div></main>`;
}
async function sync() {
  platformSession = await platformAPI("/status");
  if (platformSession.user)
    [clinics, auditEvents] = await Promise.all([
      platformAPI("/clinics"),
      platformAPI("/audit"),
    ]);
  renderPlatform();
}
function showSetupToken(data) {
  handoff = data;
  if (onboarding) renderPlatform();
  else location.hash = "onboarding";
}
document.addEventListener("click", async (event) => {
  const control = event.target.closest("[data-action]");
  if (!control) return;
  const action = control.dataset.action,
    clinic = clinics.find((c) => c.slug === control.dataset.clinic);
  try {
    if (action === "logout") {
      await platformAPI("/logout", {});
      handoff = null;
      await sync();
    }
    if (action === "token" && clinic) {
      if (handoff && handoff.url === clinic.url && !confirm("Generate a new owner setup code? The old code will stop working.")) return;
      const data = await platformAPI(
        "/clinics/" + clinic.slug + "/setup-token",
        {},
      );
      await sync();
      showSetupToken(data);
    }
    if (action === "toggle" && clinic) {
      if (
        clinic.active &&
        !confirm(
          "Suspend " +
            clinic.name +
            "? Its users will be signed out and patients will lose access until you reactivate it.",
        )
      )
        return;
      await platformAPI("/clinics/" + clinic.slug + "/status", {
        active: !clinic.active,
      });
      if (handoff?.url === clinic.url) handoff = null;
      await sync();
      message(clinic.active ? "Clinic suspended." : "Clinic reactivated.");
    }
    if (action === "copy-code" && handoff) {
      await navigator.clipboard.writeText(
        "Owner setup: " + handoff.url.split("#")[0] + "#roles\nSetup code: " + handoff.setupToken,
      );
      message("Owner handoff copied.");
    }
  } catch (error) {
    message(error.message);
  }
});
document.addEventListener("submit", async (event) => {
  if (!event.target.matches("[data-form]")) return;
  event.preventDefault();
  const form = event.target,
    error = form.querySelector(".platform-error"),
    submit = form.querySelector("button");
  submit.disabled = true;
  error.textContent = "";
  try {
    const d = Object.fromEntries(new FormData(form));
    if (form.dataset.form === "clinic") {
      const data = await platformAPI("/clinics", d);
      await sync();
      showSetupToken(data);
    } else {
      await platformAPI("/" + form.dataset.form, d);
      await sync();
    }
  } catch (cause) {
    error.textContent = cause.message;
    submit.disabled = false;
  }
});
window.addEventListener("hashchange", () => {
  onboarding = location.hash === "#onboarding";
  if (!onboarding) handoff = null;
  if (platformSession) renderPlatform();
});
root.addEventListener("input", (event) => {
  if (event.target.id !== "platform-search") return;
  search = event.target.value;
  renderDirectoryRows();
});
root.addEventListener("change", (event) => {
  if (event.target.id !== "platform-status-filter") return;
  stateFilter = event.target.value;
  renderDirectoryRows();
});
sync().catch((error) => {
  root.textContent = error.message;
});
