let finalDraft;
let portalVisit;
let kioskTicket;

const doctorNames = () => [
  ...new Set([
    state.settings.doctor,
    ...(state.settings.clinicians || []).map((c) => c.name),
  ]),
];
const checkField = (name, label, checked = false, required = false) =>
  `<label class="check"><input type="checkbox" name="${E(name)}" ${checked ? "checked" : ""} ${required ? "required" : ""}> ${E(label)}</label>`;
const rxDirections = (entry) =>
  [entry.dose, entry.frequency, entry.route, entry.duration]
    .filter(Boolean)
    .join(" · ");
const reasonField = () =>
  field("reason", "Reason", "", "textarea", { required: true, full: true });

function cliniciansAdmin() {
  const s = state.settings;
  const admin = act("clinicianEdit", [], "Add doctor", "accent", "plus");
  return (
    head(
      "Doctors & modules",
      "Assign staff accounts, configure schedules, and choose which services run in-house.",
      admin,
      "CLINIC ADMINISTRATION",
    ) +
    panel(
      "Clinician schedules",
      "Each appointment is tied to one clinician and room.",
      table(
        ["Clinician", "Room", "Schedule", "Account", ""],
        [
          [
            E(s.doctor),
            E(s.room),
            E((s.opens || "09:00") + " – " + (s.closes || "18:00")),
            E(s.primaryUsername || "Default doctor workspace"),
            link("settings", "Clinic settings", "ghost sm"),
          ],
          ...(s.clinicians || []).map((c) => [
            E(c.name),
            E(c.room),
            E(c.opens + " – " + c.closes),
            E(c.username),
            act("clinicianEdit", [c.name], "Edit schedule", "outline sm"),
          ]),
        ],
      ),
    ) +
    `<div style="margin-top:20px">${panel(
      "Clinic modules",
      "Apply these choices to future bookings and new orders.",
      `<form class="panelbody stack" data-form="clinicModules">
      ${field("primaryUsername", "Primary doctor sign-in", s.primaryUsername || "", "select", { values: ["", ...staffList.filter((u) => u.role === "doctor" && u.active).map((u) => u.username)] })}
      ${checkField("requireNursing", "Require a nursing assessment before calling patients", s.requireNursing)}
      ${checkField("disablePharmacy", "Use external pharmacy only", s.disablePharmacy)}
      ${checkField("disableLab", "Use external laboratory only", s.disableLab)}
      ${checkField("disableOnlineBooking", "Pause online booking", s.disableOnlineBooking)}
      ${checkField("enableKiosk", "Enable self check-in by booking reference and mobile number", s.enableKiosk)}
      ${field("reminderHours", "Appointment reminder lead time (hours, zero disables)", s.reminderHours ?? 24, "number", { min: 0, max: 168, required: true })}
      ${checkField("clinicianLabRelease", "Require a doctor to release lab reports", s.clinicianLabRelease)}
      <div class="form-error" role="alert" hidden></div><button class="btn">Save modules</button></form>`,
    )}</div>`
  );
}

function approveVisit(id, next) {
  const form = $("consultform");
  if (!form || !form.reportValidity()) return;
  finalDraft = { id, notes: Object.fromEntries(new FormData(form)), next };
  modal(
    next ? "Approve & call next" : "Approve and finalize",
    `${person(pOf(V(id)))}<p>Review the encounter and orders before signing as ${E(currentUser.name)}.</p>` +
      checkField(
        "approved",
        "I approve this clinical record and its orders.",
        false,
        true,
      ),
    "finalize",
    id,
    "Sign encounter",
  );
}

function labControls(v, l) {
  if (l.status === "verified") return "<small>Released</small>";
  if (l.status === "uploaded")
    return state.settings.clinicianLabRelease
      ? "<small>Awaiting doctor release</small>"
      : act("verifyLab", [v.id, l.id], "Verify & release", "sm", "check");
  if (l.status === "collected")
    return (
      act("labUpload", [v.id, l.id], "Enter result", "outline sm") +
      act("rejectSample", [v.id, l.id], "Reject sample", "ghost sm")
    );
  return (
    act(
      "collectLab",
      [v.id, l.id],
      l.status === "recollect" ? "Collect again" : "Collect sample",
      "outline sm",
    ) +
    (l.external
      ? act("labUpload", [v.id, l.id], "Upload external report", "ghost sm")
      : "")
  );
}

