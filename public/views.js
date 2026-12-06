"use strict";
const paths = {
  play: "M8 5l11 7-11 7z",
  pause: "M9 5v14 M15 5v14",
  heart: "M3 12h4l3-7 4 14 3-7h4 M20 4a5 5 0 0 0-8 2 5 5 0 0 0-8-2",
  home: "M3 10 12 3l9 7v11H3z M9 21v-7h6v7",
  dashboard: "M3 3h8v10H3z M13 3h8v6h-8z M3 15h8v6H3z M13 11h8v10h-8z",
  synced: "M6 18a4 4 0 0 1-.5-8A6.5 6.5 0 0 1 18 8a5 5 0 0 1 0 10H6z M9 13l2 2 4-4",
  calendar: "M3 5h18v16H3z M3 10h18 M7 3v4 M17 3v4",
  users:
    "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2 M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8 M22 21v-2a4 4 0 0 0-3-4 M16 3a4 4 0 0 1 0 8",
  queue: "M4 5h16 M4 12h16 M4 19h16 M2 5h.01 M2 12h.01 M2 19h.01",
  doctor:
    "M5 3v7a5 5 0 0 0 10 0V3 M3 3h4 M13 3h4 M10 15v2a4 4 0 0 0 8 0v-3 M18 14a2 2 0 1 0 0-4 2 2 0 0 0 0 4",
  pill: "M8 20a5 5 0 0 1-7-7l11-11a5 5 0 0 1 7 7L8 20z M7 7l7 7",
  lab: "M9 3h6 M10 3v7L4 20a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1l-6-10V3 M7 15h10",
  receipt: "M5 3h14v18l-3-2-4 2-4-2-3 2z M8 8h8 M8 12h8 M8 16h4",
  chart: "M3 3v18h18 M7 16v-4 M12 16V7 M17 16v-8",
  message:
    "M21 11a9 9 0 0 1-9 9 9 9 0 0 1-4-1l-5 2 1-5a9 9 0 1 1 17-5z M8 11h.01 M12 11h.01 M16 11h.01",
  phone:
    "M4 3h4l2 5-3 2a15 15 0 0 0 7 7l2-3 5 2v4a2 2 0 0 1-2 2C10 22 2 14 2 5a2 2 0 0 1 2-2z",
  globe:
    "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20 M2 12h20 M12 2a15 15 0 0 1 0 20 M12 2a15 15 0 0 0 0 20",
  monitor: "M3 3h18v14H3z M8 21h8 M12 17v4",
  settings:
    "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8 M12 2v3 M12 19v3 M2 12h3 M19 12h3 M5 5l2 2 M17 17l2 2 M5 19l2-2 M17 7l2-2",
  plus: "M12 5v14 M5 12h14",
  search: "M10 17a7 7 0 1 0 0-14 7 7 0 0 0 0 14 M15 15l6 6",
  chevron: "M9 6l6 6-6 6",
  check: "M4 12l5 5L20 6",
  clock: "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20 M12 6v6l4 2",
  money: "M3 6h18v12H3z M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6",
  print: "M6 8V3h12v5 M6 17H3V8h18v9h-3 M6 14h12v7H6z",
  arrow: "M4 12h16 M14 6l6 6-6 6",
  close: "M6 6l12 12 M6 18 18 6",
  volume: "M3 9h4l5-5v16l-5-5H3z M16 9a5 5 0 0 1 0 6 M19 6a9 9 0 0 1 0 12",
  file: "M5 3h9l5 5v13H5z M14 3v6h5 M8 13h8 M8 17h8",
  menu: "M3 6h18 M3 12h18 M3 18h18",
  external: "M13 3h8v8 M21 3l-11 11 M10 3H3v18h18v-7",
  shield: "M12 2 3 6v6c0 5 9 10 9 10s9-5 9-10V6z M8 12l3 3 5-6",
  refresh: "M20 7a9 9 0 1 0 1 9 M20 2v6h-6",
  upload: "M12 16V3 M7 8l5-5 5 5 M3 16v5h18v-5",
  mic: "M9 3h6v12H9z M5 10v2a7 7 0 0 0 14 0v-2 M12 19v3",
};
const I = (n) =>
  `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${paths[n] || paths.file}"/></svg>`;
const E = (x) =>
  String(x ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const money = (n) =>
  "₹" + Number(n || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 });
const today = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(
    new Date(),
  );
const dateLabel = (d) =>
  new Date(d + "T12:00:00").toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
