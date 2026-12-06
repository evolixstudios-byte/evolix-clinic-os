let bookingDraft = {},
  bookingConfirmation = null,
  slotRequest = 0,
  tourData = null,
  tourView = 0,
  tourPlaying = false,
  tourTimer,
  tourAdvancing = false;
const clinicDateAfter = (days) => {
  const date = new Date(today() + "T12:00:00Z");
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};
function publicDock() {
  const items = [
    ["website", "home", "Home"],
    ["clinicians", "doctor", "Clinicians"],
    ["book", "calendar", "Book"],
    ["portal", "file", "Portal"],
  ];
  return `<nav class="mobile-dock" aria-label="Patient shortcuts">${items.filter(([id]) => canRoute(id))
    .map(([id, icon, label]) => `<a href="#${id}" ${route === id ? 'aria-current="page"' : ""} ${id === "book" ? 'class="dock-primary"' : ""}>${I(icon)}<span>${label}</span></a>`)
    .join("")}</nav>`;
}
function publicNav() {
  const s = state.settings;
  if (s.portrait && route !== "kiosk") return clinicProfileNav(s);
  const workspaceLinks = s.preview ? "" : `<a href="#portal" class="staff-link">Patient portal</a><a class="staff-link" href="${E(s.staffUrl || "#roles")}">Staff sign in</a>`;
  return `<div class="public-nav-wrap"><nav class="public-nav" aria-label="Clinic website"><a href="#website" class="clinic-site-brand" aria-label="Clinic home"><span class="mark">${I("heart")}</span><strong>${E(s.clinic)}</strong></a><div class="navlinks"><a href="#clinicians">Clinicians</a>${workspaceLinks}<a class="btn outline" href="#book">${s.disableOnlineBooking ? "Appointments" : "Book appointment"}</a></div></nav></div>`;
}
function patientWebsiteClass() {
  return "public patient-surface" + (state.settings.portrait ? " badshah-website" : "");
}
function publicFooter() {
  const s = state.settings;
  const services = s.preview ? "" : `<a href="#portal">Patient portal</a>${s.enableKiosk ? '<a href="#kiosk">Arrival check-in</a>' : ""}<a href="#tv">Waiting room</a><a href="#patientchat">Guided booking</a>${walkthroughEnabled ? '<a href="#tour">Sample visit workflow</a>' : ""}<a href="${E(s.staffUrl || "#roles")}">Staff access</a>`;
  return `<footer class="public-footer"><div><strong>${E(s.clinic)}</strong>${s.address ? `<address>${E(s.address)}</address>` : ""}${s.phone ? `<a href="tel:${E(s.phone)}">${E(s.phone)}</a>` : ""}</div><div class="actions"><a href="#privacy">Appointment privacy</a>${services}</div></footer>${publicDock()}`;
}
function publicClinicians() {
  return `<main class="${patientWebsiteClass()}">${publicNav()}<div class="patient-page clinician-directory"><a class="plain-link" href="#website">← Clinic home</a><h1>Clinician directory</h1>
    <div class="field directory-search"><label for="clinician-search">Search clinicians</label><input type="search" id="clinician-search" placeholder="Enter a clinician’s name"></div>
    <div class="clinician-list">${(state.settings.clinicians || []).map((c) => publicClinicianCard(c, "Book consultation")).join("")}</div>
    <p class="empty" id="clinician-empty" aria-live="polite" hidden>No clinicians matched your search.</p></div>${publicFooter()}</main>`;
}
function publicClinicianCard(clinician, button) {
  const available = !state.settings.disableOnlineBooking && !setupRequired;
  const credentials = clinician.name === state.settings.doctor ? state.settings.qualification : "";
  return `<article class="panel clinician-list-item" data-clinician="${E(clinician.name)}"><span class="doctor-avatar" aria-hidden="true">${E(initials(clinician.name))}</span><div><h3>${E(clinician.name)}</h3><p>${credentials ? E(credentials) + " · " : ""}Consultation${available ? " · " + money(clinician.fee) : ""}</p>${available && clinician.room ? `<small>Room ${E(clinician.room)}</small>` : ""}</div>${available ? act("bookClinician", [clinician.name], button, "outline") : ""}</article>`;
}
function clinicProfileNav(s) {
  const sections = route === "website"
    ? `<button type="button" data-scroll="clinic-doctor-title">Our doctor</button><button type="button" data-scroll="clinic-services-title">Services</button><button type="button" data-scroll="clinic-visit-title">Visiting the clinic</button>`
    : `<a href="#website">Clinic home</a><a href="#clinicians">Clinicians</a>`;
  const portalLink = s.preview ? "" : '<a href="#portal">Patient portal</a>';
  return `<header class="clinic-site-header"><div class="clinic-site-width clinic-site-nav">
    <a href="#website" class="clinic-site-brand"><strong>${E(s.clinic)}</strong></a>
    <nav class="clinic-main-nav" aria-label="Main navigation">${sections}${portalLink}</nav>
    <a class="btn accent clinic-nav-book" href="#book">Appointments</a>
    <details class="clinic-mobile-menu"><summary aria-label="Clinic menu">${I("menu")}</summary><nav aria-label="Mobile navigation">${sections}${portalLink}</nav></details>
  </div></header>`;
}
function clinicProfileWebsite(s) {
  const bookingOpen = !setupRequired && !s.disableOnlineBooking;
  const phone = s.phone ? `<a href="tel:${E(s.phone)}">${E(s.phone)}</a>` : "";
  const hours = s.opens && s.closes ? `${bookingTime(s.opens)} – ${bookingTime(s.closes)} IST` : "";
  const details = [s.address && ["Address", `<address>${E(s.address)}</address>`], phone && ["Reception", phone], hours && ["Clinic hours", E(hours)]].filter(Boolean);
  const appointmentLabel = bookingOpen ? "Book an appointment" : "Appointment information";
  const appointment = link("book", appointmentLabel, "accent", "calendar");
  return `<main class="${patientWebsiteClass()}">${clinicProfileNav(s)}
    <section class="clinic-profile-hero clinic-site-width" aria-labelledby="clinic-heading">
      <div class="clinic-profile-header">
        <h1 id="clinic-heading">Consultations <span>with ${E(s.doctor)}</span></h1><p>In-person consultations and follow-up appointments at ${E(s.clinic)}.</p>
        <div class="actions">${appointment}<button type="button" class="clinic-text-action" data-scroll="clinic-doctor-title">Meet your doctor ${I("arrow")}</button></div>
      </div>
      ${s.heroImage ? `<figure class="clinic-hero-media"><img src="${E(s.heroImage)}" alt="Illustration of a doctor’s consultation office" width="1448" height="1086" fetchpriority="high"><figcaption>Illustrative image</figcaption></figure>` : ""}
    </section>
    <div class="clinic-site-width clinic-profile-content">
      <section class="clinic-doctor-profile" aria-labelledby="clinic-doctor-title"><img src="${E(s.portrait)}" alt="Portrait of ${E(s.doctor)}" width="640" height="640" loading="lazy"><div><h2 id="clinic-doctor-title" tabindex="-1">${E(s.doctor)}</h2>${s.qualification ? `<p class="clinic-qualification">${E(s.qualification)}</p>` : ""}<a class="clinic-text-action" href="#clinicians">Clinician directory ${I("arrow")}</a></div></section>
      <section class="clinic-visit-info" aria-labelledby="clinic-services-title"><h2 id="clinic-services-title" tabindex="-1">Clinic services</h2>
        <ul class="clinic-visit-steps"><li><strong>In-person consultations</strong><p>Discuss your health concerns with ${E(s.doctor)}.</p></li><li><strong>Follow-up appointments</strong><p>Review your progress and discuss next steps in your care.</p></li></ul>
      </section>
      <section class="clinic-visit-info clinic-visit-section" aria-labelledby="clinic-visit-title"><div><h2 id="clinic-visit-title" tabindex="-1">Visiting the clinic</h2>${details.length ? `<dl>${details.map(([label, value]) => `<div><dt>${label}</dt><dd>${value}</dd></div>`).join("")}</dl>` : ""}</div>
        <div><ol class="clinic-visit-steps"><li><strong>Before you arrive</strong><p>${bookingOpen ? "Book a time and save your booking reference." : "Online booking is currently paused."}</p></li><li><strong>At reception</strong><p>If you have a booking, show your reference and confirm your mobile number to check in.</p></li></ol>
        ${!s.preview ? '<a class="clinic-text-action" href="#portal">Open the patient portal ' + I("arrow") + '</a>' : ""}</div>
      </section>
    </div>${publicFooter()}</main>`;
}
function website() {
  const s = state.settings;
  if (s.portrait) return clinicProfileWebsite(s);
  return `<main class="public patient-surface">${publicNav()}<div class="patient-home-grid">
    <div class="patient-home-intro"><section class="patient-hero"><h1><span class="patient-desktop-title">${E(s.clinic)}</span><span class="patient-mobile-title">Outpatient care &amp; appointments</span></h1><p>Book a consultation or follow-up and bring your booking reference when you arrive.</p>
      ${s.address || s.phone || (s.opens && s.closes) ? `<dl class="patient-contact panel">${s.address ? `<div><dt>Clinic address</dt><dd>${E(s.address)}</dd></div>` : ""}${s.phone ? `<div><dt>Clinic phone</dt><dd><a href="tel:${E(s.phone)}">${E(s.phone)}</a></dd></div>` : ""}${s.opens && s.closes ? `<div><dt>Clinic booking hours</dt><dd>${E(bookingTime(s.opens))} – ${E(bookingTime(s.closes))}</dd></div>` : ""}</dl>` : ""}
      <div class="actions"><a class="btn outline" href="#clinicians">Find a clinician</a>${s.phone ? `<a href="tel:${E(s.phone)}" class="btn ghost">Call clinic</a>` : ""}</div></section>
      <section class="home-clinicians"><div class="between"><h2>Consultants</h2><a class="plain-link" href="#clinicians">View all</a></div>${(s.clinicians || []).slice(0, 3).map((c) => publicClinicianCard(c, "Book")).join("")}</section>
    </div><div class="home-booking-panel">${bookingPanel()}</div>
    </div>${publicFooter()}</main>`;
}
function bookingPage() {
  return `<main class="${patientWebsiteClass()}">${publicNav()}<div class="patient-page patient-book-page">${bookingPanel()}</div>${publicFooter()}</main>`;
}
function bookingPanel() {
  const s = state.settings;
  const heading = route === "book" ? "h1" : "h2";
  const chosen = (s.clinicians || []).find((c) => c.name === bookingDraft.doctor) || { name: s.doctor, fee: s.fee };
  if (bookingConfirmation) {
    const confirmation = bookingConfirmation;
    const summary = [["Patient", bookingDraft.name], ["Date", dateLabel(confirmation.date)], ["Time", bookingTime(confirmation.time)], ["Clinician", chosen.name], ["Clinic", s.clinic]];
    return `<section class="panel patient-book-card patient-confirmation"><div class="success-icon">${I("check")}</div><h1>Appointment booked</h1><p>Show this reference at reception to receive your queue token.</p><div class="patient-reference"><div><small>Booking reference</small><strong class="num">${E(confirmation.id)}</strong></div>${act("copyBooking", [], "Copy reference", "outline")}</div><dl class="patient-summary">${summary.map(([name, value]) => `<div><dt>${E(name)}</dt><dd>${E(value)}</dd></div>`).join("")}</dl><div class="notice">Bring the mobile number you used for this appointment. Pay at the clinic.</div><div class="actions">${s.enableKiosk ? link("kiosk", "Check in at arrival", "accent") : link("website", "Back to clinic", "accent")}${act("bookAnother", [], "Book another visit", "outline")}</div></section>`;
  }
  if (setupRequired || s.disableOnlineBooking) return `<section class="panel patient-book-card"><${heading}>Book an appointment</${heading}><p class="notice warn">${s.preview ? "This is a local website preview. Online appointments are unavailable here." : s.portrait && !s.phone ? "Online appointments will open after the clinic confirms its booking details." : "Online booking is currently unavailable. Contact the clinic for appointments."}</p></section>`;
  const day = bookingDraft.date || clinicDateAfter(1);
  const dateButtons = [0, 1, 2].map((offset) => {
    const date = clinicDateAfter(offset);
    return `<button type="button" class="btn ${date === day ? "accent" : "outline"}" aria-pressed="${date === day}" data-act="bookingDay" data-args="${E(JSON.stringify([date]))}">${E(dateLabel(date).split(" ").slice(0, 2).join(" "))}</button>`;
  }).join("");
  return `<section class="panel patient-book-card" id="appointment-booking"><div class="between"><${heading}>Book an appointment</${heading}><span class="workspace-tag info">Pay at clinic</span></div>
    <form class="stack" data-form="websiteBook">
      <div class="formgrid">${field("doctor", "Clinician", chosen.name, "select", { values: doctorNames() })}${field("visitType", "Visit type", bookingDraft.visitType || "Consultation", "select", { values: ["Consultation", "Follow-up"] })}</div>
      <div class="field"><label for="public-date">Appointment date</label><input type="date" id="public-date" name="date" min="${today()}" max="${clinicDateAfter(90)}" value="${E(day)}" required></div>
      <div class="appointment-days" aria-label="Quick dates">${dateButtons}</div>
      <fieldset class="appointment-slots"><legend>Available times</legend><div id="public-slots" aria-live="polite"><p class="summary-note">Checking available appointments…</p></div></fieldset>
      <div class="formgrid">${field("name", "Patient full name", bookingDraft.name || "", "text", { required: true })}${field("phone", "Mobile number", bookingDraft.phone || "", "tel", { required: true, pattern: "[0-9]{10}" })}${field("age", "Age in years", bookingDraft.age || "", "number", { required: true, min: 0, max: 120 })}${field("gender", "Gender", bookingDraft.gender || "Prefer not to say", "select", { values: ["Prefer not to say", "Female", "Male", "Other"] })}</div>
      <div class="booking-consents"><label class="check"><input name="privacyAccepted" type="checkbox" required ${bookingDraft.privacyAccepted ? "checked" : ""}><span>I agree to the clinic using these details for this appointment. <a href="#privacy">Read the privacy notice</a>.</span></label><label class="check"><input type="checkbox" name="consent" ${bookingDraft.consent ? "checked" : ""}><span>The clinic may contact me about this appointment (optional).</span></label></div>
      <div class="form-error" role="alert" tabindex="-1" hidden></div><button class="btn full-button" type="submit" disabled>Confirm my appointment</button><p class="summary-note">Consultation fee <strong>${money(chosen.fee)}</strong> · For urgent concerns, contact the clinic directly.</p>
    </form></section>`;
}
const bookingTime = (time) => /^\d{2}:\d{2}$/.test(time) ? clinicTime(new Date(`${today()}T${time}:00+05:30`)) : (time || "—");
async function loadPublicSlots(day) {
  const container = $("public-slots");
  const doctor = $("f_doctor")?.value || state.settings.doctor;
  if (!container) return;
  const request = ++slotRequest;
  const submit = container.closest("form").querySelector('button[type="submit"]');
  submit.disabled = true;
  if (!$("public-date").validity.valid) {
    container.textContent = "Choose an appointment date to see available times.";
    return;
  }
  container.innerHTML = '<p class="summary-note">Checking available times…</p>';
  try {
    const available = await api(
      "/availability?date=" +
        encodeURIComponent(day) +
        "&doctor=" +
        encodeURIComponent(doctor),
    );
    if (
      !container.isConnected || request !== slotRequest ||
      $("public-date")?.value !== day ||
      $("f_doctor")?.value !== doctor
    )
      return;
    container.innerHTML = available.slots.length
      ? `<div class="slot-grid">${available.slots.map((time) => `<label class="slot-option"><input type="radio" name="time" value="${E(time)}" required ${bookingDraft.time === time ? "checked" : ""}><span>${E(bookingTime(time))}</span></label>`).join("")}</div>`
      : '<p class="notice">No available times on this date. Please choose another day.</p>';
    submit.disabled = !available.slots.length;
  } catch (error) {
    if (container.isConnected && request === slotRequest) container.textContent = error.message;
  }
}
function journeyStages(v) {
  return [
    ["Booked", true],
    ["Arrived", !!v.token],
    ["Assessment", !!v.vitalsRecorded],
    ["Consultation", v.status === "completed"],
    [
      "Services",
      v.status === "completed" && (v.serviceStatus
        ? v.serviceStatus.pharmacy !== "Awaiting dispensing" && !v.serviceStatus.labPending
        : (!v.rx.length || v.rx.every((r) => r.dispensed) || v.externalPurchase) &&
          (!v.lab.length || v.lab.every((l) => l.status === "verified"))),
    ],
    ["Paid", balance(v) === 0 && v.status === "completed"],
    ["Closed", !!v.checkout],
  ];
}
function invoiceHTML(v, patient, settings = state.settings, sample = false) {
  return `<article class="invoice"><div class="invoice-top"><div>${logo()}<div class="invoice-id">${E(settings.clinic)}${settings.address ? "<br>" + E(settings.address) : ""}${settings.phone ? "<br>" + E(settings.phone) : ""}</div></div><div style="text-align:right"><div class="invoice-label">${v.checkout && balance(v) === 0 ? "RECEIPT" : "INVOICE"}</div><h2>${v.checkout && balance(v) === 0 ? "Paid in full" : balance(v) > 0 ? "Payment due" : "Payment received"}</h2><div class="invoice-id">${E(v.invoice || "Draft · " + v.id)}</div></div></div><div class="invoice-patient"><div><small>BILLED TO</small><strong>${E(patient.name)}</strong><small>${E(patient.id)}${patient.phone ? " · " + E(patient.phone) : ""}</small></div><div style="text-align:right"><small>VISIT DATE</small><strong>${E(dateLabel(v.date))}</strong><small>${E(v.doctor)} · ${E(v.token || "Appointment")}</small></div></div>${table(
    ["Service", "Department", "Amount"],
    v.charges.map((c) => [E(c.name), E(c.dept), money(c.amount)]),
  )}<div class="invoice-totals"><div class="invoice-total-line"><span>Total charges</span><strong>${money(sum(v))}</strong></div><div class="invoice-total-line"><span>Payments received</span><strong>${money(v.paid)}</strong></div><div class="invoice-total-line balance"><span>Balance due</span><strong>${money(balance(v))}</strong></div></div><div class="invoice-footnote">${sample ? "Fictional product walkthrough. Not a real invoice, payment or prescription." : "Payment entries are recorded by the clinic. Keep this receipt for your records."}${v.externalPurchase ? "<br>Undispensed medicines were designated for external purchase." : ""}${v.followup ? "<br>Follow-up date: " + E(dateLabel(v.followup)) : ""}</div></article>`;
}
function billingServiceLabels(v) {
  const services = v.serviceStatus;
  return {
    Consultation: services?.consultation || (v.status === "completed" ? "Signed" : "Pending"),
    Pharmacy: services?.pharmacy || "No order",
    Laboratory: services?.labOrders ? (services.labPending ? "Result pending" : "Released") : "No order",
  };
}
function billingEncounters() {
  return state.visits
    .filter((v) => v.paid > 0 || !["cancelled", "no-show"].includes(v.status))
    .sort((a, b) => b.date.localeCompare(a.date));
}
function billingStatusTone(label) {
  if (["Signed", "Dispensed", "Released"].includes(label)) return "success";
  if (["Result pending", "Pending", "Awaiting dispensing"].includes(label)) return "warning";
  return "";
}
function billing() {
  const list = billingEncounters();
  const v = list.find((visit) => visit.id === selected) || list.find((visit) => !visit.checkout) || list[0];
  if (!v) return head("Billing & checkout", "", "") +
    panel("No encounters", "", '<div class="empty">No visits are awaiting billing.</div>');
  selected = v.id;
  const patient = pOf(v);
  const due = balance(v);
  const services = billingServiceLabels(v);
  const paymentState = due === 0 ? "Paid in full" : v.paid > 0 ? "Partially paid" : "Unpaid";
  const canRecord = due > 0 && (!v.checkout || v.checkoutWithDues) && canForm("payment");
  const canClose = v.status === "completed" && !v.checkout && canAct("checkout");
  const charges = table(["Item / department", "Status", "Amount"], v.charges.map((charge) => {
    const mixedLab = charge.dept === "Laboratory" && v.serviceStatus?.labPending > 0 && v.serviceStatus.labPending < v.serviceStatus.labOrders;
    const label = mixedLab ? "Posted" : services[charge.dept] || (charge.dept === "Adjustments" ? "Applied" : "Posted");
    return [`<strong>${E(charge.name)}</strong><small class="cell-note">${E(charge.dept === "Consultation" ? v.doctor : charge.dept)}</small>`, `<span class="workspace-tag ${billingStatusTone(label)}">${E(label)}</span>`, `<span class="num">${money(charge.amount)}</span>`];
  }));
  const latest = v.payments?.at(-1);
  const payments = (v.payments || []).map((entry) =>
    `<div class="payment-row"><div><strong>${E(entry.method)}</strong><small>${E(new Date(entry.at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" }))}${entry.reference ? " · " + E(entry.reference) : ""}</small></div><strong class="num">${money(entry.amount)}</strong></div>`,
  ).join("") || '<p class="muted">No payments recorded.</p>';
  return `<div class="checkout-screen">
    ${head("Billing & checkout", [`${patient.name} (${patient.id})`, v.token && "Token " + v.token, "Encounter " + v.id, v.invoice && "Invoice " + v.invoice].filter(Boolean).join(" · "), act("printBill", [v.id], v.checkout && !due ? "Print receipt" : "Print invoice", "outline", "print"))}
    <div class="checkout-status-grid">
      ${panel("Service status", "", `<div class="panelbody"><ul class="service-status-list">
        ${Object.entries(services).map(([department, type]) => `<li class="workspace-tag ${billingStatusTone(type)}">${department}: <span>${E(type)}</span></li>`).join("")}
        </ul>${v.serviceStatus?.labPending ? '<p class="summary-note">Lab results remain pending after checkout and appear in the patient portal after release.</p>' : ""}</div>`)}
      ${panel("Payment status", "", `<div class="panelbody">
        <div class="payment-status-total"><h3 class="workspace-tag ${due === 0 ? "success" : "warning"}">${paymentState}</h3><span class="num">${money(v.paid)} received${v.checkout ? " · Visit closed" : " · " + money(due) + " remaining"}</span></div>
        ${latest ? `<p class="summary-note num">Latest entry ${money(latest.amount)} · ${E(clinicTime(new Date(latest.at)))} IST · ${E(latest.method)}${latest.reference ? " · " + E(latest.reference) : ""}</p>` : ""}
        </div>`)}
    </div>
    <div class="checkout-grid">
      ${panel("Itemized charges", "", charges + `<dl class="checkout-totals">
        <div><dt>Net invoice total</dt><dd>${money(sum(v))}</dd></div>
        <div><dt>Payments received</dt><dd>${money(v.paid)}</dd></div>
        <div><dt>Balance due</dt><dd>${money(due)}</dd></div>
      </dl>`, `<span class="chart-note num">${E(v.invoice || "Invoice draft")}</span>`)}
      <div class="stack">
        ${panel(canRecord ? "Record payment" : "Checkout", "",
          `<div class="panelbody stack">
            ${canRecord ? `<form class="stack" data-form="payment" data-id="${E(v.id)}">
              <fieldset class="payment-method"><legend>Payment method</legend><div>${["UPI", "Cash", "Card"].map((method) => `<label><input type="radio" name="method" value="${method}" ${method === "UPI" ? "checked" : ""}><span>${method}</span></label>`).join("")}</div></fieldset>
              ${field("amount", "Amount (₹)", due, "number", { min: ".01", max: due, step: ".01", required: true })}
              ${field("reference", "Transaction reference (optional)")}
              <div class="form-error" role="alert" tabindex="-1" hidden></div>
              <button class="btn accent" type="submit">Record payment</button>
            </form>` : ""}
            <div class="actions checkout-actions">
              ${canClose ? act("checkout", [v.id], due > 0 ? "Close with balance due" : "Complete checkout", "outline", "check") : ""}
              ${link("journey", "Visit journey", "outline sm")}
              ${v.token && canAct("issuePortal") ? act("issuePortal", [v.id], "Issue portal code", "outline sm") : ""}
              ${role === "accounts" && !v.checkout && due > 0 ? act("financialAdjustment", [v.id, "discount"], "Apply discount", "outline sm") : ""}
              ${role === "accounts" && v.paid > 0 ? act("financialAdjustment", [v.id, "refund"], "Reverse payment", "outline sm") + act("financialAdjustment", [v.id, "creditRefund"], "Refund with credit", "outline sm") : ""}
            </div>
            ${!canRecord && !canClose && !v.checkout ? '<p class="summary-note">Checkout is handled at reception once consultation is complete.</p>' : ""}
          </div>`)}
        ${panel("Payment history", "", `<div class="panelbody">${payments}</div>`)}
      </div>
    </div>
  </div>`;
}