function callbackPanel() {
  return panel(
    "Reception callbacks",
    "Follow up on appointment questions and failed channel handoffs.",
    table(
      ["Name", "Mobile", "Source", "Status", ""],
      (state.callbacks || [])
        .slice()
        .reverse()
        .map((c) => [
          E(c.name),
          E(c.phone),
          E(c.source),
          status(c.status),
          c.status === "open"
            ? act("resolveCallback", [c.id], "Mark resolved", "outline sm")
            : "",
        ]),
    ),
    act("callbackEdit", [], "New callback", "outline sm", "plus"),
  );
}

function portal() {
  const visit = portalVisit;
  if (!visit) return `<main class="${patientWebsiteClass()}">${publicNav()}<div class="patient-page patient-portal"><section class="panel patient-book-card"><h1>Patient portal</h1><p>Ask reception for a one-time code after they verify your identity. The code expires after 15 minutes.</p><form class="stack" data-form="portalAccess">${field("code", "One-time access code", "", "password", { required: true })}<div class="form-error" role="alert" tabindex="-1" hidden></div><button class="btn">View this visit</button></form></section></div>${publicFooter()}</main>`;
  const receipt = visit.receipt;
  const due = receipt ? Math.max(0, receipt.charges.reduce((sum, item) => sum + item.amount, 0) - receipt.paid) : 0;
  return `<main class="${patientWebsiteClass()}">${publicNav()}<div class="patient-page patient-portal">
    <section class="panel patient-book-card visit-identity"><div class="between"><div><span class="workspace-tag info">Authorized visit</span><h1>${E(visit.patient)}</h1><p>${[visit.reference, dateLabel(visit.date), visit.doctor].map(E).join(" · ")}</p></div>${act("portalClose", [], "Close record", "outline")}</div></section>
    ${panel("Signed prescription", visit.prescription ? "Approved by " + visit.prescription.approvedBy : "", `<div class="panelbody stack">${visit.prescription ? portalPrescription(visit) + portalAttachment(visit.prescription.attachment) + act("portalPrint", ["prescription"], "Print prescription", "outline", "print") : '<p class="muted">No signed prescription is available for this visit.</p>'}</div>`)}
    ${panel("Lab reports", "", `<div class="panelbody stack">${visit.reports.map((report) => `<article class="portal-report"><div class="between"><strong>${E(report.name)}</strong><span class="workspace-tag success">Released</span></div><p>${E([report.result, report.units, report.referenceRange].filter(Boolean).join(" · "))}</p>${portalAttachment(report.attachment)}</article>`).join("") || '<p class="muted">No lab reports have been released to this visit record.</p>'}</div>`)}
    ${panel(receipt ? "Receipt · " + receipt.number : "Receipt", "", `<div class="panelbody stack">${receipt ? `<span class="workspace-tag ${due ? "warning" : "success"}">${due ? "Balance due" : "Paid in full"}</span>${portalReceipt(visit)}${act("portalPrint", ["receipt"], "Print receipt", "outline", "print")}` : '<p class="muted">The receipt will appear after checkout.</p>'}</div>`)}
    ${visit.followup ? `<p class="notice">Follow-up on ${E(dateLabel(visit.followup))}. ${E(visit.followupInstructions || "")}</p>` : ""}</div>${publicFooter()}</main>`;
}
function portalPrescription(visit) {
  return table(["Medicine", "Directions", "Qty"], visit.prescription.items.map((item) => [
    E(item.name), E(rxDirections(item) || item.instructions), E(item.qty),
  ]));
}
function portalReceipt(visit) {
  return table(["Charge", "Amount"], visit.receipt.charges.map((item) => [E(item.name), money(item.amount)])) +
    `<div class="summary-row"><strong>Payments received</strong><strong class="num">${money(visit.receipt.paid)}</strong></div>`;
}
const portalAttachment = (a) =>
  a
    ? `<a class="btn outline sm" href="${E(a.data)}" download="${E(a.name)}">Download ${E(a.name)}</a>`
    : "";
