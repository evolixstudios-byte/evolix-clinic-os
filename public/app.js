"use strict";

let state = {
  settings: {},
  patients: [],
  visits: [],
  stock: [],
  history: [],
  messages: [],
  events: [],
  announcement: null,
};
const clinicBase =
  location.pathname.match(/^\/c\/[a-z0-9-]+(?=\/|$)/)?.[0] || "";
let walkthroughEnabled = false;
let role = "",
  currentUser = null,
  setupRequired = false,
  setupTokenRequired = false,
  deploymentInfo = null,
  websiteInfo = null,
  websiteManagement = false,
  staffList = [],
  connected = true,
  lastSync = new Date(),
  busy = false,
  lastFocus;
const publicRoutes = [
  "roles",
  "website",
  "clinicians",
  "book",
  "tour",
  "privacy",
  "portal",
  "kiosk",
  "tv",
  "patientchat",
];
const pages = {
  overview,
  calendar,
  queue: queuePage,
  patients,
  doctor,
  pharmacy,
  lab,
  billing,
  messages,
  reports,
  settings,
  schedule,
  nursing,
  finance,
  staff,
  automation,
  control,
  results,
  cliniciansAdmin,
  websiteAdmin,
  journey: patientJourney,
  accessDenied: visitAccessDenied,
};