const clinicTime = (value = new Date()) => new Intl.DateTimeFormat("en-IN", {
  hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Asia/Kolkata",
}).format(value).toUpperCase();
const initials = (s) =>
  s
    .split(/\s+/)
    .map((x) => x[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
let route = "website",
  selected = null,
  selectedLabOrder = "",
  filter = "",
  calDate = today(),
  chatStage = 0,
  chatLines = [],
  chatDraft = {},
  speechOn = false;
const $ = (id) => document.getElementById(id);
const pOf = (v) =>
  state.patients.find((p) => p.id === v.patient) || {
    name: "Unknown patient",
    phone: "",
    id: "?",
  };
const V = (id) => state.visits.find((v) => v.id === id);
const active = () => state.visits.filter((v) => v.date === today());
const sum = (v) =>
  Math.round(v.charges.reduce((a, c) => a + Number(c.amount), 0) * 100) / 100;
const balance = (v) =>
  Math.max(0, Math.round((sum(v) - Number(v.paid || 0)) * 100) / 100);
const queue = () =>
  active()
    .filter((v) => ["waiting", "called", "consulting"].includes(v.status))
    .sort((a, b) =>
      (a.token || "").localeCompare(b.token || "", "en", { numeric: true }),
    );
const current = () =>
  queue().find((v) => v.status === "consulting") ||
  queue().find((v) => v.status === "called");
function notify(s) {
  $("toast").innerHTML = `<div class="toast">${I("check")} ${E(s)}</div>`;
  clearTimeout(notify.t);
  notify.t = setTimeout(() => ($("toast").innerHTML = ""), 3000);
}
function act(name, args = [], label = "", cls = "outline", icon = "") {
  if (!canAct(name, args)) return "";
  return `<button type="button" class="btn ${cls}" aria-label="${E(label || (name === "close" ? "Close dialog" : name))}" data-act="${E(name)}" data-args="${E(JSON.stringify(args))}">${icon ? I(icon) : ""}${E(label)}</button>`;
}
function link(r, label, cls = "outline", icon = "") {
  if (!canRoute(r)) return "";
  return `<a class="btn ${cls}" href="#${r}">${icon ? I(icon) : ""}${E(label)}</a>`;
}
const status = (s) =>
  `<span class="status ${E(s)}">${E(s.replaceAll("-", " "))}</span>`;
const person = (p) =>
  `<div class="person"><div class="avatar">${E(initials(p.name))}</div><div><strong>${E(p.name)}</strong><small>${E(p.id)} · ${E(p.phone)}</small></div></div>`;
const logo = () =>
  `<div class="logo"><span class="mark">${I("heart")}</span><div><strong>Evolix<span style="font-weight:400"> / Clinic</span></strong><small>Connected care</small></div></div>`;
const ROLES = {
  reception: {
    name: "Receptionist",
    initials: "FD",
    icon: "phone",
    desc: "Appointments, arrivals, tokens and checkout",
    home: "overview",
    routes: [
      "overview",
      "calendar",
      "queue",
      "patients",
      "billing",
      "messages",
    ],
    acts: "book reschedule cancel dateShift dateToday checkin printToken callNext call recall hold resume visit profile newPatient editPatient choose payment checkout printBill goVisit",
    forms: "book patient payment",
  },
  doctor: {
    name: "Doctor",
    initials: "DR",
    icon: "doctor",
    desc: "Consultation, prescriptions and clinical history",
    home: "doctor",
    routes: ["doctor", "patients", "schedule"],
    acts: "callNext call recall hold resume start addRx removeRx uploadRx addLab complete completeNext printRx profile visit viewAttachment choose dateShift dateToday",
    forms: "consult rx rxFile lab",
  },
  nurse: {
    name: "Nurse",
    initials: "NS",
    icon: "heart",
    desc: "Assigned assessment queue and patient vitals",
    home: "nursing",
    routes: ["nursing"],
    acts: "choose saveVitals",
    forms: "vitals",
  },
  pharmacy: {
    name: "Pharmacist",
    initials: "PH",
    icon: "pill",
    desc: "Prescription dispensing and medicine stock",
    home: "pharmacy",
    routes: ["pharmacy"],
    acts: "choose dispense stockAdd restock viewRxAttachment",
    forms: "stock restock",
  },
  lab: {
    name: "Lab technician",
    initials: "LT",
    icon: "lab",
    desc: "Investigation orders, reports and verification",
    home: "lab",
    routes: ["lab"],
    acts: "labUpload verifyLab viewAttachment",
    forms: "labResult",
  },
  accounts: {
    name: "Accountant",
    initials: "AC",
    icon: "receipt",
    desc: "Invoices, payments and reconciliation",
    home: "finance",
    routes: ["finance", "billing", "reports"],
    acts: "choose payment printBill exportFinance goVisit",
    forms: "payment",
  },
  owner: {
    name: "Clinic owner",
    initials: "CO",
    icon: "chart",
    desc: "Business analytics, staffing and configuration",
    home: "overview",
    routes: ["overview", "reports", "staff", "settings", "automation"],
    acts: "exportFinance ownerQueue",
    forms: "settings",
  },
  evolix: {
    name: "Evolix administrator",
    initials: "ES",
    icon: "shield",
    desc: "Deployment health and technical support",
    home: "control",
    routes: ["control"],
    acts: "",
    forms: "",
  },
};
function head(title, desc, actions = "", eyebrow = "") {
  return `<div class="pagehead"><div>${eyebrow ? `<div class="eyebrow">${E(eyebrow)}</div>` : ""}<h1>${E(title)}</h1><p>${E(desc)}</p></div><div class="actions">${actions}</div></div>`;
}
function panel(title, desc, body, extra = "") {
  return `<section class="panel"><div class="panelhead"><div><h2>${E(title)}</h2>${desc ? `<p>${E(desc)}</p>` : ""}</div>${extra}</div>${body}</section>`;
}
function kpi(label, value, sub, icon) {
  return `<div class="kpi"><div class="khead">${E(label)}${I(icon)}</div><strong class="num">${E(value)}</strong><small>${E(sub)}</small></div>`;
}
function table(headers, rows) {
  return `<div class="tablewrap"><table><thead><tr>${headers.map((h) => `<th scope="col">${E(h)}</th>`).join("")}</tr></thead><tbody>${rows.length ? rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join("")}</tr>`).join("") : `<tr><td colspan="${headers.length}" class="empty">No records to display.</td></tr>`}</tbody></table></div>`;
}
const field = (name, label, value = "", type = "text", opts = {}) =>
  `<div class="field ${opts.full ? "full" : ""}"><label for="f_${name}">${E(label)}</label>${type === "textarea" ? `<textarea id="f_${name}" name="${name}" ${opts.required ? "required" : ""}>${E(value)}</textarea>` : type === "select" ? `<select id="f_${name}" name="${name}">${opts.values.map((x) => `<option ${String(x) === String(value) ? "selected" : ""}>${E(x)}</option>`).join("")}</select>` : `<input id="f_${name}" name="${name}" type="${type}" ${type === "password" ? `autocomplete="${name === "current" ? "current-password" : "new-password"}"` : ""} value="${E(value)}" ${opts.required ? "required" : ""} ${opts.min !== undefined ? `min="${opts.min}"` : ""} ${opts.max !== undefined ? `max="${opts.max}"` : ""} ${opts.step ? `step="${opts.step}"` : ""} ${opts.pattern ? `pattern="${opts.pattern}"` : ""}>`}</div>`;
function ownerDashboard() {
  const todayDate = today();
  const dates = Array.from({ length: 7 }, (_, index) => clinicDateAfter(index - 6));
  const counts = new Map(dates.map((date) => [date, 0]));
  const checkpoints = { "Awaiting arrival": 0, "In care": 0, "Ready for billing": 0, "Checked out": 0 };
  const paymentDate = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" });
  let collections = 0;
  let payments = 0;
  let refunds = 0;
  let outstanding = 0;
  let openBalances = 0;
  let walkIns = 0;
  let inConsultation = 0;
  let outstandingVisit;
  for (const visit of state.visits) {
    for (const payment of visit.payments || []) {
      if (!payment.at || paymentDate.format(new Date(payment.at)) !== todayDate) continue;
      collections += payment.amount;
      if (payment.amount > 0) payments++;
      else refunds -= payment.amount;
    }
    if (visit.status === "completed" && balance(visit) > 0) {
      outstanding += balance(visit);
      openBalances++;
      outstandingVisit ||= visit;
    }
    if (["cancelled", "no-show"].includes(visit.status)) continue;
    if (counts.has(visit.date)) counts.set(visit.date, counts.get(visit.date) + 1);
    if (visit.date !== todayDate) continue;
    if (visit.visitType === "Walk-in") walkIns++;
    if (visit.checkout) checkpoints["Checked out"]++;
    else if (visit.status === "completed") checkpoints["Ready for billing"]++;
    else if (visit.status === "confirmed") checkpoints["Awaiting arrival"]++;
    else if (["waiting", "called", "consulting", "hold"].includes(visit.status)) {
      checkpoints["In care"]++;
      if (visit.status === "consulting") inConsultation++;
    }
  }
  const peak = Math.max(5, Math.ceil(Math.max(...counts.values()) / 5) * 5);
  const total = counts.get(todayDate);
  const weekTotal = [...counts.values()].reduce((sum, count) => sum + count, 0);
  const chipDate = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });
  const labels = dates.map((date) => chipDate.format(new Date(date + "T12:00:00Z")));
  const chart = `<div class="panelbody schedule-chart">
    <ul class="day-chart" aria-label="Appointments per day">${dates.map((date, i) => {
      const count = counts.get(date);
      return `<li ${date === todayDate ? 'class="chart-today"' : ""} aria-label="${E(dateLabel(date))}, ${count} appointments">
        <div class="day-chart-track" aria-hidden="true"><strong class="num">${count}</strong><span style="--fill:${count / peak * 100}%"></span></div><span aria-hidden="true"><span class="owner-wide">${date === todayDate ? "Today" : labels[i]}</span><span class="owner-compact">${Number(date.slice(-2))}</span></span>
      </li>`;
    }).join("")}</ul></div>`;
  const stages = `<div class="panelbody stage-chart"><ul aria-label="Today’s patient workflow">${Object.entries(checkpoints).map(([label, value]) => {
    const share = total ? Math.round(value / total * 100) : 0;
    return `<li><div><span>${label}${label === "In care" ? '<span class="owner-wide"> (vitals &amp; consult)</span>' : ""}</span><strong class="num">${value}<span class="owner-wide"> (${share}%)</span></strong></div><div class="stage-meter" aria-hidden="true"><span style="--fill:${share}%"></span></div></li>`;
  }).join("")}</ul></div>`;
  const averageDifference = Math.round(total - weekTotal / 7);
  const waiting = checkpoints["In care"] - inConsultation;
  const bookedDetail = `${total - walkIns} booked · ${walkIns} walk-in`;
  const cards = [
    ["Today's appointments", "Appointments", total, bookedDetail, bookedDetail, "calendar", `${averageDifference > 0 ? "+" : ""}${averageDifference} vs avg`, "good"],
    ["Patients in care", "In care now", checkpoints["In care"], `${waiting} waiting · ${inConsultation} consult · ${checkpoints["Ready for billing"]} billing`, `${waiting} wait · ${inConsultation} consult`, "users", "Active now", "info"],
    ["Today's net payments", "Net payments", money(collections), `${money(refunds)} refunds`, `${payments} payments`, "money", `${payments} payments`, "good"],
    ["Outstanding balances", "Outstanding", money(outstanding), outstandingVisit ? `Includes ${money(balance(outstandingVisit))} on ${outstandingVisit.id}` : "No open invoices", `${openBalances} open invoices`, "receipt", `${openBalances} open`, "attention"],
  ];
  const items = state.metrics.lowStockItems || [];
  const clinic = state.settings.clinic;
  const displayDate = dateLabel(todayDate);
  const reportsButton = link("reports", "Open reports", "outline", "chart");
  const queueButton = act("ownerQueue", [], "View today’s queue", "accent", "calendar");
  return `<div class="role-dashboard owner-dashboard">
    <div class="pagehead"><div><h1>Owner dashboard</h1><p class="owner-wide">Daily clinic activity, collections, and stock alerts for ${E(clinic)}.</p><p class="owner-compact num">${E(displayDate)} · ${E(clinicTime())} IST</p></div><div class="actions owner-wide">${reportsButton}${queueButton}</div></div>
    <section class="kpis" aria-label="Today's key metrics">${cards.map(([label, shortLabel, value, detail, shortDetail, icon, badge, tone]) => `<article class="kpi ${tone}"><div class="khead"><span class="owner-wide">${E(label)}</span><span class="owner-compact">${E(shortLabel)}</span>${I(icon)}</div><div class="kpi-value"><strong class="num">${E(value)}</strong><span class="kpi-note owner-wide">${E(badge)}</span></div><small><span class="owner-wide">${E(detail)}</span><span class="owner-compact">${E(shortDetail)}</span></small></article>`).join("")}</section>
    <div class="dashboard-charts">${panel("7-day appointments", `${labels[0]} – ${displayDate} · Total ${weekTotal} visits`, chart, `<span class="chart-note num"><span class="owner-wide">Daily avg: ${(weekTotal / 7).toFixed(1)}</span><span class="owner-compact">Total ${weekTotal}</span></span>`)}${panel("Today's patient flow", `${total} visits · ${displayDate}`, stages)}</div>
    <div class="dashboard-operations">
      ${panel("Department activity", "", table(["Department", "Completed", "Pending", "Billed"],
        (state.metrics.departments || []).map((row) => [E(row.department), E(row.completed), E(row.pending), money(row.billed)])), `<span class="chart-note num">${E(displayDate)}</span>`)}
      ${panel("Low-stock alerts", "", `<div class="panelbody stock-alerts">
        ${items.slice(0, 5).map((item) => `<div class="listrow"><div class="grow"><strong>${E(item.name)}</strong><small>${item.batch ? "Batch " + E(item.batch) + " · " : ""}${E(item.qty)} in stock</small></div>${status(item.qty === 0 ? "out-of-stock" : "low-stock")}</div>`).join("") || '<p class="empty">No low-stock items.</p>'}
        </div>`, `<span class="workspace-tag warning">${items.length} items</span>`)}
    </div>
    <div class="owner-compact owner-actions" aria-label="Dashboard shortcuts">${reportsButton}${queueButton}</div>
  </div>`;
}
function overview() {
  if (role !== "reception") return ownerDashboard();
  const arrivals = active().filter((visit) => !["cancelled", "no-show"].includes(visit.status) && !visit.checkout)
    .sort((a, b) => a.time.localeCompare(b.time));
  const outstanding = arrivals.filter((visit) => visit.status === "completed");
  const liveQueue = queue();
  const next = liveQueue.find((visit) => visit.status === "waiting" && (!state.settings.requireNursing || visit.vitalsRecorded) && !liveQueue.some((other) => ["called", "consulting"].includes(other.status) && (other.doctor === visit.doctor || (other.room || state.settings.room) === (visit.room || state.settings.room))));
  return `<div class="role-dashboard reception-dashboard">
    ${head("Reception dashboard", `Verify arrivals, issue queue tokens, and close checkouts for ${state.settings.clinic}.`,
       act("walkIn", [], "Register walk-in", "outline", "users") + act("book", [], "New appointment", "accent", "plus"))}
    <section class="reception-up-next" aria-label="Up next in queue"><div><span>Up next</span><h2>${next ? E(pOf(next).name) : "No patient ready to call"}</h2><p>${next ? [next.token, next.doctor, "Room " + (next.room || state.settings.room)].map(E).join(" · ") : `${liveQueue.length} in the live queue`}</p></div><div class="actions">${next ? act("callNext", [next.doctor], "Call next patient", "outline", "volume") : link("queue", "View live queue", "outline", "queue")}</div></section>
    <div class="reception-panels">
      ${panel("Arrivals & check-in worklist", "Confirm two identifiers before issuing a queue token.", table(
        ["Ref / token", "Patient", "Time & doctor", "Status", "Action"],
        arrivals.filter((visit) => visit.status !== "completed").map((visit) => {
          const patient = pOf(visit);
          return [
            `<strong class="num">${E(visit.token || visit.id)}</strong>`,
            `<strong>${E(patient.name)}</strong><small class="cell-note">${E(patient.id)}${patient.phone ? " · ••••" + E(patient.phone.slice(-4)) : ""}</small>`,
            `${E(visit.time)}<small class="cell-note">${E(visit.doctor)}${visit.room ? " · Room " + E(visit.room) : ""}</small>`,
            status(visit.status === "confirmed" ? "awaiting-arrival" : visit.status),
            visit.status === "confirmed" ? act("checkin", [visit.id], "Check in", "sm") : act("goVisit", [visit.id, "journey"], "View journey", "outline sm"),
          ];
        }),
      ), `<span class="workspace-tag">${arrivals.length - outstanding.length} arrivals</span>`)}
      ${panel("Ready for checkout", "", `<div class="panelbody checkout-worklist">${outstanding.map((visit) => `
        <article><div class="between"><strong>${E(pOf(visit).name)} · ${E(visit.token || visit.id)}</strong><strong class="num">${money(balance(visit))} due</strong></div>
        <p class="num">${E(visit.id)}${visit.paid ? " · " + money(visit.paid) + " paid" : ""}</p>
        <div class="between">${visit.serviceStatus?.labPending ? '<span class="workspace-tag warning">Lab result pending</span>' : '<span class="workspace-tag success">Consultation complete</span>'}${act("goVisit", [visit.id, "billing"], "Open checkout", "sm")}</div></article>`).join("") || '<p class="empty">No visits are ready for checkout.</p>'}</div>`, `<span class="workspace-tag info">${outstanding.length}</span>`)}
    </div>
  </div>`;
}

function calendar() {
  let a = state.visits
    .filter((v) => v.date === calDate)
    .sort((x, y) => x.time.localeCompare(y.time));
  return (
    head(
      "Appointments",
      "One calendar for online bookings, calls and walk-ins.",
      act("book", [], "New appointment", "accent", "plus"),
    ) +
    `<div class="kpis">${kpi("Booked", a.length, "Selected date", "calendar")}${kpi("Confirmed", a.filter((v) => v.status === "confirmed").length, "Not checked in", "check")}${kpi("In clinic", a.filter((v) => ["waiting", "called", "consulting"].includes(v.status)).length, "Active visit", "users")}${kpi("Completed", a.filter((v) => v.checkout).length, "Checked out", "receipt")}</div>${panel(
      "Daily schedule",
      dateLabel(calDate),
      `<div class="toolbar">${act("dateShift", [-1], "Previous", "outline sm")}${`<input class="search" style="width:155px" type="date" id="caldate" value="${E(calDate)}">`}${act("dateShift", [1], "Next", "outline sm")}${act("dateToday", [], "Today", "ghost sm")}</div>${table(
        ["Time", "Patient", "Doctor", "Channel", "Status", "Actions"],
        a.map((v) => [
          E(v.time),
          person(pOf(v)),
          E(v.doctor),
          E(v.source),
          status(v.status),
          `<div class="actions">${v.status === "confirmed" && v.date === today() ? act("checkin", [v.id], "Check in", "outline sm") : ""}${v.status === "confirmed" ? act("reschedule", [v.id], "Reschedule", "ghost sm") + act("cancel", [v.id], "Cancel", "ghost sm") + (v.date <= today() ? act("noShow", [v.id], "No-show", "ghost sm") : "") : act("visit", [v.id], "View", "ghost sm")}</div>`,
        ]),
      )}`,
    )} `
  );
}
function queuePage() {
  let a = active(),
    q = queue();
  return (
    head(
      "Reception & queue",
      "Check in patients, issue tokens and coordinate the waiting room.",
      act("walkIn", [], "Register walk-in", "accent", "plus") +
        act("open", ["tv"], "Open TV", "outline", "monitor"),
    ) +
    `<div class="grid2">${panel(
      "Arrivals",
      "Confirmed appointments for today",
      table(
        ["Patient", "Time", "Channel", "Action"],
        a
          .filter((v) => v.status === "confirmed")
          .map((v) => [
            person(pOf(v)),
            E(v.time),
            E(v.source),
            act("checkin", [v.id], "Check in", "sm", "check"),
          ]),
      ),
    )}${panel("Room " + state.settings.room, "Doctor-controlled queue", `<div class="panelbody stack"><div style="background:var(--pale);padding:20px;border-radius:10px"><small>CURRENT TOKEN</small><div class="total" style="font-size:42px">${E(current()?.token || "—")}</div>${current() ? E(pOf(current()).name) : "Room available"}</div><div class="actions">${act("callNext", [], "Call next", "accent", "volume")}${current() ? act("recall", [current().id], "Recall", "outline", "volume") : ""}</div><div class="notice">Public display shows token and room only. Enable audio on the TV tab.</div></div>`)}</div>${panel(
      "Active queue",
      "Only checked-in patients are called",
      table(
        ["Token", "Patient", "Status", "Actions"],
        q.map((v) => [
          `<strong>${E(v.token)}</strong>`,
          person(pOf(v)),
          status(v.status),
          `<div class="actions">${v.status === "waiting" ? act("call", [v.id], "Call", "outline sm", "volume") : ""}${act("printToken", [v.id], "Ticket", "ghost sm", "print")}${act("transfer", [v.id], "Transfer", "ghost sm")}${v.status === "called" || v.status === "waiting" ? act("hold", [v.id], "Hold", "ghost sm") : ""}</div>`,
        ]),
      ),
    )}<div style="height:18px"></div>${panel(
      "On hold",
      "Return held patients to the queue when ready",
      table(
        ["Token", "Patient", "Action"],
        a
          .filter((v) => v.status === "hold")
          .map((v) => [
            E(v.token),
            person(pOf(v)),
            act("resume", [v.id], "Resume", "outline sm"),
          ]),
      ),
    )} `
  );
}
function patients() {
  let a = state.patients.filter((p) =>
    `${p.name} ${p.phone} ${p.id}`.toLowerCase().includes(filter.toLowerCase()),
  );
  let clinical = role === "doctor";
  return (
    head(
      clinical ? "Patient records" : "Patient registration",
      clinical
        ? "Review clinical history."
        : "Search and maintain demographic information only.",
      clinical ? "" : act("newPatient", [], "New patient", "accent", "plus"),
    ) +
    panel(
      "Patient directory",
      `${a.length} records`,
      `<div class="toolbar"><input id="patientsearch" class="search" placeholder="Search name, phone or patient ID" value="${E(filter)}"></div>${table(
        [
          "Patient",
          "Age / gender",
          "Visits",
          ...(clinical ? ["Allergies"] : []),
          "",
        ],
        a.map((p) => [
          person(p),
          E(p.age) + " / " + E(p.gender),
          state.visits.filter((v) => v.patient === p.id).length,
          ...(clinical ? [E(p.allergies)] : []),
          act(
            "profile",
            [p.id],
            clinical ? "Clinical record" : "Registration details",
            "outline sm",
            "arrow",
          ),
        ]),
      )}`,
    )
  );
}
function selectVisit(list, label) {
  return `<div class="field"><label for="visitselect">${E(label)}</label><select id="visitselect"><option value="">Choose a visit</option>${list.map((v) => `<option value="${E(v.id)}" ${v.id === selected ? "selected" : ""}>${E(v.token || "Booking")} · ${E(pOf(v).name)} · ${E(v.status)}</option>`).join("")}</select></div>`;
}
function doctor() {
  const list = active().filter((visit) => ["waiting", "called", "consulting", "hold", "completed"].includes(visit.status) && !visit.checkout);
  const encounter = list.find((visit) => visit.id === selected) || current() || list[0];
  if (encounter) selected = encounter.id;
  const roomNumber = encounter?.room || list[0]?.room || state.settings.room;
  const queueList = list.map((visit) => `<button type="button" class="encounter-choice" data-act="choose"
    data-args="${E(JSON.stringify([visit.id]))}" aria-pressed="${visit.id === selected}">
    <span class="between"><strong class="num">${E(visit.token || "Pending")}</strong>${status(visit.status)}</span>
    <strong>${E(pOf(visit).name)}</strong><small>${E(pOf(visit).id)} · ${visit.vitalsRecorded ? "Vitals recorded" : "No vitals recorded"}</small>
    </button>`).join("");
  const worklist = `<aside class="clinical-rail" aria-label="Assigned consultation queue">${panel(
    "Room " + roomNumber + " queue", "",
    `<div class="panelbody"><div class="actions queue-actions">${act("callNext", [], "Call next", "accent")}${encounter && ["called", "consulting"].includes(encounter.status) ? act("recall", [encounter.id], "Recall", "outline") : ""}</div>
    <div class="encounter-choices">${queueList || '<p class="empty">No checked-in visits.</p>'}</div></div>`,
    `<span class="workspace-tag info">${list.length}</span>`,
  )}</aside>`;
  if (!encounter) return `<div class="clinical-workspace">${worklist}<div class="clinical-main">${head("Consultation workspace", "", "")}${panel("No active encounter", "", '<div class="empty">Call the next eligible patient to begin.</div>')}</div></div>`;
  const v = encounter;
  const p = pOf(v);
  const editing = v.status === "consulting";
  const canStart = ["waiting", "called"].includes(v.status);
  const hasAllergy = p.allergies && !["none", "none known", "not recorded", "n/a"].includes(p.allergies.trim().toLowerCase());
  const heading = [p.age == null ? "" : p.age + " yrs", p.gender, p.id, v.token ? "Token " + v.token : "", "Encounter " + v.id].filter(Boolean).join(" · ");
  const orderRows = v.rx.map((entry, index) => [
    E(entry.name), E(rxDirections(entry) || entry.instructions), E(entry.qty),
    editing ? act("removeRx", [v.id, index], "Remove", "ghost sm") : "",
  ]);
  const vitals = [["BP", v.bp], ["Pulse", v.pulse, " bpm"], ["Temp", v.temp, " °C"], ["SpO₂", v.spo2, "%"], ["Weight", v.weight, " kg"], ["Height", v.height, " cm"]];
  return `<div class="clinical-workspace">
    ${worklist}
    <div class="clinical-main stack">
      ${head(p.name, heading, `<span class="workspace-tag ${v.status === "completed" ? "success" : "warning"}">${v.status === "completed" ? "Signed" : editing ? "Draft — not signed" : E(v.status)}</span>`)}
      ${hasAllergy ? `<div class="notice clinical-alert"><strong>Allergy alert</strong> · ${E(p.allergies)}</div>` : ""}
      ${canStart ? act("start", [v.id], "Start consultation", "accent", "doctor") : ""}
      <form id="consultform" data-form="consult" data-id="${E(v.id)}" class="stack">
        ${panel("Vitals", "", `<div class="panelbody"><dl class="vitals-summary">${vitals.map(([label, value, unit]) => `<div><dt>${label}</dt><dd class="num">${value ? E(value) + (unit || "") : "—"}</dd></div>`).join("")}</dl>
        ${editing ? `<details class="clinical-detail"><summary>Edit vitals and assessment</summary><div class="formgrid clinical-vitals">
          ${field("bp", "Blood pressure", v.bp || "")}${field("pulse", "Pulse", v.pulse || "")}
          ${field("temp", "Temperature (°C)", v.temp || "")}${field("spo2", "Oxygen saturation (%)", v.spo2 || "")}
          ${field("weight", "Weight (kg)", v.weight || "", "number", { min: 0, step: "0.1" })}${field("height", "Height (cm)", v.height || "")}
          ${field("assessmentNote", "Assessment observations", v.assessmentNote || "", "textarea", { full: true })}
        </div></details>` : ""}</div>`, v.vitalsRecorded ? '<span class="chart-note">Assessment recorded</span>' : "")}
        <section class="panel clinical-document"><div class="panelbody stack">
          ${field("complaint", "Reason for visit", v.complaint || "", "textarea")}
          ${field("notes", "Clinical notes / diagnosis", v.notes || "", "textarea")}
          <details class="clinical-detail"><summary>History, exam and allergies</summary><div class="stack">
          ${field("allergies", "Allergies", p.allergies || "", "textarea")}
          ${field("historyOfIllness", "History of present illness", v.historyOfIllness || "", "textarea")}
          ${field("examination", "Examination", v.examination || "", "textarea")}
          </div></details>
        </div></section>
      ${panel("Prescription & orders", "",
        (orderRows.length ? table(["Medicine", "Directions", "Qty", ""], orderRows) : "") +
        `<div class="panelbody stack">${v.attachment ? `<small>Attached prescription: ${E(v.attachment.name)}</small>` : ""}
          ${v.lab.map((order) => `<div class="between"><span>${E(order.name)}</span>${status(order.status)}</div>`).join("")}
          ${!orderRows.length && !v.lab.length && !v.attachment ? '<p class="muted">No prescriptions or investigations ordered.</p>' : ""}
          <div class="actions">${editing ? act("addRx", [v.id], "Add medicine", "outline sm", "plus") + act("addLab", [v.id], "Order test", "outline sm", "lab") + act("uploadRx", [v.id], "Attach prescription", "outline sm", "upload") : ""}
          ${v.rx.length || v.attachment ? act("printRx", [v.id], "Print prescription", "outline sm", "print") : ""}</div>
          <details class="clinical-detail"><summary>Follow-up${v.followup ? " · " + E(dateLabel(v.followup)) : ""}</summary><div class="stack">
            ${field("followup", "Follow-up date", v.followup || "", "date")}${field("followupInstructions", "Follow-up instructions", v.followupInstructions || "", "textarea")}
          </div></details>
        </div>`, `<span class="workspace-tag ${v.status === "completed" ? "success" : ""}">${v.status === "completed" ? "Signed" : "Draft"}</span>`)}
        <div class="form-error" role="alert" tabindex="-1" hidden></div>
      </form>
      ${editing ? `<div class="clinical-actions actions"><button type="submit" form="consultform" class="btn outline">Save draft</button>
        ${act("complete", [v.id], "Sign encounter", "outline", "check")}${act("completeNext", [v.id], "Complete & call next", "accent", "volume")}</div>` : ""}
    </div>
    <aside class="clinical-rail" aria-label="Authorized patient history">${panel("Authorized history", "", `<div class="panelbody stack">${historyHTML(p.id, v.id)}${act("profile", [p.id], "Full patient record", "outline sm", "file")}${link("journey", "Visit journey", "outline sm")}</div>`)}</aside>
  </div>`;
}

function historyHTML(id, currentId = "") {
  let h = [
    ...state.history.filter((h) => h.patient === id),
    ...state.visits
      .filter((v) => v.patient === id && v.id !== currentId)
      .map((v) => ({
        date: v.date,
        title: `${v.checkout ? "Completed" : "Active"} OPD visit`,
        detail:
          [
            v.notes,
            v.rx.length ? `${v.rx.length} prescription items` : "",
            v.lab.length ? `${v.lab.length} lab orders` : "",
            v.checkout ? `Paid ${money(v.paid)}` : "",
          ]
            .filter(Boolean)
            .join(" · ") || "Visit record",
      })),
  ].sort((a, b) => b.date.localeCompare(a.date));
  return h.length
    ? `<div class="timeline">${h.map((x) => `<div><small>${E(dateLabel(x.date))}</small><strong style="display:block">${E(x.title)}</strong><div class="mini muted">${E(x.detail)}</div></div>`).join("")}</div>`
    : "<small>No prior records.</small>";
}
function pharmacy() {
  let list = state.visits.filter(
      (v) => v.status === "completed" && (v.rx.length || v.attachment),
    ),
    v = list.find((x) => x.id === selected) || list[0];
  if (v) selected = v.id;
  return (
    head(
      "Pharmacy dispensing",
      v ? [pOf(v).name, v.token, v.doctor].filter(Boolean).join(" · ") : "Dispense approved prescriptions and manage stock.",
      act("stockAdd", [], "Add inventory item", "outline", "plus"),
    ) +
    `<div class="pharmacy-workspace">${panel(
      "Dispensing desk",
      "Orders from completed consultations",
      `<div class="panelbody stack">${selectVisit(list, "Prescription / token")}${
        v
          ? `${v.attachment ? act("viewRxAttachment", [v.id], "Open handwritten prescription", "outline", "file") : ""}${table(
              ["Prescribed medicine", "Prescribed / filled", "Stock on hand", "Action"],
              v.rx.map((r, i) => [
                `<strong>${E(r.name)}</strong><small class="cell-note">${E(rxDirections(r) || r.instructions)}</small>`,
                E(r.qty + " / " + (r.dispensed ? r.qty : r.dispensedQty || 0)),
                `<strong class="num">${state.stock.filter((batch) => batch.name.toLowerCase() === r.name.toLowerCase() && batch.expiry >= today()).reduce((sum, batch) => sum + batch.qty, 0)}</strong>`,
                r.dispensed
                  ? status("completed")
                  : v.checkout
                    ? status("closed")
                    : act(
                        "dispenseLine",
                        [v.id, i],
                        "Dispense from batch",
                        "outline sm",
                      ),
              ]),
            )}<div class="notice">Dispensed items are added to the patient’s visit bill. Confirm any external purchases at reception.</div>${(
              v.dispensings || []
            )
              .filter((x) => x.id && x.qty > (x.returned || 0))
              .map((x) =>
                act(
                  "returnItem",
                  [v.id, x.id],
                  "Return " + (v.rx[x.line]?.name || "item"),
                  "outline sm",
                ),
              )
              .join("")}${link("journey", "Visit journey", "outline", "file")}`
          : '<div class="empty">No prescriptions pending. Complete a consultation with a medicine entry.</div>'
      }</div>`,
    )}${panel(
      "Inventory summary",
      "Batch-controlled stock",
      `<div class="panelbody stack">${kpi(
        "Stock units",
        state.stock.reduce((s, m) => s + m.qty, 0),
        "Across stocked medicines",
        "pill",
      )}${kpi("Low stock", role === "owner" ? state.metrics.lowStock : state.stock.filter((m) => m.qty < 10).length, "Fewer than 10 units", "chart")}</div>`,
    )}</div>${panel(
      "Medicine inventory",
      "Manage quantities and batch details",
      table(
        [
          "Medicine",
          "Batch",
          "Expiry",
          "Price",
          "Available",
          "Quarantined",
          "Supplier",
          "",
        ],
        state.stock.map((m) => [
          E(m.name),
          E(m.batch),
          E(m.expiry),
          money(m.price),
          E(m.qty),
          E(m.quarantined || 0),
          E(m.supplier || "—"),
          act("restock", [m.id], "Adjust stock", "outline sm"),
        ]),
      ),
    )} `
  );
}
function lab() {
  const orders = state.visits.flatMap((visit) => visit.lab.map((order) => ({ visit, order })));
  const entry = orders.find(({ order }) => order.id === selectedLabOrder) ||
    orders.find(({ order }) => ["collected", "pending", "recollect"].includes(order.status)) || orders[0];
  if (!entry) return head("Laboratory order & result entry", "", "") +
    panel("Investigation worklist", "", '<p class="empty">No investigation orders have been placed.</p>');
  const { visit, order } = entry;
  selectedLabOrder = order.id;
  const subtitle = [pOf(visit).name, visit.token, order.name, order.accession].filter(Boolean).join(" · ");
  const orderPicker = `<div class="field lab-picker"><label for="lab-order">Investigation order</label><select id="lab-order">${orders.map(({ visit, order }) => `<option value="${E(order.id)}" ${order.id === selectedLabOrder ? "selected" : ""}>${[visit.token, pOf(visit).name, order.name, order.status].filter(Boolean).map(E).join(" · ")}</option>`).join("")}</select></div>`;
  const canEnter = order.status === "collected" || (order.external && order.status === "pending");
  const cbc = /\bCBC\b|complete blood count/i.test(order.name);
  const resultView = canEnter
    ? panel(cbc ? "CBC parameters" : "Result entry", "", `<form class="panelbody stack" data-form="labResult" data-id="${E(visit.id + "|" + order.id)}">
        ${cbc ? `<div class="formgrid">${field("haemoglobin", "Hemoglobin (include units)")}${field("wbc", "WBC count (include units)")}</div>` : ""}
        ${field("result", "Result / notes", "", "textarea", { required: !cbc })}
        <div class="formgrid">${field("units", "Units")}${field("referenceRange", "Reference range")}${field("source", "External source / laboratory")}</div>
        ${checkField("critical", "Flag for immediate clinical escalation")}
        <div class="field"><label for="lab-result-file">Attach report (PDF, PNG or JPEG up to 500 KB)</label><input id="lab-result-file" name="attachment" type="file" accept="application/pdf,image/png,image/jpeg"></div>
        <div class="form-error" role="alert" tabindex="-1" hidden></div><div class="actions end-actions">${order.status === "collected" ? act("rejectSample", [visit.id, order.id], "Reject sample & request re-collection", "outline") : ""}<button class="btn accent">Submit for verification</button></div></form>`, status(order.status))
    : panel("Order status", "", `<div class="panelbody stack">${order.result ? `<p class="record-note">${E([order.result, order.units, order.referenceRange].filter(Boolean).join("\n"))}</p>` : '<p class="muted">Result entry opens after sample collection.</p>'}<div class="actions">${labControls(visit, order)}${order.attachment ? act("viewAttachment", [visit.id, order.id], "Open report", "outline") : ""}</div></div>`, status(order.status));
  return `<div class="lab-workspace">${head("Laboratory order & result entry", subtitle)}${orderPicker}${resultView}</div>`;
}
function bookingForm(source = "Reception", v = null, type = "Consultation") {
  let p = v ? pOf(v) : {};
  return `<div class="formgrid">${field("name", "Patient full name", p.name || "", "text", { required: true })}${field("phone", "Mobile number", p.phone || "", "tel", { required: true, pattern: "[0-9]{10}" })}${field("age", "Age", p.age ?? "", "number", { min: 0, max: 120, required: true })}${field("gender", "Gender", p.gender || "Prefer not to say", "select", { values: ["Prefer not to say", "Female", "Male", "Other"] })}${field("date", "Appointment date", v?.date || (source === "Website" ? today() : calDate), "date", { required: true })}${field("time", "Appointment time", v?.time || "13:00", "time", { required: true })}${source === "Website" ? "" : field("source", "Booking channel", v?.source || source, "select", { values: ["Reception", "Website", "WhatsApp", "AI call"] })}${field("doctor", "Doctor", v?.doctor || state.settings.doctor, "select", { values: doctorNames() })}${field("visitType", "Visit type", v?.visitType || type, "select", { values: ["Consultation", "Follow-up", "Walk-in"] })}<label class="check full"><input type="checkbox" name="consent" ${p.consent ? "checked" : ""}> Patient consents to transactional appointment messages</label><label class="check full"><input type="checkbox" name="promo" ${p.promo ? "checked" : ""}> Separate opt-in for clinic announcements (optional)</label></div>`;
}
function messages() {
  return (
    head(
      "Patient communication",
      "Review administrative notification events.",
    ) +
    panel(
      "Notification outbox",
      "Queue, delivery and callback status",
      table(
        ["Patient", "Trigger", "Status", "Time"],
        state.messages.map((m) => [
          E(state.patients.find((p) => p.id === m.patient)?.name || "Patient"),
          E(m.kind),
          E(m.status),
          E(m.at),
        ]),
      ),
    ) +
    `<div style="margin-top:20px">${callbackPanel()}</div>`
  );
}
function reports() {
  const visits = state.visits;
  const collected = visits.reduce((total, visit) => total + (visit.paid || 0), 0);
  const outstanding = visits.filter((visit) => visit.status === "completed")
    .reduce((total, visit) => total + balance(visit), 0);
  const charges = new Map([["Consultation", 0], ["Pharmacy", 0], ["Laboratory", 0]]);
  const sources = new Map([["Website", 0], ["Reception", 0], ["WhatsApp", 0], ["AI call", 0]]);
  for (const visit of visits) {
    const source = visit.source || "Other";
    sources.set(source, (sources.get(source) || 0) + 1);
    for (const charge of visit.charges) {
      const department = charge.dept || "Other";
      charges.set(department, (charges.get(department) || 0) + charge.amount);
    }
  }
  const metrics = [
    ["Visits", visits.length, "Appointments on record"],
    ["Payments received", money(collected), "Net recorded payments"],
    ["Outstanding", money(outstanding), "Completed visits"],
    ["Patients", state.metrics?.patients ?? state.patients.length, "Unique patient records"],
  ];
  return `<div class="report-page">${head(role === "owner" ? "Reports & staff directory" : "Reports", "All dates", act("exportFinance", [], "Export finance CSV", "outline", "file"))}
    <dl class="report-summary" aria-label="Clinic totals">${metrics.map(([label, value, detail]) => `<div><dt>${label}</dt><dd class="num">${E(value)}</dd><small>${detail}</small></div>`).join("")}</dl>
    <div class="gridEqual report-tables">${panel("Billed by department", "Charges raised for clinic services", table(["Department", "Amount"], [...charges].map(([department, amount]) => [E(department), `<span class="num">${money(amount)}</span>`])))
    }${panel("Appointments by source", "Where patients booked", table(["Source", "Appointments"], [...sources].map(([source, count]) => [source === "AI call" ? "Telephone" : E(source), `<span class="num">${E(count)}</span>`])))}</div>${role === "owner" ? staffDirectory() : ""}</div>`;
}
function tv() {
  const entries = queue();
  const currentTokens = entries.filter((v) => ["called", "consulting"].includes(v.status));
  const upcoming = entries.filter((v) => v.status === "waiting").slice(0, 6);
  const tokenCard = (visit) => `<div class="queue-token"><strong class="num">${E(visit.token)}</strong><div><b>Room ${E(visit.room || state.settings.room)}</b><small>${visit.status === "consulting" ? "In consultation" : "Please proceed"}</small></div></div>`;
  return `<main class="screen queue-display"><header class="queue-display-header"><div><h1>${E(state.settings.clinic)} <span>— Queue display</span></h1><p>Wait for your token to be called before proceeding.</p></div><time class="num" id="tvclock">${E(clinicTime())} IST</time></header>
    <div class="queue-display-grid"><section class="queue-current" aria-labelledby="now-serving"><h2 id="now-serving">Now serving</h2>${currentTokens.map(tokenCard).join("") || '<div class="queue-token"><strong>—</strong><div><b>Please wait</b><small>The next token will be called shortly.</small></div></div>'}</section>
    <section class="queue-next panel" aria-labelledby="upcoming-tokens"><h2 id="upcoming-tokens">Up next</h2>${upcoming.length ? `<ol>${upcoming.map((v) => `<li><strong class="num">${E(v.token)}</strong><span>Room ${E(v.room || state.settings.room)}</span></li>`).join("")}</ol>` : '<p class="empty">No tokens waiting</p>'}</section></div>
    <footer class="queue-display-footer"><span id="tv-connection" role="status">${connected ? "Keep your token ready." : "Connection lost · shown tokens may be out of date."}</span><div class="actions">${act("enableAudio", [], speechOn ? "Audio enabled" : "Enable announcements", "outline", "volume")}${act("fullscreen", [], "Full screen", "outline", "monitor")}${link("website", "Clinic website", "outline")}</div></footer></main>`;
}
function schedule() {
  let a = state.visits
    .filter((v) => v.date === calDate)
    .sort((x, y) => x.time.localeCompare(y.time));
  return (
    head("My schedule", "Appointments for the assigned doctor.") +
    panel(
      dateLabel(calDate),
      "Read-only schedule",
      `<div class="toolbar">${act("dateShift", [-1], "Previous", "outline sm")}<input id="caldate" type="date" class="search" value="${E(calDate)}">${act("dateShift", [1], "Next", "outline sm")}${act("dateToday", [], "Today", "ghost sm")}</div>${table(
        ["Time", "Patient", "Token", "Status"],
        a.map((v) => [
          E(v.time),
          E(pOf(v).name),
          E(v.token || "—"),
          status(v.status),
        ]),
      )}`,
    )
  );
}
function nursing() {
  const waiting = queue();
  const visit = waiting.find((v) => v.id === selected) || waiting[0];
  if (visit) selected = visit.id;
  const worklist = panel("Assessment queue", "", `<div class="panelbody encounter-choices">${waiting.map((v) => {
    const patient = pOf(v);
    return `<button type="button" class="encounter-choice" data-act="choose" data-args="${E(JSON.stringify([v.id]))}" aria-pressed="${v.id === selected}"><span class="between"><strong class="num">${E(v.token)}</strong><span class="workspace-tag ${v.vitalsRecorded ? "success" : "warning"}">${v.vitalsRecorded ? "Vitals recorded" : "Awaiting vitals"}</span></span><strong>${E(patient.name)}</strong><small>${E(v.doctor)} · Room ${E(v.room || state.settings.room)}</small></button>`;
  }).join("") || '<p class="empty">No patients are waiting for assessment.</p>'}</div>`, `<span class="workspace-tag info">${waiting.length}</span>`);
  if (!visit) return head("Nursing worklist", "Record vitals for checked-in patients.") + worklist;
  const patient = pOf(visit);
  const allergy = patient.allergies;
  const flagged = allergy && !["not recorded", "none", "none known", "n/a"].includes(allergy.toLowerCase().trim());
  const values = [["bp", "Blood pressure", "text"], ["pulse", "Pulse", "number"], ["temp", "Temperature (°C)", "text"], ["spo2", "Oxygen saturation (%)", "text"], ["weight", "Weight (kg)", "number"], ["height", "Height (cm)", "text"]];
  const form = `<form class="panelbody stack" data-form="vitals" data-id="${E(visit.id)}">
    ${flagged ? `<div class="notice clinical-alert"><strong>Allergy alert</strong> · ${E(allergy)}</div>` : ""}
    <div class="formgrid">${values.map(([name, label, type]) => field(name, label, visit[name] ?? "", type, name === "weight" ? { min: 0, step: "0.1" } : name === "pulse" ? { min: 0, max: 300 } : {})).join("")}</div>
    ${field("assessmentNote", "Assessment observations", visit.assessmentNote || "", "textarea")}
    <div class="form-error" role="alert" tabindex="-1" hidden></div>
    <div class="actions end-actions">${link("journey", "Visit journey", "outline", "file")}<button class="btn accent">Save vitals</button></div>
  </form>`;
  return `${head("Nursing worklist", "Record observations before consultation.")}<div class="nursing-workspace">${worklist}${panel(patient.name + " · Token " + visit.token, [patient.id, patient.age != null ? patient.age + " years" : "", visit.doctor].filter(Boolean).join(" · "), form)}</div>`;
}
function finance() {
  let a = state.visits.filter((v) => v.status === "completed"),
    paid = a.reduce((n, v) => n + v.paid, 0),
    due = a.reduce((n, v) => n + balance(v), 0);
  return (
    head(
      "Finance workspace",
      "Payments and reconciliation without clinical notes.",
      act("exportFinance", [], "Export finance CSV", "outline", "file"),
    ) +
    `<div class="kpis">${kpi("Recorded payments", money(paid), "All dates", "money")}${kpi("Outstanding", money(due), "Completed visits", "receipt")}${kpi("Invoices", a.length, "Completed consultations", "file")}</div>${panel(
      "Payment register",
      "Financial information only",
      table(
        ["Visit", "Date", "Patient", "Billed", "Paid", "Balance", ""],
        a.map((v) => [
          E(v.id),
          E(v.date),
          E(pOf(v).name),
          money(sum(v)),
          money(v.paid),
          money(balance(v)),
          act("goVisit", [v.id, "billing"], "Open", "outline sm"),
        ]),
      ),
    )} `
  );
}
function go(r) {
  if (!canRoute(r)) {
    notify("This workspace does not have access to that screen.");
    return;
  }
  if (location.hash === "#" + r) {
    route = r;
    render();
    return;
  }
  location.hash = r;
}
function onRoute() {
  let requested =
    location.hash.slice(1) || (role ? ROLES[role].home : "website");
  route = canRoute(requested) ? requested : role ? ROLES[role].home : "website";
  if (requested !== route) history.replaceState(null, "", "#" + route);
  filter = "";
  close();
  render();
  window.scrollTo(0, 0);
}
window.addEventListener("hashchange", onRoute);
function speak(a) {
  if (!a || !("speechSynthesis" in window)) return;
  try {
    speechSynthesis.cancel();
    let text =
      a.lang === "hi-IN"
        ? `टोकन नंबर ${a.token}, कृपया कमरा नंबर ${a.room} में आएं।`
        : `Token ${a.token}, please proceed to room ${a.room}.`;
    let u = new SpeechSynthesisUtterance(text);
    u.lang = a.lang;
    u.rate = 0.85;
    speechSynthesis.speak(u);
  } catch {}
}
function profile(id) {
  let p = state.patients.find((p) => p.id === id);
  if (!p) return;
  let clinical = role === "doctor";
  modal(
    p.name,
    `<div class="stack">${person(p)}<div class="notice">Age ${E(p.age)} · ${E(p.gender)}${clinical ? " · Allergy: " + E(p.allergies) : ""}</div>${clinical ? `<h3>Clinical timeline</h3>${historyHTML(id)}` : `<small>Transactional consent: ${p.consent ? "Opted in" : "Not opted in"}</small>${act("editPatient", [id], "Edit registration", "outline", "users")}`}<h3>Visits</h3>${state.visits
      .filter((v) => v.patient === id)
      .map(
        (v) =>
          `<div class="listrow"><div class="grow">${E(dateLabel(v.date))} · ${E(v.id)}<small style="display:block">${E(v.status)}</small></div>${act("visit", [v.id], "Details", "ghost sm")}</div>`,
      )
      .join("")}</div>`,
  );
}
function visit(id) {
  let v = V(id);
  if (!v) return;
  modal(
    "Visit " + id,
    `<div class="stack">${person(pOf(v))}<div>${status(v.status)} <span class="tag">${E(v.token || "Not checked in")}</span></div><div>${E(dateLabel(v.date))} · ${E(v.time)} · ${E(v.source)}</div>${role === "doctor" ? `<div><strong>Clinical notes</strong><p>${E(v.notes || "No notes yet")}</p></div><div><strong>Prescription</strong><p>${E(v.rx.map((r) => r.name + " — " + r.instructions).join("; ") || "No prescription")}</p></div>${v.status === "completed" ? act("amend", [v.id], "Add clinical amendment", "outline sm") + (v.amendments || []).map((a) => `<div class="notice"><strong>${E(a.reason)}</strong><p>${E(a.notes)}</p><small>${E(a.actor)} · ${E(new Date(a.at).toLocaleString("en-IN"))}</small></div>`).join("") : ""}${v.attachment ? act("viewAttachment", [v.id, "rx"], "Open scanned prescription", "outline sm") : ""}${v.lab.map((l) => `<div class="listrow"><div class="grow">${E(l.name)}<small>${E(l.result || "")} · ${E(l.status)}</small></div>${l.attachment ? act("viewAttachment", [v.id, l.id], "Report", "outline sm") : ""}</div>`).join("")}` : `<div><strong>Visit progress</strong><p>${v.checkout ? "Checked out" : v.status === "completed" ? "Consultation completed" : E(v.status)}</p><p>Balance ${money(balance(v))}</p></div><div class="actions">${v.token ? act("printToken", [v.id], "Print token", "outline", "print") + act("issuePortal", [v.id], "Issue portal code", "outline sm") : ""}${v.status === "completed" ? act("printBill", [v.id], "Print bill", "outline", "print") : ""}</div>`}</div>`,
  );
}
function download(name, text, type) {
  let a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
function patientForm(p = {}) {
  return `<div class="formgrid">${field("name", "Full name", p.name || "", "text", { required: true })}${field("phone", "Mobile", p.phone || "", "tel", { required: true, pattern: "[0-9]{10}" })}${field("age", "Age", p.age ?? "", "number", { required: true, min: 0, max: 120 })}${field("gender", "Gender", p.gender || "Prefer not to say", "select", { values: ["Prefer not to say", "Female", "Male", "Other"] })}<label class="check full"><input type="checkbox" name="consent" ${p.consent ? "checked" : ""}> Transactional message consent</label><label class="check full"><input type="checkbox" name="promo" ${p.promo ? "checked" : ""}> Separate promotional opt-in</label></div>`;
}
async function attachment(file) {
  if (!file?.size) return null;
  if (
    file.size > 500000 ||
    !["application/pdf", "image/png", "image/jpeg"].includes(file.type)
  )
    throw Error("Choose a PDF, PNG or JPG below 500 KB.");
  return new Promise((ok, no) => {
    let r = new FileReader();
    r.onload = () => ok({ name: file.name, data: r.result });
    r.onerror = no;
    r.readAsDataURL(file);
  });
}