function queueTicketHTML(token, room, detail = "") {
  return `<div class="ticket"><small>QUEUE TOKEN</small><div class="token num">${E(token)}</div><h2>Room ${E(room)}</h2>${detail ? `<p>${E(detail)}</p>` : ""}<p>Please wait until your token is called.</p></div>`;
}
function kiosk() {
  const ticket = kioskTicket;
  const clinic = state.settings;
  const canCheckIn = clinic.enableKiosk;
  const instructions = ticket
    ? '<p class="notice">Your arrival is confirmed. Wait for your token to appear on the waiting-room display.</p>'
    : canCheckIn
      ? `<form class="stack" data-form="kioskCheckin">${field("reference", "Booking reference", "", "text", { required: true })}${field("phone", "Mobile number", "", "tel", { required: true, pattern: "[0-9]{10}" })}<div class="form-error" role="alert" tabindex="-1" hidden></div><button class="btn">Verify &amp; issue token</button></form>`
      : '<p class="notice">Please check in at reception.</p>';
  return `<main class="public patient-surface">${publicNav()}<div class="kiosk-grid">
    <section class="panel patient-book-card"><h1>Verify your arrival</h1><p>Use the booking reference and mobile number from today’s appointment.</p>${instructions}
    <div class="actions">${clinic.phone ? `<a class="btn outline" href="tel:${E(clinic.phone)}">Call reception</a>` : '<small>For help, speak with reception.</small>'}<a class="btn ghost" href="#tv">Waiting-room display</a></div></section>
    <section class="panel patient-book-card kiosk-result" aria-live="polite"><h2>${ticket ? "Token issued" : "Your queue token"}</h2>${ticket ? `<div class="kiosk-token num"><span>QUEUE TOKEN</span><strong>${E(ticket.token)}</strong><p>Room ${E(ticket.room)}</p></div><div class="actions">${act("kioskPrint", [], "Print token", "accent", "print")}${act("kioskReset", [], "Done", "outline")}</div>` : '<p class="empty">Your token and room appear after check-in.</p>'}</section>
    </div>${publicFooter()}</main>`;
}
function websiteAdmin() {
  const info = websiteInfo;
  if (!info) return panel("Clinic website settings", "", '<div class="empty">Website settings are loading.</div>');
  const domain = info.domain;
  const managed = info.subscription;
  const coverage = managed?.paidUntil
    ? "Paid through " + new Date(managed.paidUntil).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium" })
    : "Platform-managed clinic";
  const fallback = linkToSite(info.fallbackUrl, "Open patient website");
  const hosted = info.subdomain ? "https://" + info.subdomain : info.fallbackUrl;
  const dns = domain
    ? `<div class="site-address"><strong>${E(domain.host)}</strong>${status(domain.verified ? "verified" : "pending")}</div>
       <p>Point your domain to Evolix and add this DNS record to verify ownership.</p>
       <div class="domain-records">${table(["Record", "Name", "Value", ""], [
          ["CNAME", `<code>${E(domain.host)}</code>`, `<code>${E(domain.target)}</code>`, act("copyWebsiteAddress", ["target"], "Copy CNAME target", "outline sm")],
          ["TXT", `<code>${E(domain.txtName)}</code>`, `<code>${E(domain.txtValue)}</code>`, act("copyWebsiteAddress", ["txtValue"], "Copy TXT value", "outline sm")],
        ])}</div>
       <p class="muted">For an apex domain, use your DNS provider’s ALIAS, ANAME or CNAME flattening, or point its A and AAAA records to the Evolix server.</p>
       <div class="actions">${act("verifyWebsiteDomain", [], domain.verified ? "Recheck ownership" : "Verify DNS records", "accent")}${domain.verified && info.publishable ? linkToSite("https://" + domain.host, "Open custom website") : ""}${act("removeWebsiteDomain", [], "Disconnect domain", "outline")}</div>`
    : `<form class="stack" data-form="websiteDomain">${field("host", "Your domain", "", "text", { required: true })}<div class="form-error" role="alert" hidden></div><button class="btn">Add domain</button></form>`;
  return `<div class="website-settings">${head("Clinic website settings", "Manage the address patients use to find and book your clinic.", fallback)}
    <div class="stack">${panel("Included Evolix subdomain", coverage, `<div class="panelbody stack"><div class="site-address"><a href="${E(hosted)}" target="_blank" rel="noopener">${E(hosted)}</a>${status(info.publishable ? "active" : "pending")}</div><p class="muted">${info.subdomain ? "This address stays available when you connect a custom domain." : "Your existing clinic booking link."}</p></div>`, act("copyWebsiteAddress", ["hosted"], "Copy link", "outline"))}${panel("Custom domain", "Connect a domain you manage", `<div class="panelbody stack">${info.enabled ? dns : '<p>Custom domains become available when the platform team configures website hosting.</p>'}</div>`)}</div></div>`;
}
function linkToSite(url, label) {
  return `<a class="btn outline" href="${E(url)}" target="_blank" rel="noopener">${E(label)}</a>`;
}