function results() {
  const orders = state.visits
    .flatMap((v) => v.lab.map((l) => ({ v, l })))
    .sort((a, b) => Number(!!a.l.reviewedAt) - Number(!!b.l.reviewedAt));
  return (
    head(
      "Results to review",
      "Track investigations through verification and clinician acknowledgement.",
      "",
      "CLINICAL FOLLOW-UP",
    ) +
    `<div class="kpis">${kpi("Awaiting review", orders.filter((x) => x.l.status === "verified" && !x.l.reviewedAt).length, "Verified reports", "file")}${kpi("In progress", orders.filter((x) => x.l.status !== "verified").length, "With the laboratory", "lab")}${kpi("Reviewed", orders.filter((x) => x.l.reviewedAt).length, "Acknowledged by a clinician", "check")}</div><div class="results-list">${orders.map(({ v, l }) => panel(l.name, pOf(v).name + " · " + v.id, `<div class="panelbody"><div class="between">${status(l.status)}<small>${E(dateLabel(v.date))}</small></div><p style="margin-top:18px;color:var(--muted);font-size:13px">${E(l.result || "The laboratory has not yet submitted this report.")}</p><div class="report-actions">${l.attachment ? act("viewAttachment", [v.id, l.id], "Open report", "outline", "file") : ""}${l.status === "uploaded" && state.settings.clinicianLabRelease ? act("verifyLab", [v.id, l.id], "Verify & release", "accent", "check") : ""}${l.critical ? '<span class="notice clinical-alert">Critical flag · follow clinic escalation procedure</span>' : ""}${l.status === "verified" && !l.reviewedAt ? act("reviewLab", [v.id, l.id], "Acknowledge result", "accent", "check") : ""}${l.reviewedAt ? "<small>Reviewed " + E(new Date(l.reviewedAt).toLocaleString("en-IN")) + "</small>" : ""}</div></div>`)).join("") || panel("No investigations yet", "Ordered tests will appear here", '<div class="empty">Results are linked to the originating encounter.</div>')}</div>`
  );
}
function visitAccessDenied() {
  const search = role === "reception" ? panel("Search within " + state.settings.clinic, "", `<form class="panelbody stack" data-form="deskSearch"><div class="field"><label for="scoped-search">Patient or visit reference</label><input id="scoped-search" name="query" type="search" maxlength="120" required></div><div class="actions"><button class="btn accent">Search</button></div></form>`) : "";
  return `<div class="access-denied">${search}<section class="panel access-status" role="alert">${I("shield")}<h1>Access denied</h1><p>This record is unavailable in ${E(state.settings.clinic)} with your current access. Check the reference and try again.</p><div class="actions">${link(ROLES[role].home, "Back to workspace", "outline")}</div></section></div>`;
}
function patientJourney() {
  const v = V(selected) || state.visits[0];
  if (!v)
    return (
      head(
        "Visit journey",
        "Select a patient encounter to view its progress.",
      ) +
      panel(
        "No encounters",
        "Book a visit to begin",
        '<div class="empty">Patient visits will appear here.</div>',
      )
    );
  selected = v.id;
  const patient = pOf(v);
  const lastPaidAt = v.payments?.at(-1)?.at;
  const stageTimes = [null, v.identityVerifiedAt, null, v.signedAt, null, lastPaidAt, v.checkedOutAt];
  const timeline = `<ol class="visit-timeline">${journeyStages(v).map(([title, done], index) => {
    const timestamp = stageTimes[index];
    return `<li><span class="visit-timeline-icon ${done ? "done" : ""}">${I(done ? "check" : "clock")}</span><div><strong>${E(title)}</strong><small>${timestamp ? E(clinicTime(new Date(timestamp))) + " IST" : index === 0 ? E(dateLabel(v.date) + " · " + bookingTime(v.time)) : done ? "Recorded" : "Pending"}</small></div><span class="workspace-tag ${done ? "success" : ""}">${done ? "Complete" : "Pending"}</span></li>`;
  }).join("")}</ol>`;
  return (
    head(
      "Visit journey · " + patient.name,
      [v.id, v.token, dateLabel(v.date), v.doctor].filter(Boolean).join(" · "),
      role === "reception" ? link("overview", "Back to reception", "outline") : "",
    ) +
    `<div class="journey-workspace">${panel("Encounter timeline", "", timeline)}<div class="stack">${panel(
      "Patient & appointment",
      "Confirm two identifiers before providing care",
      `<div class="panelbody stack">${person(pOf(v))}<div class="detail-grid">${[
        ["Visit reference", v.id],
        ["Appointment", dateLabel(v.date) + " · " + v.time],
        ["Clinician", v.doctor],
        ["Queue token", v.token || "Not checked in"],
        [
          "Arrival verified",
          v.identityVerifiedAt ? "Confirmed at reception" : "Awaiting arrival",
        ],
        [
          "Follow-up",
          v.followup ? dateLabel(v.followup) : "See clinical record",
        ],
      ]
        .map(
          ([n, value]) =>
            `<div class="detail-item"><span>${E(n)}</span><strong>${E(value)}</strong></div>`,
        )
        .join("")}</div></div>`,
    )}${panel("Financial progress", "Consultation and ordered services", `<div class="panelbody">${v.charges.map((c) => `<div class="summary-row"><span>${E(c.dept)}</span><strong>${money(c.amount)}</strong></div>`).join("")}<div class="summary-row"><span>Payments</span><strong>${money(v.paid)}</strong></div><div class="summary-row"><span>Balance</span><strong>${money(balance(v))}</strong></div>${act("goVisit", [v.id, "billing"], "Open billing", "outline")}</div>`)}</div></div>`
  );
}
function privacyPage() {
  return `<main class="${patientWebsiteClass()}">${publicNav()}<article class="privacy-page"><div class="section-label">PATIENT INFORMATION</div><h1>Appointment privacy</h1><p>This notice describes the information used by ${E(state.settings.clinic)} when you request an appointment through this website.</p><h2>What you provide</h2><p>Your name, mobile number, age, gender and chosen appointment time are used to create or match your patient registration and coordinate your visit. Please provide only the information requested by the form.</p><h2>Who can access it</h2><p>Authorised clinic staff receive access appropriate to their assigned role. Clinical notes and reports are restricted to relevant care roles. The public waiting-room display shows queue tokens rather than patient names.</p><h2>Contact preferences</h2><p>Appointment contact permission is separate from booking consent. No promotional permission is required to book a visit. Messages are delivered only through channels the clinic has configured.</p><h2>Corrections and questions</h2><p>Contact the clinic to correct your registration, discuss a booking, or request information about its retention and access policies.${state.settings.phone ? " Clinic contact: " + E(state.settings.phone) + "." : ""}</p><div class="actions" style="margin-top:30px"><a class="btn" href="#book">Book an appointment</a><a class="btn outline" href="#website">Back to clinic</a></div></article>${publicFooter()}</main>`;
}
function tourIntro() {
  return `<main class="tour-wrap">${tourTopbar()}<section class="tour-intro"><div><div class="hero-label">${I("users")} INTERACTIVE CLINIC WALKTHROUGH</div><h1>A whole patient visit.<br><span style="color:var(--primary)">Every handoff.</span></h1><p>Meet Aditi, a fictional patient. Follow her booking, arrival, assessment, consultation, investigation, dispensing and final ₹925 receipt.</p><div class="actions">${act("tourStart", [], "Start live walkthrough", "accent", "play")}<a class="btn outline" href="#website">View patient website</a></div><p class="summary-note">Each step runs the clinic’s workflow logic in an isolated sample session. No real appointment or payment is created.</p></div><div class="tour-intro-path">${[
    ["calendar", "Book & arrive", "Patient website → Reception"],
    ["heart", "Assess & consult", "Nursing → Doctor"],
    ["lab", "Investigate & dispense", "Laboratory → Pharmacy"],
    ["receipt", "Pay & close", "Billing → Reception"],
  ]
    .map(
      ([icon, title, subtitle]) =>
        `<div class="tour-path-row"><span class="square">${I(icon)}</span><div><strong>${title}</strong><small>${subtitle}</small></div></div>`,
    )
    .join("")}</div></section></main>`;
}
function tourTopbar() {
  return `<header class="tour-topbar">${logo()}<div class="actions"><span class="demo-badge">Fictional patient · isolated walkthrough</span><a class="btn ghost sm" href="#website">Clinic website</a><a class="btn outline sm" href="#roles">Staff sign in</a></div></header>`;
}
function tourBody(d) {
  const v = d.visit,
    p = d.patient;
  if (d.step === 0)
    return `<div class="detail-grid">${[
      ["Patient", p.name],
      ["Mobile number", p.phone],
      ["Appointment", dateLabel(v.date) + " · " + v.time],
      ["Doctor", v.doctor],
      ["Channel", "Patient website"],
      ["Booking reference", v.id],
    ]
      .map(
        ([n, value]) =>
          `<div class="detail-item"><span>${n}</span><strong>${E(value)}</strong></div>`,
      )
      .join(
        "",
      )}</div><div class="notice">Appointment confirmed. Consultation charge of ₹500 is linked to this visit. The queue token is issued at arrival.</div>`;
  if (d.step === 1)
    return `<div class="between"><div><div class="section-label">QUEUE TOKEN</div><strong style="font-size:65px;color:var(--primary);letter-spacing:-.065em">${E(v.token)}</strong></div><div style="text-align:right"><small>Consultation room</small><h2 style="font-size:35px;color:var(--primary);margin-top:7px">02</h2></div></div><div class="detail-grid" style="margin-top:25px"><div class="detail-item"><span>Identity check</span><strong>Full name + mobile number confirmed</strong></div><div class="detail-item"><span>Arrival status</span><strong>Checked in · awaiting assessment</strong></div></div><div class="notice">The waiting-room display shows token A-001 and room 02, keeping patient names private.</div>`;
  if (d.step === 2)
    return `<div class="vitals-grid">${[
      ["Blood pressure", v.bp, "mmHg"],
      ["Pulse", v.pulse, "bpm"],
      ["Weight", v.weight, "kg"],
      ["Temperature", v.temp, "°C"],
    ]
      .map(
        ([n, value, unit]) =>
          `<div class="vital-card"><small>${n}</small><strong>${E(value)}<span>${unit}</span></strong></div>`,
      )
      .join(
        "",
      )}</div><div class="notice">Assessment saved to the same encounter. These are fictional observations for demonstrating the workflow.</div>`;
  if (d.step === 3)
    return `<div class="care-note"><small>ALLERGY REVIEW</small><p>${E(p.allergies)}</p></div><div class="care-note"><small>CONSULTATION NOTE</small><p>${E(v.notes)}</p></div><div class="care-note"><small>PRESCRIPTION</small><h3>Walkthrough medicine · 6 units</h3><p>${E(v.rx[0].instructions)}</p></div><div class="care-note"><small>INVESTIGATION ORDER</small><h3>${E(v.lab[0].name)}</h3><p>Laboratory order posted · ${money(v.lab[0].price)}</p></div>`;
  if (d.step === 4)
    return `<div class="between"><h3>Sample investigation</h3>${status("verified")}</div><div class="care-note" style="margin-top:24px"><small>REPORT CONTENT</small><p>${E(v.lab[0].result)}</p></div><div class="detail-grid" style="margin-top:25px"><div class="detail-item"><span>Laboratory verification</span><strong>Report verified & released</strong></div><div class="detail-item"><span>Clinician acknowledgement</span><strong>${v.lab[0].reviewedAt ? "Reviewed by the doctor" : "Awaiting review"}</strong></div></div><div class="notice">Verification and clinical acknowledgement are tracked separately so a released result does not disappear into an unreviewed inbox.</div>`;
  if (d.step === 5)
    return `<div class="care-note"><small>PRESCRIPTION DISPENSED</small><h3>Walkthrough medicine</h3><p>6 units × ₹12.50 = ₹75.00</p></div><div class="detail-grid" style="margin-top:25px"><div class="detail-item"><span>Available stock</span><strong>100 → ${d.stock[0].qty} units</strong></div><div class="detail-item"><span>Patient account</span><strong>Pharmacy charge posted once</strong></div><div class="detail-item"><span>Batch</span><strong>${E(d.stock[0].batch)}</strong></div><div class="detail-item"><span>Prescription status</span><strong>Dispensed</strong></div></div><div class="notice">The stock check and charge update complete together. Repeated dispensing is rejected.</div>`;
  if (d.step === 6)
    return (
      invoiceHTML(v, p, { clinic: "Evolix Care" }, true) +
      `<div class="tour-stage-body" style="padding-top:0"><h3 style="margin-bottom:15px">Payment record</h3>${v.payments.map((x) => `<div class="payment-row"><div><strong>${E(x.method)}</strong><small>Recorded in the walkthrough</small></div><strong>${money(x.amount)}</strong></div>`).join("")}</div>`
    );
  return invoiceHTML(v, p, { clinic: "Evolix Care" }, true);
}
function tour() {
  if (!tourData) return tourIntro();
  const d = tourData.history[tourView] || tourData,
    current = d.steps[d.step],
    complete = tourData.step === 7;
  return `<main class="tour-wrap">${tourTopbar()}<div class="tour-layout"><aside class="tour-nav" aria-label="Patient visit steps"><div class="section-label">THE PATIENT JOURNEY</div>${d.steps.map(([title, owner], i) => `<button class="tour-step ${i === d.step ? "active" : i < tourData.step ? "done" : ""}" ${i > tourData.step ? "disabled" : ""} ${i === d.step ? 'aria-current="step"' : ""} data-act="tourSelect" data-args='[${i}]'><span>${i < tourData.step ? I("check") : i + 1}</span><div><strong>${title}</strong><small>${owner}</small></div></button>`).join("")}<p class="tour-note">One fictional patient.<br>One connected encounter.<br>Eight clear handoffs.<br><br>Completed steps can be revisited.</p></aside><div class="tour-content">${head(current[0], current[2], act("tourReset", [], "Restart walkthrough", "outline sm", "refresh"), "STEP " + (d.step + 1) + " OF 8 · " + current[1].toUpperCase())}${d.step === 7 ? '<div class="tour-success-banner">' + I("check") + "<div><h3>Visit complete. Every charge reconciled.</h3><p>₹925 received · zero balance · follow-up recorded · receipt ready.</p></div></div>" : ""}<section class="tour-identity"><div class="person"><span class="avatar">AS</span><div><strong>Aditi Sharma</strong><small>${E(d.patient.id)} · 32 years · Female</small></div></div><div class="identity-detail"><div><span>MOBILE NUMBER</span><strong>9000000099</strong></div><div><span>QUEUE TOKEN</span><strong>${E(d.visit.token || "Issued at arrival")}</strong></div></div>${status(d.visit.checkout ? "completed" : d.visit.status)}</section><div class="tour-stage-grid ${d.step >= 6 ? "billing-stage" : ""}"><section class="panel">${d.step < 6 ? `<div class="panelhead"><div><h2>${["Appointment details", "Reception check-in", "Recorded observations", "Clinical record & orders", "Verified investigation report", "Dispensing record"][d.step]}</h2><p>${current[1]} workspace</p></div>${status(["confirmed", "waiting", "completed", "completed", "verified", "completed"][d.step])}</div><div class="tour-stage-body">${tourBody(d)}</div>` : tourBody(d)}</section><aside class="panel tour-ledger"><h3>Live visit account</h3><small>Charges follow the patient’s encounter.</small><div style="margin-top:18px">${d.visit.charges.map((c) => `<div class="ledger-line"><span>${E(c.dept)}</span><strong>${money(c.amount)}</strong></div>`).join("")}</div><div class="ledger-total"><span>Total charges</span><strong>${money(d.total)}</strong></div><div class="ledger-balance"><span>Payments received</span><strong>${money(d.visit.paid)}</strong></div><div class="ledger-balance"><span>Outstanding</span><strong>${money(d.balance)}</strong></div><div class="notice">${d.step < 6 ? "Charges are added as services are ordered and dispensed. No real payment is collected." : "The sample invoice is fully settled. These are fictional payment records."}</div></aside></div><footer class="tour-controls"><p>${tourPlaying ? "Playing through the workflow…" : "You control the walkthrough. No real records are changed."}</p><div class="actions">${act("tourPlay", [], tourPlaying ? "Pause" : complete ? "Play again" : "Play walkthrough", "outline sm", tourPlaying ? "clock" : "play")}${d.step === 7 ? act("tourPrint", [], "Print sample receipt", "outline sm", "print") : ""}${!complete ? act("tourNext", [], "Continue to " + d.steps[tourData.step + 1][0].toLowerCase(), "accent") : act("tourReset", [], "Start another visit", "accent", "refresh")}</div></footer><p class="tour-references">Workflow informed by <a href="https://digital.ahrq.gov/health-it-tools-and-resources/evaluation-resources/workflow-assessment-health-it-toolkit/examples/finalize" target="_blank" rel="noopener">AHRQ’s ambulatory workflow examples</a> and <a href="https://www.healthit.gov/topic/safety/safer-guides" target="_blank" rel="noopener">ONC SAFER guidance</a>. Clinic procedures still require local clinical and operational review.</p></div></div></main>`;
}
async function advanceTour() {
  if (tourAdvancing || !tourData || tourData.step >= 7) return;
  tourAdvancing = true;
  try {
    tourData = await api("/tour/next", { step: tourData.step });
    tourView = tourData.step;
    render();
  } finally {
    tourAdvancing = false;
  }
}
function stopTourPlayback() {
  tourPlaying = false;
  clearInterval(tourTimer);
}
function installExperience() {
  ROLES.doctor.routes.splice(1, 0, "results");
  ROLES.doctor.acts += " reviewLab";
  actions.reviewLab = async (id, lid) => {
    await saveAction("reviewLab", [id, lid]);
    notify("Result acknowledged");
  };
  actions.tourStart = async () => {
    stopTourPlayback();
    tourData = await api("/tour/start", {});
    tourView = 0;
    render();
  };
  actions.tourReset = actions.tourStart;
  actions.tourNext = async () => {
    stopTourPlayback();
    await advanceTour();
  };
  actions.tourSelect = (index) => {
    stopTourPlayback();
    tourView = index;
    render();
  };
  actions.tourPlay = async () => {
    if (tourPlaying) {
      stopTourPlayback();
      render();
      return;
    }
    if (tourData.step === 7) await actions.tourStart();
    tourView = tourData.step;
    tourPlaying = true;
    render();
    tourTimer = setInterval(async () => {
      if (route !== "tour") {
        stopTourPlayback();
        return;
      }
      try {
        await advanceTour();
        if (tourData.step === 7) {
          stopTourPlayback();
          render();
        }
      } catch (error) {
        stopTourPlayback();
        notify(error.message);
      }
    }, 3800);
  };
  actions.tourPrint = () =>
    printDocument(
      "Fictional sample receipt",
      invoiceHTML(
        tourData.visit,
        tourData.patient,
        { clinic: "Evolix Care" },
        true,
      ),
    );
  actions.bookClinician = (doctor) => {
    if (!doctorNames().includes(doctor)) return;
    bookingConfirmation = null;
    bookingDraft = { ...bookingDraft, doctor, time: "" };
    go("book");
  };
  actions.bookingDay = (date) => {
    const field = $("public-date");
    if (!field || date < field.min || date > field.max) return;
    bookingDraft = { ...Object.fromEntries(new FormData(field.form)), date, time: "" };
    render();
    document.querySelector('.appointment-days [aria-pressed="true"]')?.focus();
  };
  actions.copyBooking = async () => {
    if (!bookingConfirmation) return;
    await navigator.clipboard.writeText(bookingConfirmation.id);
    notify("Booking reference copied");
  };
  actions.bookAnother = () => {
    bookingDraft = {};
    bookingConfirmation = null;
    render();
  };
  actions.checkin = (id) => {
    const p = pOf(V(id));
    modal(
      "Confirm patient identity",
      `${person(p)}<div class="notice">Ask the patient to state their full name and mobile number or patient ID. Confirm both against this registration before issuing a token.</div><label class="check"><input name="verified" type="checkbox" required><span>I have confirmed the patient’s identity using two identifiers.</span></label>`,
      "arrival",
      id,
      "Confirm & check in",
    );
  };
  forms.arrival = async (d, id) => {
    if (!d.verified) throw Error("Confirm the patient’s identity first.");
    const v = await saveAction("checkin", [id, "verified"]);
    close();
    modal(
      "Patient checked in",
      `<div class="token-ticket"><small>QUEUE TOKEN</small><div class="total">${E(v.token)}</div><p>${E(pOf(v).name)} · Room ${E(v.room || state.settings.room)}</p></div><div class="actions">${act("printToken", [id], "Print token", "accent", "print")}${act("close", [], "Done", "outline")}</div>`,
    );
  };
  forms.websiteBook = async (d) => {
    bookingDraft = d;
    bookingConfirmation = await api("/book", {
      ...d,
      privacyAccepted: d.privacyAccepted === "on",
      source: "Website",
    });
    if (route === "website") go("book");
    else {
      render();
      window.scrollTo(0, 0);
    }
  };
  actions.printBill = (id) =>
    printDocument(
      V(id).checkout ? "Receipt" : "Invoice",
      invoiceHTML(V(id), pOf(V(id))),
    );
  actions.checkout = async (id) => {
    const v = V(id),
      external =
        !state.settings.disablePharmacy && v.rx.some((r) => !r.dispensed);
    if (
      external &&
      !confirm(
        "Some medicines have not been dispensed. Confirm external purchase before closing this visit?",
      )
    )
      return;
    const due = balance(v) > 0;
    if (
      due &&
      !confirm("Close the visit with " + money(balance(v)) + " still due?")
    )
      return;
    await saveAction("checkout", [
      id,
      external ? "external" : "",
      due ? "due" : "",
    ]);
    notify("Visit closed. Receipt ready.");
  };
  const oldPayment = actions.payment;
  actions.payment = (id) => {
    oldPayment(id);
    const form = $("modal").querySelector("form");
    if (form) {
      const fieldContainer = form.querySelector(".formgrid");
      fieldContainer.insertAdjacentHTML(
        "beforeend",
        field("reference", "Transaction reference (optional)", "", "text", {
          full: true,
        }),
      );
    }
  };
  document.addEventListener("change", (e) => {
    if (e.target.id === "public-date") {
      delete bookingDraft.time;
      if (e.target.validity.valid) bookingDraft.date = e.target.value;
      document.querySelectorAll(".appointment-days button").forEach((button) => {
        const selectedDay = JSON.parse(button.dataset.args)[0] === e.target.value;
        button.setAttribute("aria-pressed", String(selectedDay));
        button.classList.toggle("accent", selectedDay);
        button.classList.toggle("outline", !selectedDay);
      });
      loadPublicSlots(e.target.value);
    }
    if (e.target.id === "f_doctor" && e.target.closest('[data-form="websiteBook"]')) {
      bookingDraft = { ...Object.fromEntries(new FormData(e.target.form)), time: "" };
      render();
      $("f_doctor")?.focus();
    }
  });
  document.addEventListener("input", (e) => {
    const form = e.target.closest('[data-form="websiteBook"]');
    if (form)
      bookingDraft = Object.fromEntries(new FormData(form));
  });
  window.addEventListener("hashchange", () => {
    if (route !== "tour") stopTourPlayback();
  });
}
function afterExperienceRender() {
  $("clinician-search")?.addEventListener("input", (event) => {
    const query = event.target.value.trim().toLocaleLowerCase();
    let matches = 0;
    document.querySelectorAll("[data-clinician]").forEach((card) => {
      const matched = card.dataset.clinician.toLocaleLowerCase().includes(query);
      card.hidden = !matched;
      if (matched) matches++;
    });
    $("clinician-empty").hidden = matches > 0;
  });

  if ($("public-date")) loadPublicSlots($("public-date").value);
}