async function api(path, body, method = "POST") {
  const response = await fetch(clinicBase + "/api" + path, {
    method: body === undefined ? "GET" : method,
    credentials: "same-origin",
    ...(body === undefined
      ? {}
      : {
          headers: {
            "Content-Type": "application/json",
            ...(path === "/setup" && body.setupToken
              ? { "X-Setup-Token": body.setupToken }
              : {}),
          },
          body: JSON.stringify(body),
        }),
  });
  const data = await response.json();
  if (!response.ok) {
    if (response.status === 401 && currentUser) {
      currentUser = null;
      role = "";
      await refresh();
      go("roles");
    }
    throw new Error(data.error || "Unable to complete this request.");
  }
  return data;
}
function canRoute(r) {
  if (state.settings.preview) return ["website", "clinicians", "book", "privacy"].includes(r);
  if (r === "roles" && state.settings.staffUrl) return false;
  if (r === "tour" && !walkthroughEnabled) return false;
  if (r === "accessDenied") return role === "reception" || role === "accounts";
  if (r === "journey")
    return [
      "reception",
      "doctor",
      "nurse",
      "pharmacy",
      "lab",
      "accounts",
    ].includes(role);
  return publicRoutes.includes(r) || !!ROLES[role]?.routes.includes(r);
}
function canAct(name, args = []) {
  if (name === "bookClinician") return ["website", "clinicians"].includes(route);
  if (name === "bookingDay" || name === "copyBooking") return ["website", "book"].includes(route);
  if (["verifyWebsiteDomain", "removeWebsiteDomain", "copyWebsiteAddress"].includes(name))
    return role === "owner" && route === "websiteAdmin";
  if (["portalClose", "portalPrint"].includes(name)) return route === "portal";
  if (["kioskPrint", "kioskReset"].includes(name)) return route === "kiosk";
  if (name.startsWith("tour") || name === "bookAnother") return true;
  if (["close", "scroll"].includes(name)) return true;
  if (name === "refresh") return !!currentUser;
  if (["logout", "password"].includes(name)) return !!currentUser;
  if (["staffAdd", "staffToggle", "staffPassword"].includes(name))
    return role === "owner";
  if (name === "go") return canRoute(args[0]);
  if (name === "open") return publicRoutes.includes(args[0]);
  if (name === "goVisit")
    return ["reception", "accounts"].includes(role) && ["billing", "journey"].includes(args[1]);
  if (name === "menu") return !!role;
  if (route === "tv") return ["enableAudio", "fullscreen"].includes(name);
  if (route === "patientchat") return ["chatReset", "speakChat"].includes(name);
  return (
    !publicRoutes.includes(route) &&
    (ROLES[role]?.acts || "").split(" ").includes(name)
  );
}
function canForm(name) {
  if (name === "deskSearch") return role === "reception" && ["overview", "accessDenied"].includes(route);
  if (name === "websiteDomain") return role === "owner" && route === "websiteAdmin";
  if (name === "portalAccess") return route === "portal";
  if (name === "kioskCheckin") return route === "kiosk";
  if (name === "arrival") return role === "reception";
  if (route === "roles" && !currentUser)
    return name === (setupRequired ? "setup" : "login");
  if (name === "password") return !!currentUser;
  if (["staff", "staffPassword"].includes(name)) return role === "owner";
  if (["website", "book"].includes(route)) return name === "websiteBook";
  if (route === "patientchat") return name === "chat";
  return (
    !publicRoutes.includes(route) &&
    (ROLES[role]?.forms || "").split(" ").includes(name)
  );
}
function rolePicker() {
  const setup = setupRequired;
  return `<div class="role-picker"><aside class="role-intro">${logo()}<div><h1>${E(state.settings.clinic || "Evolix Clinic")}</h1><p>Staff workspace</p></div></aside><main class="role-main auth-main"><h2>${currentUser ? "Welcome back, " + E(currentUser.name) + "." : setup ? "Let’s set up your clinic." : "Sign in to your workspace."}</h2><p class="muted auth-subtitle">${setup ? "Create your owner account. You can add your team after signing in." : "Your account opens the workspace assigned to your role."}</p>${currentUser ? `<div class="actions">${link(ROLES[role].home, "Open " + ROLES[role].name + " workspace", "accent")}${act("logout", [], "Sign out")}</div>` : `<form data-form="${setup ? "setup" : "login"}" class="stack auth-form">${setup ? field("name", "Your full name", "", "text", { required: true }) : ""}${setup && setupTokenRequired ? field("setupToken", "Server setup token", "", "password", { required: true }) : ""}<div class="field"><label for="login_username">Username</label><input id="login_username" name="username" autocomplete="username" required minlength="3" maxlength="50" placeholder="${setup ? "Choose a username" : "Your username"}"></div><div class="field"><label for="login_password">Password</label><input id="login_password" name="password" type="password" autocomplete="${setup ? "new-password" : "current-password"}" ${setup ? 'minlength="10"' : ""} maxlength="128" required placeholder="${setup ? "At least 10 characters" : "Your password"}"></div>${setup && walkthroughEnabled ? `<label class="check"><input type="checkbox" name="demo"> Start with fictional sample records for a walkthrough</label>` : ""}<div class="form-error" role="alert" tabindex="-1" hidden></div><button class="btn accent" type="submit">${setup ? "Create clinic account" : "Sign in"}</button></form>`}<div class="auth-footer"><span class="role-kicker">Patient services</span><div class="actions">${link("website", "Clinic website", "outline", "globe")}${link("patientchat", "Guided booking", "outline", "message")}${link("tv", "Waiting room", "outline", "monitor")}</div></div></main></div>`;
}
function mobileWorkspaceNav(r, entries) {
  const shortcuts = {
    reception: [["overview", "Desk"], ["calendar", "Bookings"], ["queue", "Queue"], ["billing", "Billing"]],
    doctor: [["doctor", "Consult"], ["results", "Results"], ["schedule", "Schedule"]],
    nurse: [["nursing", "Assessments"]],
    pharmacy: [["pharmacy", "Dispensing"]],
    lab: [["lab", "Investigations"]],
    accounts: [["finance", "Finance"], ["billing", "Billing"], ["reports", "Reports"]],
    owner: [["overview", "Overview"], ["staff", "Staff"], ["reports", "Reports"]],
    evolix: [["control", "System health"]],
  };
  return `<nav class="mobile-dock staff-dock" aria-label="Staff shortcuts">${shortcuts[role]
    .filter(([id]) => r.routes.includes(id))
    .map(([id, label]) => `<button type="button" data-act="go" data-args='["${id}"]' ${route === id ? 'aria-current="page"' : ""}>${I(entries[id][0])}<span>${label}</span></button>`)
    .join("")}<button type="button" data-act="menu" aria-controls="side" aria-expanded="false">${I("menu")}<span>Menu</span></button></nav>`;
}
function shell(content) {
  const r = ROLES[role];
  const entries = {
    overview: [
      role === "reception" ? "users" : "dashboard",
      role === "reception" ? "Reception desk" : "Dashboard",
    ],
    calendar: ["calendar", "Appointments"],
    queue: ["queue", "Live queue"],
    patients: ["users", role === "reception" ? "Patients" : "Patient records"],
    doctor: ["doctor", "Consultation"],
    schedule: ["calendar", "My schedule"],
    nursing: ["heart", "Assessment queue"],
    pharmacy: ["pill", "Dispensing & inventory"],
    lab: ["lab", "Investigations"],
    billing: ["receipt", "Billing & checkout"],
    messages: ["message", "Notification log"],
    finance: ["money", "Finance overview"],
    reports: ["chart", "Reports"],
    staff: ["users", "Staff directory"],
    settings: ["settings", "Clinic settings"],
    automation: ["message", "Channel activity"],
    control: ["shield", "System health"],
    results: ["lab", "Results to review"],
    cliniciansAdmin: ["calendar", "Doctors & modules"],
    websiteAdmin: ["globe", "Website settings"],
    journey: ["users", "Visit journey"],
  };
  const clinic = state.settings.clinic || "Clinic workspace";
  const section = { owner: "Owner & admin", reception: "Front desk", doctor: "Clinical", accounts: "Billing" }[role] || r.name;
  const date = dateLabel(today());
  const utility = route === "billing" && billingEncounters().length
    ? `<div class="staff-search billing-search">${I("search")}${selectVisit(billingEncounters(), "Select an encounter")}</div>`
    : role === "reception" && route === "overview"
      ? `<form class="staff-search" data-form="deskSearch" role="search">${I("search")}<input type="search" name="query" aria-label="Find a patient or booking" placeholder="Search name, phone, patient ID, booking" required></form>`
      : role === "owner" ? act("refresh", [], "Refresh", "outline sm desktop-utility", "refresh") : "";
  return `<div class="app" data-role="${E(role)}" data-page="${E(route)}">
    <aside class="sidebar" id="side">
      <div class="staff-brand-block"><div class="workspace-brand"><span class="mark" aria-hidden="true">E</span><div><strong>Evolix Clinic OS</strong><small>${E(clinic)}</small></div></div>
      <div class="staff-tenant"><span>Tenant: ${E(clinic)}</span><span>${E(role === "doctor" ? "Room " + (V(selected)?.room || state.settings.room) : "Active")}</span></div></div>
      <button type="button" class="btn ghost icononly sidebar-close" aria-label="Close workspace menu" data-act="menu">${I("close")}</button>
      <div class="workspace-label">${E(section)}</div>
      <nav class="nav" aria-label="Workspace">${r.routes.map((n) => `<button ${route === n ? 'aria-current="page"' : ""} class="${route === n ? "active" : ""}" data-act="go" data-args='["${n}"]'>${I(entries[n][0])}${entries[n][1]}${n === "queue" ? `<span class="count">${queue().length}</span>` : ""}</button>`).join("")}</nav>
      <div class="nav-caption">Patient services</div><nav class="nav" aria-label="Patient services"><button data-act="open" data-args='["website"]'>${I("globe")} Clinic website</button><button data-act="open" data-args='["tv"]'>${I("monitor")} Waiting room display</button></nav>
      <div class="sidefoot"><strong>${E(currentUser.name)}</strong><small>${E(r.name)} · ${E(clinic)}</small><div class="actions">${act("password", [], "Password", "outline sm")}${act("logout", [], "Sign out", "outline sm")}</div></div>
    </aside>
    <main class="main"><header class="topbar"><div class="crumb"><button aria-label="Toggle navigation" aria-controls="side" aria-expanded="false" class="btn ghost icononly menu-toggle" data-act="menu">${I("menu")}</button><div class="staff-context"><strong>${E(clinic)}</strong><span class="staff-context-date num"><span class="desktop-date">·</span> <span class="mobile-role">${role === "owner" ? "Owner" : E(r.name)} · </span>${date}<span class="desktop-date"> · Asia/Kolkata</span></span></div></div><div class="topactions">${utility}<span class="connection ${connected ? "" : "offline"}" role="status">${I("synced")}${connected ? 'Synced<span class="sync-time"> ' + E(clinicTime(lastSync)) + ' IST</span>' : "Connection interrupted"}</span></div></header><div class="content">${content}</div></main>${mobileWorkspaceNav(r, entries)}</div>`;
}
function settings() {
  const s = state.settings,
    d = deploymentInfo || {};
  const checks = [
    [
      "Deployment mode",
      d.production ? "Production configuration" : "Local development",
    ],
    ["HTTPS origin", d.https ? "Configured" : "Configure before deployment"],
    [
      "Owner setup protection",
      d.bootstrapProtected ? "Setup token required" : "Local setup only",
    ],
    [
      "Encrypted backups",
      d.encryptedBackups
        ? "Enabled · every six hours"
        : "Set BACKUP_KEY to enable",
    ],
    [
      "Last successful backup",
      d.lastBackup
        ? new Date(d.lastBackup).toLocaleString("en-IN")
        : "No scheduled backup yet",
    ],
  ];
  return (
    head(
      "Clinic settings",
      "Configure the details patients see and the way appointments are scheduled.",
      "",
      "ADMINISTRATION",
    ) +
    `<div class="gridEqual">${panel("Clinic & scheduling", "Changes to charges apply to future bookings", `<form class="panelbody stack" data-form="settings"><div class="formgrid">${field("clinic", "Clinic name", s.clinic, "text", { required: true })}${field("doctor", "Clinician name", s.doctor, "text", { required: true })}${field("phone", "Clinic mobile number", s.phone || "", "tel", { pattern: "[0-9]{10}" })}${field("room", "Consultation room", s.room, "text", { required: true })}${field("address", "Clinic address", s.address || "", "textarea", { full: true })}${field("fee", "Consultation fee (₹)", s.fee, "number", { min: 0, step: ".01", required: true })}${field("slotMinutes", "Appointment interval (minutes)", s.slotMinutes || 30, "select", { values: [15, 20, 30, 60] })}${field("opens", "First appointment", s.opens || "09:00", "time", { required: true })}${field("closes", "Closing time", s.closes || "18:00", "time", { required: true })}${field("language", "Announcement language", s.language, "select", { values: ["en-IN", "hi-IN"] })}</div><div class="form-error" role="alert" hidden></div><button class="btn">Save clinic settings</button></form>`)}<div class="stack">${panel("Deployment & backup status", "Live configuration checks", `<div class="panelbody">${checks.map(([title, value]) => `<div class="security-check">${I("shield")}<div><strong>${E(title)}</strong><small>${E(value)}</small></div></div>`).join("")}<p class="summary-note">Configure production secrets on your server. Keep encrypted backup copies outside the clinic server and test restoration before launch.</p></div>`)}${panel("Connected services", "Payment and communication delivery", `<div class="panelbody"><p class="summary-note" style="margin-top:0">Payment capture is recorded by staff. WhatsApp ${d.whatsapp ? "is configured" : "requires Meta credentials"}. Telephone reception ${d.voice ? "is configured" : "requires Twilio credentials"}.</p></div>`)}</div></div>`
  );
}
function staff() {
  return head("Staff & access", "Create individual accounts and assign a workspace.") + staffDirectory();
}
function staffDirectory() {
  return (
    panel(
      "Staff directory",
      state.settings.clinic,
      table(
        ["Name", "Username", "Role", "Status", "Actions"],
        staffList.map((u) => [
          E(u.name),
          E(u.username),
          E(ROLES[u.role].name),
          status(u.active ? "active" : "disabled"),
          act("staffPassword", [u.id], "Reset password", "outline sm") +
            (u.id !== currentUser.id
              ? act(
                  "staffToggle",
                  [u.id, !u.active],
                  u.active ? "Disable" : "Enable",
                  "ghost sm",
                )
              : "<small> Your account</small>"),
        ]),
      ), act("staffAdd", [], "Add staff member", "accent", "plus"),
    ) +
    `<div class="notice" style="margin-top:18px">Permissions are checked on the server. Create a separate account for each member of your team.</div>`
  );
}
function automation() {
  return (
    head(
      "Channel activity",
      "Bookings received through the clinic and website.",
    ) +
    `<div class="kpis">${["Reception", "Website", "WhatsApp", "AI call"].map((source) => kpi(source, state.visits.filter((v) => v.source === source).length, "Recorded booking source", "calendar")).join("")}</div>` +
    panel(
      "Delivery connections",
      "External messaging is not configured",
      `<div class="panelbody"><p class="muted">Website bookings are saved directly to the clinic calendar. WhatsApp, SMS and phone automation require a delivery provider before messages or calls can be sent.</p></div>`,
    )
  );
}
function control() {
  return (
    head("System health", "Application and storage status.") +
    `<div class="kpis">${kpi("Application", "Running", "Evolix Clinic 1.0", "monitor")}${kpi("Database", "SQLite", "Persistent storage", "shield")}${kpi("Access", "Protected", "Server-checked staff permissions", "users")}</div>` +
    panel(
      "Recent system activity",
      "No patient records are exposed in this workspace",
      table(
        ["Event", "Staff", "Time"],
        state.events.map((e) => [
          E(e.text),
          E(e.actor),
          E(new Date(e.at).toLocaleString("en-IN")),
        ]),
      ),
    )
  );
}
function assistant() {
  if (!chatLines.length)
    chatLines = [
      {
        text:
          "Welcome to " +
          state.settings.clinic +
          ". I can guide you through booking an appointment. What is the patient’s full name?",
      },
    ];
  return (
    head(
      "Book with a little guidance.",
      "A step-by-step booking assistant. For urgent care, contact your clinic directly.",
      "",
      "PATIENT SERVICES",
    ) +
    panel(
      "Appointment assistant",
      "Guided questions · no medical advice",
      `<div class="panelbody stack"><div class="chat" id="chatlog" aria-live="polite">${chatLines.map((l) => `<div class="bubble ${l.user ? "user" : ""}">${E(l.text)}</div>`).join("")}</div>${chatStage < 5 ? `<form class="flexline" data-form="chat"><div class="field grow"><label for="chatreply">${["Full name", "Mobile number", "Age in years", "Date (YYYY-MM-DD)", "Time (HH:MM)"][chatStage]}</label><input id="chatreply" name="reply" autocomplete="off" required></div>${chatStage === 0 ? `<label class="check"><input type="checkbox" name="privacyAccepted" required><span>I agree to the clinic using these details for this appointment. <a href="#privacy">Privacy notice</a></span></label>` : ""}<button class="btn accent">Send</button><div class="form-error" role="alert" hidden></div></form>` : ""}<div class="actions">${act("chatReset", [], "Start again", "outline", "refresh")}${act("speakChat", [], "Read last message", "outline", "volume")}</div></div>`,
    )
  );
}
function render() {
  if (state.settings.clinic) document.title = state.settings.clinic;
  if (!canRoute(route)) route = role ? ROLES[role].home : "roles";
  $("root").innerHTML =
    route === "clinicians"
      ? publicClinicians()
      : route === "portal"
      ? portal()
      : route === "kiosk"
        ? kiosk()
        : route === "book"
          ? bookingPage()
          : route === "tour"
            ? tour()
            : route === "privacy"
              ? privacyPage()
              : route === "roles"
                ? rolePicker()
                : route === "tv"
                  ? tv()
                  : route === "website"
                    ? website()
                    : route === "patientchat"
                      ? state.settings.portrait
                        ? `<main class="${patientWebsiteClass()}">${publicNav()}<div class="patient-page">${assistant()}</div>${publicFooter()}</main>`
                        : `<main class="public-assistant"><div class="between">${logo()}${link("website", "Clinic website")}<a class="btn outline" href="${E(state.settings.staffUrl || "#roles")}">Staff sign in</a></div>${assistant()}${publicDock()}</main>`
                      : shell((pages[route] || overview)());
  if ($("chatlog")) $("chatlog").scrollTop = $("chatlog").scrollHeight;
  afterExperienceRender();
}
function modal(title, body, formName = "", id = "", button = "Save") {
  lastFocus = document.activeElement;
  $("modal").innerHTML =
    `<div class="dialogwrap"><section class="dialog" role="dialog" aria-modal="true" aria-label="${E(title)}"><div class="panelhead"><h2>${E(title)}</h2><button aria-label="Close dialog" class="btn ghost icononly" data-act="close">${I("close")}</button></div>${formName ? `<form data-form="${E(formName)}" data-id="${E(id)}"><div class="panelbody stack">${body}<div class="form-error" role="alert" tabindex="-1" hidden></div></div><div class="dialogfoot"><button type="button" class="btn outline" data-act="close">Cancel</button><button class="btn accent" type="submit">${E(button)}</button></div></form>` : `<div class="panelbody">${body}</div>`}</section></div>`;
  $("root").inert = true;
  (
    $("modal").querySelector("input,select,textarea") ||
    $("modal").querySelector("button")
  )?.focus();
}
function close() {
  $("modal").innerHTML = "";
  $("root").inert = false;
  if (lastFocus?.isConnected) lastFocus.focus();
}
function printDocument(title, body) {
  $("printArea").innerHTML =
    `<h1>${E(state.settings.clinic)}</h1><p>${E(title)}</p><hr>${body}`;
  window.print();
}
async function refresh(redraw = false) {
  const next = await api(currentUser ? "/state" : "/public");
  connected = true;
  lastSync = new Date();
  const changed = JSON.stringify(next) !== JSON.stringify(state),
    oldAnnouncement = state.announcement?.id;
  state = next;
  if (currentUser?.role === "owner") {
    staffList = await api("/staff");
    deploymentInfo = await api("/readiness");
    if (websiteManagement) websiteInfo = await api("/website");
  }
  if (redraw || changed) render();
  if (route === "tv" && speechOn && oldAnnouncement !== state.announcement?.id)
    speak(state.announcement);
}
async function saveForm(name, data, id = "", dismiss = true) {
  const result = await api("/forms/" + name, { data, id });
  state = result.state;
  if (dismiss) close();
  render();
  return result.result;
}
async function saveAction(name, args = []) {
  const result = await api("/actions/" + name, { args });
  state = result.state;
  if (name === "callNext" && role === "doctor") selected = result.result?.id || null;
  render();
  return result.result;
}
async function saveNotes() {
  const form = $("consultform");
  if (form && V(form.dataset.id)?.status === "consulting")
    await saveForm(
      "consult",
      Object.fromEntries(new FormData(form)),
      form.dataset.id,
      false,
    );
}
const actions = {
  go,
  close,
  ownerQueue: () => {
    const visits = active().filter((visit) => visit.token && !visit.checkout && !["cancelled", "no-show"].includes(visit.status));
    modal("Today’s queue", table(["Queue token", "Clinician", "Room", "Status"], visits.map((visit) => [E(visit.token), E(visit.doctor), E(visit.room), status(visit.status)])));
  },
  menu: () => {
    const open = $("side").classList.toggle("open");
    document.querySelectorAll('[aria-controls="side"]').forEach((control) => {
      control.setAttribute("aria-expanded", String(open));
    });
    document.querySelector(open ? ".sidebar-close" : ".menu-toggle")?.focus();
  },
  refresh: async () => {
    await saveNotes();
    await refresh(true);
    notify("Clinic records refreshed");
  },
  open: (r) =>
    window.open(location.href.split("#")[0] + "#" + r, "_blank", "noopener"),
  logout: async () => {
    await api("/logout", {});
    currentUser = null;
    role = "";
    selected = null;
    await refresh();
    go("roles");
  },
  password: () =>
    modal(
      "Change your password",
      `<div class="stack">${field("current", "Current password", "", "password", { required: true })}${field("password", "New password (10+ characters)", "", "password", { required: true })}</div>`,
      "password",
    ),
  staffAdd: () =>
    modal(
      "Add staff member",
      `<div class="formgrid">${field("name", "Full name", "", "text", { required: true })}${field("username", "Username", "", "text", { required: true })}${field("password", "Initial password (10+ characters)", "", "password", { required: true })}<div class="field"><label for="f_role">Workspace</label><select id="f_role" name="role">${Object.entries(
        ROLES,
      )
        .map(([id, r]) => `<option value="${id}">${E(r.name)}</option>`)
        .join("")}</select></div></div>`,
      "staff",
      "",
      "Create account",
    ),
  staffToggle: async (id, active) => {
    await api("/staff/" + id, { active }, "PATCH");
    staffList = await api("/staff");
    render();
    notify(active ? "Account enabled" : "Account disabled");
  },
  staffPassword: (id) =>
    modal(
      "Reset staff password",
      field("password", "New password (10+ characters)", "", "password", {
        required: true,
      }),
      "staffPassword",
      id,
      "Reset password",
    ),
  book: () =>
    modal("New appointment", bookingForm(), "book", "", "Confirm booking"),
  reschedule: (id) =>
    modal(
      "Reschedule appointment",
      bookingForm(V(id).source, V(id)),
      "book",
      id,
      "Save appointment",
    ),
  cancel: async (id) => {
    if (confirm("Cancel this appointment?")) {
      await saveAction("cancel", [id]);
      notify("Appointment cancelled");
    }
  },
  dateShift: (n) => {
    const d = new Date(calDate + "T12:00:00Z");
    d.setUTCDate(d.getUTCDate() + n);
    calDate = d.toISOString().slice(0, 10);
    render();
  },
  dateToday: () => {
    calDate = today();
    render();
  },
  printToken: (id) => {
    const v = V(id);
    printDocument(
      "OPD ticket",
      queueTicketHTML(v.token, v.room || state.settings.room, dateLabel(v.date) + " · " + bookingTime(v.time)),
    );
  },
  goVisit: (id, r) => {
    if (!V(id)) return go("accessDenied");
    selected = id;
    go(r);
  },
  choose: (id) => {
    selected = id;
    render();
  },
  visit,
  profile,
  newPatient: () =>
    modal("Register patient", patientForm(), "patient", "", "Register"),
  editPatient: (id) =>
    modal(
      "Edit patient",
      patientForm(state.patients.find((p) => p.id === id)),
      "patient",
      id,
    ),
  addRx: async (id) => {
    await saveNotes();
    modal(
      "Add prescription item",
      '<div class="formgrid">' +
        field("name", "Medicine", "", "text", { required: true }) +
        field("qty", "Quantity", 1, "number", { min: 1, required: true }) +
        ["dose", "frequency", "route", "duration"]
          .map((name) => field(name, name[0].toUpperCase() + name.slice(1)))
          .join("") +
        field("instructions", "Instructions", "", "textarea", {
          required: true,
          full: true,
        }) +
        "</div>",
      "rx",
      id,
      "Add item",
    );
  },
  removeRx: async (id, i) => {
    await saveNotes();
    await saveAction("removeRx", [id, i]);
  },
  uploadRx: async (id) => {
    await saveNotes();
    modal(
      "Attach prescription",
      '<div class="field"><label for="rx-file">PDF, PNG or JPEG up to 500 KB</label><input id="rx-file" name="attachment" type="file" accept="application/pdf,image/png,image/jpeg" required></div>',
      "rxFile",
      id,
      "Attach",
    );
  },
  addLab: async (id) => {
    await saveNotes();
    modal(
      "Order investigation",
      `<div class="formgrid">${field("name", "Test name", "", "text", { required: true })}${field("price", "Fee (₹)", 0, "number", { min: 0, step: ".01", required: true })}${checkField("external", "External laboratory (no clinic charge)", state.settings.disableLab)}</div>`,
      "lab",
      id,
      "Order test",
    );
  },
  complete: (id) => approveVisit(id, false),
  completeNext: (id) => approveVisit(id, true),
  printRx: (id) => {
    const v = V(id);
    printDocument(
      v.signedAt ? "Signed prescription" : "Draft prescription",
      `<p>${E(pOf(v).name)} · ${E(v.doctor)} · ${E(dateLabel(v.date))}</p><p>${v.signedAt ? `Approved by ${E(v.signedBy || v.doctor)} · ${E(new Date(v.signedAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" }))} IST` : "Awaiting clinician signature"}</p>${table(
        [
          "Medicine",
          "Dose, frequency, route, duration",
          "Instructions",
          "Quantity",
        ],
        v.rx.map((r) => [
          E(r.name),
          E(rxDirections(r)),
          E(r.instructions),
          E(r.qty),
        ]),
      )}`,
    );
  },
  stockAdd: () =>
    modal(
      "Add medicine",
      `<div class="formgrid">${field("name", "Medicine name", "", "text", { required: true })}${field("batch", "Batch", "", "text", { required: true })}${field("expiry", "Expiry", "", "date", { required: true })}${field("price", "Unit price (₹)", 0, "number", { min: 0, step: ".01", required: true })}${field("qty", "Quantity", 0, "number", { min: 0, required: true })}${field("supplier", "Supplier")}${field("purchaseReference", "Purchase reference")}</div>`,
      "stock",
    ),
  restock: (id) =>
    modal(
      "Adjust stock",
      field(
        "qty",
        "Available quantity",
        state.stock.find((m) => m.id === id).qty,
        "number",
        { min: 0, required: true },
      ) + field("reason", "Reason for the adjustment"),
      "restock",
      id,
    ),
  labUpload: (id, lid) =>
    modal(
      "Enter laboratory result",
      `${field("result", "Result / notes", "", "textarea", { required: true })}${field("units", "Units")}${field("referenceRange", "Reference range")}${field("source", "External source / laboratory")}${checkField("critical", "Flag for immediate clinical escalation")}<div class="field"><label for="lab-file">Optional PDF, PNG or JPEG up to 500 KB</label><input id="lab-file" name="attachment" type="file" accept="application/pdf,image/png,image/jpeg"></div>`,
      "labResult",
      id + "|" + lid,
      "Submit for verification",
    ),
  payment: (id) => {
    const v = V(id);
    if (!balance(v)) throw Error("There is no outstanding balance.");
    modal(
      "Record payment",
      `<div class="formgrid">${field("amount", "Amount (₹)", balance(v), "number", { min: ".01", max: balance(v), step: ".01", required: true })}${field("method", "Payment method", "UPI", "select", { values: ["UPI", "Cash", "Card"] })}</div>`,
      "payment",
      id,
      "Record payment",
    );
  },
  exportFinance: () => {
    const rows = [
      ["Visit", "Date", "Billed", "Paid", "Balance"],
      ...state.visits
        .filter((v) => v.status === "completed")
        .map((v) => [v.id, v.date, sum(v), v.paid, balance(v)]),
    ];
    download(
      "clinic-finance.csv",
      rows.map((r) => r.join(",")).join("\n"),
      "text/csv",
    );
  },
  viewAttachment: (id, lid) => {
    const v = V(id),
      a =
        lid === "rx"
          ? v.attachment
          : v.lab.find((l) => l.id === lid)?.attachment;
    if (a) downloadAttachment(a);
  },
  viewRxAttachment: (id) => {
    const a = V(id)?.attachment;
    if (a) downloadAttachment(a);
  },
  chatReset: () => {
    chatLines = [];
    chatStage = 0;
    chatDraft = {};
    render();
  },
  speakChat: () => {
    if ("speechSynthesis" in window) {
      const u = new SpeechSynthesisUtterance(
        chatLines.filter((l) => !l.user).at(-1)?.text || "Welcome",
      );
      u.lang = "en-IN";
      speechSynthesis.speak(u);
    }
  },
  enableAudio: () => {
    speechOn = true;
    speak(state.announcement);
    render();
  },
  fullscreen: () =>
    document.fullscreenElement
      ? document.exitFullscreen?.()
      : document.documentElement.requestFullscreen?.(),
  scroll: (id) => {
    const target = $(id);
    if (target?.hasAttribute("tabindex")) target.focus({ preventScroll: true });
    target?.scrollIntoView({
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "instant"
        : "smooth",
    });
  },
};
function downloadAttachment(a) {
  const el = document.createElement("a");
  el.href = a.data;
  el.download = a.name;
  el.click();
}
for (const name of [
  "call",
  "recall",
  "hold",
  "resume",
  "start",
  "dispense",
  "verifyLab",
])
  actions[name] = async (...args) => {
    await saveAction(name, args);
    notify("Saved");
  };
actions.callNext = async (doctor) => {
  await saveAction("callNext", doctor ? [doctor] : []);
  notify("Next patient called");
};
const forms = {};
forms.deskSearch = ({ query }) => {
  const term = query.trim().toLowerCase();
  if (!term) return;
  const matches = state.patients.filter((patient) => [patient.id, patient.name, patient.phone].some((value) => String(value || "").toLowerCase().includes(term)));
  const visits = state.visits.filter((visit) => [visit.id, visit.token].some((value) => String(value || "").toLowerCase() === term));
  if (!visits.length && !matches.length) {
    go("accessDenied");
    return;
  }
  modal("Search results", table(["Patient", "Reference", "Action"], [
    ...visits.slice(0, 12).map((visit) => [E(pOf(visit).name), E(visit.token || visit.id), act("goVisit", [visit.id, "journey"], "View journey", "outline sm")]),
    ...matches.slice(0, 12).map((patient) => [E(patient.name), E(patient.id), act("profile", [patient.id], "Open record", "outline sm")]),
  ]));
};
for (const name of [
  "patient",
  "consult",
  "rx",
  "lab",
  "stock",
  "restock",
  "payment",
  "settings",
  "vitals",
])
  forms[name] = async (d, id) => {
    await saveForm(
      name,
      d,
      id,
      !["consult", "settings", "vitals"].includes(name),
    );
    notify("Saved to clinic database");
  };
forms.book = async (d, id) => {
  const v = await saveForm("book", d, id);
  calDate = v.date;
  go("calendar");
  notify("Appointment saved");
};
for (const name of ["rxFile", "labResult"])
  forms[name] = async (d, id) => {
    if (name === "labResult" && (d.haemoglobin || d.wbc)) {
      const haemoglobin = d.haemoglobin?.trim();
      const wbc = d.wbc?.trim();
      d.result = [haemoglobin && "Hemoglobin: " + haemoglobin, wbc && "WBC count: " + wbc, d.result].filter(Boolean).join("\n");
      delete d.haemoglobin;
      delete d.wbc;
    }
    d.attachment = await attachment(d.attachment);
    await saveForm(name, d, id);
    notify("Saved");
  };
forms.setup = async (d) => {
  const r = await api("/setup", { ...d, demo: d.demo === "on" });
  currentUser = r.user;
  role = r.user.role;
  setupRequired = false;
  await refresh();
  go(ROLES[role].home);
};
forms.login = async (d) => {
  const r = await api("/login", d);
  currentUser = r.user;
  role = r.user.role;
  await refresh();
  go(ROLES[role].home);
};
forms.password = async (d) => {
  await api("/password", d);
  close();
  notify("Password changed");
};
forms.staff = async (d) => {
  await api("/staff", d);
  staffList = await api("/staff");
  close();
  render();
  notify("Staff account created");
};
forms.staffPassword = async (d, id) => {
  await api("/staff/" + id, d, "PATCH");
  close();
  notify("Password reset; previous sessions signed out");
};
forms.chat = async (d) => {
  const t = d.reply.trim();
  if (!t) return;
  let next;
  if (chatStage === 0) {
    if (d.privacyAccepted !== "on")
      throw Error("Please accept the appointment privacy notice.");
    chatDraft.privacyAccepted = true;
    if (t.length > 100) throw Error("Name must be under 100 characters.");
    chatDraft.name = t;
    next = "What is the patient’s 10-digit mobile number?";
  }
  if (chatStage === 1) {
    if (!/^\d{10}$/.test(t)) throw Error("Enter a 10-digit mobile number.");
    chatDraft.phone = t;
    next = "What is the patient’s age in years?";
  }
  if (chatStage === 2) {
    if (!/^\d+$/.test(t) || Number(t) > 120)
      throw Error("Enter a valid age from 0 to 120.");
    chatDraft.age = t;
    next = "Which date? Enter YYYY-MM-DD, for example " + today() + ".";
  }
  if (chatStage === 3) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(t) || t < today())
      throw Error("Choose today or a future date in YYYY-MM-DD format.");
    const availability = await api(
      "/availability?date=" + encodeURIComponent(t),
    );
    chatDraft.date = t;
    const slots = availability.slots;
    next =
      "Available times: " +
      slots.join(", ") +
      ". Enter a time in HH:MM format.";
  }
  if (chatStage === 4) {
    const v = await api("/book", {
      ...chatDraft,
      doctor: state.settings.doctor,
      time: t,
      gender: "Prefer not to say",
      source: "Website",
    });
    next =
      "Appointment confirmed! Save reference " +
      v.id +
      " for " +
      v.date +
      " at " +
      v.time +
      ".";
  }
  chatLines.push({ text: t, user: true }, { text: next });
  chatStage++;
  render();
  $("chatreply")?.focus();
};
function showError(form, error) {
  let area = form?.querySelector(".form-error");
  if (!area && form?.isConnected) {
    area = document.createElement("div");
    area.className = "form-error";
    area.setAttribute("role", "alert");
    form.prepend(area);
  }
  if (area?.isConnected) {
    area.hidden = false;
    area.textContent = error.message;
    area.focus();
  } else notify(error.message || "Unable to complete request");
}
document.addEventListener("click", async (e) => {
  const el = e.target.closest("[data-act]");
  if (!el) {
    const scroll = e.target.closest("[data-scroll]");
    if (scroll) {
      e.preventDefault();
      const mobileMenu = scroll.closest(".clinic-mobile-menu");
      if (mobileMenu) mobileMenu.open = false;
      actions.scroll(scroll.dataset.scroll);
    }
    return;
  }
  e.preventDefault();
  if (busy) return;
  try {
    const args = JSON.parse(el.dataset.args || "[]");
    if (!canAct(el.dataset.act, args))
      throw Error("Action is not permitted in this workspace.");
    busy = true;
    el.disabled = true;
    await actions[el.dataset.act]?.(...args);
  } catch (error) {
    notify(error.message || "Unable to complete action");
  } finally {
    busy = false;
    if (el.isConnected) el.disabled = false;
  }
});
document.addEventListener("submit", async (e) => {
  const f = e.target.closest("[data-form]");
  if (!f) return;
  e.preventDefault();
  if (busy) return;
  const button =
    e.submitter || f.querySelector('button[type="submit"]') ||
    f.querySelector('button:not([type="button"])');
  try {
    if (!canForm(f.dataset.form))
      throw Error("Action is not permitted in this workspace.");
    busy = true;
    if (button) button.disabled = true;
    await forms[f.dataset.form]?.(
      Object.fromEntries(new FormData(f)),
      f.dataset.id || "",
      f,
    );
  } catch (error) {
    showError(f, error);
  } finally {
    busy = false;
    if (button?.isConnected) button.disabled = false;
  }
});
document.addEventListener("change", (e) => {
  if (e.target.id === "lab-order") {
    selectedLabOrder = e.target.value;
    render();
    $("lab-order")?.focus();
  }
  if (e.target.id === "visitselect") {
    selected = e.target.value;
    render();
  }
  if (e.target.id === "caldate") {
    calDate = e.target.value || today();
    render();
  }
});
document.addEventListener("input", (e) => {
  const form = e.target.closest("form[data-form]");
  if (form) form.dataset.dirty = "";
  if (e.target.id === "patientsearch") {
    const pos = e.target.selectionStart;
    filter = e.target.value;
    render();
    $("patientsearch").focus();
    $("patientsearch").setSelectionRange(pos, pos);
  }
});
document.addEventListener("keydown", (e) => {
  const dialog = $("modal").querySelector(".dialog");
  if (e.key === "Escape" && !dialog && $("side")?.classList.contains("open")) {
    actions.menu();
    return;
  }
  if (!dialog) return;
  if (e.key === "Escape" && !busy) {
    close();
    return;
  }
  if (e.key === "Tab") {
    const controls = [
        ...dialog.querySelectorAll(
          "button:not(:disabled),input,select,textarea,a[href]",
        ),
      ],
      first = controls[0],
      last = controls.at(-1);
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last?.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first?.focus();
    }
  }
});
setInterval(() => {
  if ($("tvclock")) $("tvclock").textContent = clinicTime() + " IST";
}, 1000);
setInterval(async () => {
  if (
    busy ||
    document.hidden ||
    $("modal").firstChild ||
    document.querySelector("form[data-dirty]") ||
    document.activeElement?.matches("input,textarea,select")
  )
    return;
  try {
    await refresh();
  } catch {
    connected = false;
    const el = document.querySelector(".connection");
    const tv = $("tv-connection");
    if (tv)
      tv.textContent = "Connection lost · shown tokens may be out of date.";
    if (el) {
      el.textContent = "Connection interrupted";
      el.classList.add("offline");
    }
  }
}, 5000);
installExperience();
installOperations();
(async () => {
  try {
    const status = await api("/status");
    walkthroughEnabled = status.allowTour === true;
    websiteManagement = status.websiteManagement === true;
    if (websiteManagement) ROLES.owner.routes.push("websiteAdmin");
    currentUser = status.user;
    setupRequired = status.setupRequired;
    setupTokenRequired = status.setupTokenRequired;
    role = currentUser?.role || "";
    await refresh();
    if (currentUser && (!location.hash || location.hash === "#roles"))
      go(ROLES[role].home);
    else onRoute();
  } catch {
    $("root").innerHTML =
      '<main class="empty"><h1>Cannot connect to the clinic.</h1><p>Check that the server is running, then reload this page.</p></main>';
  }
})();