function installOperations() {
  actions.copyWebsiteAddress = async (key) => {
    const info = websiteInfo;
    if (!info) return;
    const hosted = info.subdomain ? "https://" + info.subdomain : info.fallbackUrl;
    const values = { hosted, target: info.domain?.target, txtValue: info.domain?.txtValue };
    if (!Object.hasOwn(values, key) || !values[key]) return;
    await navigator.clipboard.writeText(values[key]);
    notify("Copied to clipboard");
  };
  forms.websiteDomain = async (d) => {
    websiteInfo = await api("/website/domain", { host: d.host }, "PUT");
    render();
  };
  actions.verifyWebsiteDomain = async () => {
    websiteInfo = await api("/website/domain/verify", {});
    render();
    notify("Domain ownership verified");
  };
  actions.removeWebsiteDomain = async () => {
    if (!confirm("Disconnect this clinic’s custom website address?")) return;
    websiteInfo = await api("/website/domain", {}, "DELETE");
    render();
  };
  ROLES.owner.routes.splice(3, 0, "cliniciansAdmin");
  ROLES.owner.acts += " clinicianEdit";
  ROLES.owner.forms += " clinician clinicModules";
  ROLES.reception.acts +=
    " walkIn noShow transfer callbackEdit resolveCallback issuePortal";
  ROLES.reception.forms += " transfer callback issuePortal";
  ROLES.doctor.acts += " amend verifyLab";
  ROLES.doctor.forms += " finalize amend";
  ROLES.pharmacy.acts += " dispenseLine returnItem";
  ROLES.pharmacy.forms += " dispensing dispenseReturn";
  ROLES.lab.acts += " collectLab rejectSample";
  ROLES.lab.forms += " rejectSample";
  ROLES.accounts.acts += " financialAdjustment";
  ROLES.accounts.forms += " discount refund creditRefund";
  actions.clinicianEdit = (name) => {
    const c =
      (state.settings.clinicians || []).find((row) => row.name === name) || {};
    const accounts = staffList
      .filter((u) => u.role === "doctor" && u.active)
      .map((u) => u.username);
    if (!accounts.length)
      throw Error("Create an active doctor account in Staff & access first.");
    const fields =
      field("name", "Doctor name", c.name || "", "text", { required: true }) +
      field("username", "Doctor sign-in", c.username || accounts[0], "select", {
        values: accounts,
      }) +
      field("room", "Room", c.room || "", "text", { required: true }) +
      field(
        "fee",
        "Consultation fee (₹)",
        c.fee ?? state.settings.fee,
        "number",
        { min: 0, step: ".01", required: true },
      ) +
      field("opens", "Opens", c.opens || "09:00", "time", { required: true }) +
      field("closes", "Closes", c.closes || "18:00", "time", {
        required: true,
      }) +
      field("breakStart", "Break starts", c.breakStart || "", "time") +
      field("breakEnd", "Break ends", c.breakEnd || "", "time") +
      field(
        "slotMinutes",
        "Appointment length (minutes)",
        c.slotMinutes || 30,
        "select",
        { values: [15, 20, 30, 60] },
      ) +
      field(
        "leave",
        "Dates away (YYYY-MM-DD, one per line)",
        (c.leave || []).join("\n"),
        "textarea",
        { full: true },
      );
    modal(
      c.name ? "Edit doctor schedule" : "Add doctor schedule",
      `<div class="formgrid">${fields}</div>`,
      "clinician",
      c.name || "",
      "Save schedule",
    );
    if (c.name) $("f_name").readOnly = true;
  };
  forms.clinician = async (d, id) => {
    d.leave = d.leave.split(/\s+/).filter(Boolean);
    await saveForm("clinician", d, id);
    notify("Schedule saved");
  };
  forms.clinicModules = async (d) => {
    await saveForm("clinicModules", d, "", false);
    notify("Clinic modules updated");
  };
  forms.finalize = async (d, id) => {
    if (finalDraft?.id !== id)
      throw Error("Open the consultation again before signing.");
    await saveForm(
      "finalize",
      { ...finalDraft.notes, approved: d.approved, next: finalDraft.next },
      id,
    );
    if (finalDraft.next) {
      selected = null;
      render();
    }
    finalDraft = null;
    notify("Consultation signed");
  };
  actions.amend = (id) =>
    modal(
      "Add clinical amendment",
      reasonField() +
        field("notes", "Amendment", "", "textarea", {
          required: true,
          full: true,
        }),
      "amend",
      id,
      "Save amendment",
    );
  actions.walkIn = () =>
    modal(
      "Register walk-in",
      bookingForm("Reception", null, "Walk-in"),
      "book",
      "",
      "Save walk-in",
    );
  actions.noShow = async (id) => {
    if (confirm("Mark this appointment as no-show?"))
      await saveAction("noShow", [id]);
  };
  actions.transfer = (id) => {
    const choices = doctorNames().filter((name) => name !== V(id).doctor);
    if (!choices.length)
      throw Error("Add another clinician before transferring arrivals.");
    modal(
      "Transfer queued patient",
      field("doctor", "Receiving clinician", choices[0], "select", {
        values: choices,
      }),
      "transfer",
      id,
      "Transfer",
    );
  };
  forms.transfer = async (d, id) => {
    await saveAction("transfer", [id, d.doctor]);
    close();
    notify("Patient transferred");
  };
  actions.collectLab = async (id, order) => {
    await saveAction("collectLab", [id, order]);
    notify("Sample accession assigned");
  };
  actions.rejectSample = (id, order) =>
    modal(
      "Request sample recollection",
      reasonField(),
      "rejectSample",
      id + "|" + order,
      "Reject sample",
    );
  forms.rejectSample = async (d, key) => {
    await saveAction("rejectSample", [...key.split("|"), d.reason]);
    close();
    notify("Recollection requested");
  };
  actions.dispenseLine = (id, line) => {
    const row = V(id).rx[line];
    const batches = state.stock.filter(
      (m) =>
        m.name.toLowerCase() === row.name.toLowerCase() &&
        m.qty > 0 &&
        m.expiry >= today(),
    );
    if (!batches.length)
      throw Error(
        "No in-date stock for this item. Contact the prescriber or arrange external dispensing.",
      );
    modal(
      "Dispense " + row.name,
      person(pOf(V(id))) +
        `<input name="line" type="hidden" value="${line}"><div class="field"><label for="dispense-batch">Batch</label><select id="dispense-batch" name="batch">${batches.map((m) => `<option value="${E(m.id)}">${E(m.batch)} · ${m.qty} available · ${E(m.expiry)}</option>`).join("")}</select></div>` +
        field(
          "qty",
          "Actual quantity",
          Math.min(batches[0].qty, row.qty - (row.dispensedQty || 0)),
          "number",
          { min: 1, max: row.qty - (row.dispensedQty || 0), required: true },
        ) +
        checkField(
          "verified",
          "I verified the patient’s identity and prescription.",
          false,
          true,
        ),
      "dispensing",
      id,
      "Confirm dispensing",
    );
  };
  actions.returnItem = (id, item) => {
    const record = V(id).dispensings.find((x) => x.id === item);
    modal(
      "Record pharmacy return",
      "<p>Returned stock is quarantined. A credit posts to billing for reconciliation.</p>" +
        '<input name="dispensing" type="hidden" value="' +
        E(item) +
        '">' +
        field("qty", "Returned quantity", 1, "number", {
          min: 1,
          max: record.qty - (record.returned || 0),
          required: true,
        }) +
        reasonField(),
      "dispenseReturn",
      id,
      "Record return",
    );
  };
  actions.financialAdjustment = (id, mode) => {
    const v = V(id),
      isDiscount = mode === "discount";
    modal(
      isDiscount
        ? "Record approved discount"
        : mode === "refund"
          ? "Reverse recorded payment"
          : "Refund with matching credit",
      field("amount", "Amount (₹)", "", "number", {
        min: ".01",
        step: ".01",
        max: isDiscount ? balance(v) : v.paid,
        required: true,
      }) +
        reasonField() +
        (isDiscount
          ? ""
          : field("method", "Refund method", v.payment || "Cash", "select", {
              values: ["Cash", "UPI", "Card"],
            }) + field("reference", "Reference")),
      mode,
      id,
      isDiscount ? "Apply discount" : "Record refund",
    );
  };
  actions.callbackEdit = () =>
    modal(
      "New reception callback",
      field("name", "Name", "", "text", { required: true }) +
        field("phone", "Mobile number", "", "tel", {
          required: true,
          pattern: "[0-9]{10}",
        }) +
        field("source", "Channel", "Reception", "select", {
          values: ["Reception", "Website", "WhatsApp", "Telephone"],
        }),
      "callback",
      "",
      "Save callback",
    );
  actions.resolveCallback = async (id) => {
    await saveAction("resolveCallback", [id]);
    notify("Callback resolved");
  };
  actions.issuePortal = (id) =>
    modal(
      "Issue a single-use visit access code",
      person(pOf(V(id))) +
        checkField(
          "verified",
          "I confirmed the recipient’s identity and authority to receive this visit record.",
          false,
          true,
        ),
      "issuePortal",
      id,
      "Generate access code",
    );
  forms.issuePortal = async (d, id) => {
    const issued = await api("/portal/issue", {
      visit: id,
      verified: d.verified === "on",
    });
    close();
    modal(
      "Patient portal access",
      `<p>Give this code directly to the verified recipient. It can be used once in the patient portal within ${issued.expiresIn} minutes.</p><p style="font-family:monospace;font-size:16px;overflow-wrap:anywhere">${E(issued.code)}</p>${link("portal", "Patient portal", "outline")}`,
    );
  };
  forms.portalAccess = async (d) => {
    portalVisit = await api("/portal/access", {
      code: d.code.trim().toLowerCase(),
    });
    render();
  };
  actions.portalClose = () => {
    portalVisit = null;
    render();
  };
  actions.portalPrint = (kind) => {
    const visit = portalVisit;
    if (!visit || !visit[kind]) return;
    const title = kind === "prescription" ? "Signed prescription" : "Receipt · " + visit.receipt.number;
    const content = kind === "prescription" ? portalPrescription(visit) : portalReceipt(visit);
    printDocument(title, `<p>${E(visit.patient)} · ${E(visit.reference)} · ${E(dateLabel(visit.date))}</p>${content}`);
  };
  forms.kioskCheckin = async (d) => {
    kioskTicket = await api("/kiosk/checkin", d);
    render();
  };
  actions.kioskReset = () => {
    kioskTicket = null;
    render();
  };
  actions.kioskPrint = () =>
    printDocument(
      "Queue ticket",
      queueTicketHTML(kioskTicket.token, kioskTicket.room),
    );
  window.addEventListener("hashchange", () => {
    if (route !== "portal") portalVisit = null;
  });
  for (const name of [
    "amend",
    "callback",
    "dispensing",
    "dispenseReturn",
    "discount",
    "refund",
    "creditRefund",
    "payment",
  ]) {
    forms[name] = async (d, id, form) => {
      if (
        [
          "dispensing",
          "dispenseReturn",
          "discount",
          "refund",
          "creditRefund",
          "payment",
        ].includes(name)
      )
        d.requestId = form.dataset.requestId ||= crypto.randomUUID();
      await saveForm(name, d, id);
      notify("Saved");
    };
  }
}
