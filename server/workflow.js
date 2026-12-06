import { clinicians } from "./appointments.js";
import { queueNotice as message } from "./channels.js";
import {
  balance,
  remaining,
  allocateDispense,
  returnDispensing,
  nextLabState,
  applyFinancialEntry,
} from "./operations.js";
import { randomUUID } from "node:crypto";
import {
  HttpError,
  requireCondition as check,
  schemas,
  today,
} from "./validation.js";

const id = (prefix) =>
  prefix + randomUUID().replaceAll("-", "").slice(0, 12).toUpperCase();
const active = (s) => s.visits.filter((v) => v.date === today());
const clinician = (s, v) =>
  clinicians(s.settings).find((c) => c.name === v.doctor);
const room = (s, v) => v.room || clinician(s, v)?.room || s.settings.room;
const eligible = (s, v) => !s.settings.requireNursing || v.vitalsRecorded;
const allowed = (s, v, actor) => {
  if (!actor || actor.role !== "doctor") return true;
  const assigned = clinician(s, v)?.username;
  if (assigned) return assigned === actor.username;
  return (
    !v.doctor ||
    (v.doctor === s.settings.doctor &&
      !clinicians(s.settings).some((c) => c.username === actor.username))
  );
};
const current = (s, v) =>
  active(s).find(
    (other) =>
      ["called", "consulting"].includes(other.status) &&
      (other.doctor === v.doctor || room(s, other) === room(s, v)),
  );
const waiting = (s, actor, doctor) =>
  active(s)
    .filter(
      (v) =>
        v.status === "waiting" &&
        eligible(s, v) &&
        allowed(s, v, actor) &&
        (!doctor || doctor === v.doctor) &&
        !current(s, v),
    )
    .sort((a, b) => a.token.localeCompare(b.token, "en", { numeric: true }));
const announce = (s, v) => {
  s.announcement = {
    id: id("A"),
    token: v.token,
    room: room(s, v),
    lang: s.settings.language,
  };
};
const getVisit = (s, vid) => {
  const v = s.visits.find((v) => v.id === vid);
  if (!v) throw new HttpError(404, "Visit not found");
  return v;
};
const editable = (v) =>
  check(
    v.status === "consulting" && !v.checkout,
    "Start the consultation before editing it.",
  );
export const permissions = {
  reception: {
    forms: ["book", "patient", "payment", "callback"],
    actions: [
      "cancel",
      "checkin",
      "callNext",
      "call",
      "recall",
      "hold",
      "resume",
      "checkout",
      "noShow",
      "transfer",
      "resolveCallback",
    ],
  },
  doctor: {
    forms: ["consult", "rx", "rxFile", "lab", "finalize", "amend"],
    actions: [
      "callNext",
      "call",
      "recall",
      "hold",
      "resume",
      "start",
      "removeRx",
      "complete",
      "completeNext",
      "reviewLab",
      "verifyLab",
    ],
  },
  nurse: { forms: ["vitals"], actions: [] },
  pharmacy: {
    forms: ["stock", "restock", "dispensing", "dispenseReturn"],
    actions: ["dispense"],
  },
  lab: {
    forms: ["labResult"],
    actions: ["verifyLab", "collectLab", "rejectSample"],
  },
  accounts: {
    forms: ["payment", "discount", "refund", "creditRefund"],
    actions: [],
  },
  owner: { forms: ["settings", "clinician", "clinicModules"], actions: [] },
  evolix: { forms: [], actions: [] },
};
export function book(s, input, vid = "", publicBooking = false) {
  const d = schemas.book.parse(input);
  check(d.date >= today(), "Choose today or a future date.", 400);
  const schedule = clinicians(s.settings).find((c) => c.name === d.doctor);
  check(
    schedule && !schedule.leave?.includes(d.date),
    "Select an available doctor.",
    400,
  );
  const old = vid ? getVisit(s, vid) : null;
  if (old)
    check(
      old.status === "confirmed" && !old.token,
      "Only unarrived appointments can be rescheduled.",
    );
  check(
    !s.visits.some(
      (v) =>
        v.id !== vid &&
        d.visitType !== "Walk-in" &&
        v.visitType !== "Walk-in" &&
        v.date === d.date &&
        v.time === d.time &&
        v.doctor === d.doctor &&
        !["cancelled", "no-show"].includes(v.status),
    ),
    "This appointment slot is already booked.",
  );
  let p = s.patients.find(
    (p) => p.phone === d.phone && p.name.toLowerCase() === d.name.toLowerCase(),
  );
  if (!p) {
    p = { ...schemas.patient.parse(d), id: id("P"), allergies: "Not recorded" };
    s.patients.push(p);
  } else if (!publicBooking) {
    p.consent = d.consent;
    p.promo = d.promo;
  }
  const v = old || {
    id: id("V"),
    status: "confirmed",
    rx: [],
    lab: [],
    charges: [
      { name: "Consultation", amount: schedule.fee, dept: "Consultation" },
    ],
    paid: 0,
    payments: [],
  };
  Object.assign(v, {
    patient: p.id,
    date: d.date,
    time: d.time,
    doctor: d.doctor,
    source: d.source,
    visitType: d.visitType,
    room: schedule.room,
  });
  // Anonymous bookings set visit preferences without changing established patient preferences.
  if (publicBooking) {
    v.contactConsent = d.consent;
    v.bookingPrivacy = {
      acceptedAt: new Date().toISOString(),
      noticeVersion: "appointment-v1",
    };
  }
  if (!old) s.visits.push(v);
  message(s, v, old ? "Rescheduled" : "Appointment");
  return v;
}
export function submitForm(s, name, input, key, actor) {
  const schema = schemas[name];
  if (!schema) throw new HttpError(404, "Unknown form");
  const d = schema.parse(input);
  if (name === "book") return book(s, d, key);
  if (name === "settings") {
    check(
      !(s.settings.clinicians || []).some(
        (c) => c.name === d.doctor || c.room === d.room,
      ),
      "Primary doctor name and room must be distinct.",
    );
    if (
      s.settings.doctor !== d.doctor &&
      s.visits.some((v) => v.doctor === s.settings.doctor)
    ) {
      for (const v of s.visits.filter((v) => v.doctor === s.settings.doctor))
        v.doctor = d.doctor;
    }
    Object.assign(s.settings, d);
    return d;
  }
  if (name === "callback") {
    const task = {
      ...d,
      id: id("CB"),
      status: "open",
      at: new Date().toISOString(),
    };
    (s.callbacks ||= []).push(task);
    return task;
  }
  if (name === "clinicModules") {
    check(
      !d.primaryUsername ||
        !(s.settings.clinicians || []).some(
          (c) => c.username === d.primaryUsername,
        ),
      "That doctor account already has another schedule.",
    );
    Object.assign(s.settings, d);
    return d;
  }
  if (name === "clinician") {
    const existing = clinicians(s.settings);
    check(
      !existing.some(
        (c) =>
          c.name !== key &&
          (c.name === d.name || c.room === d.room || c.username === d.username),
      ),
      "Doctor name, room and sign-in must be unique.",
    );
    if (key)
      check(
        key === d.name && s.settings.clinicians?.some((c) => c.name === key),
        "Existing doctor names cannot be changed here.",
      );
    s.settings.clinicians = (s.settings.clinicians || [])
      .filter((c) => c.name !== key)
      .concat(d);
    return d;
  }
  if (name === "patient") {
    check(
      !s.patients.some(
        (p) =>
          p.id !== key &&
          p.phone === d.phone &&
          p.name.toLowerCase() === d.name.toLowerCase(),
      ),
      "This patient is already registered.",
    );
    let p = key ? s.patients.find((p) => p.id === key) : null;
    if (key && !p) throw new HttpError(404, "Patient not found");
    if (!p) {
      p = { id: id("P"), allergies: "Not recorded" };
      s.patients.push(p);
    }
    Object.assign(p, d);
    return p;
  }
  if (name === "stock") {
    check(
      !s.stock.some(
        (m) =>
          m.name.toLowerCase() === d.name.toLowerCase() &&
          m.batch.toLowerCase() === d.batch.toLowerCase(),
      ),
      "This medicine batch already exists.",
    );
    check(d.expiry >= today(), "Expiry cannot be in the past.", 400);
    const medicine = { id: id("M"), ...d };
    s.stock.push(medicine);
    return medicine;
  }
  if (name === "restock") {
    const m = s.stock.find((m) => m.id === key);
    if (!m) throw new HttpError(404, "Medicine not found");
    (m.movements ||= []).push({
      change: d.qty - m.qty,
      reason: d.reason || "Stock count",
      at: new Date().toISOString(),
      actor: actor?.username,
    });
    Object.assign(m, { qty: d.qty });
    return m;
  }
  const [vid, lid] = key.split("|"),
    v = getVisit(s, vid);
  check(
    allowed(s, v, actor),
    "This encounter is outside your assigned schedule.",
    403,
  );
  if (d.requestId && v.operations?.[d.requestId]) {
    check(
      v.operations[d.requestId] === JSON.stringify([name, d]),
      "This request reference belongs to another operation.",
    );
    return v;
  }
  if (name === "vitals") {
    check(
      v.date === today() &&
        ["waiting", "called", "consulting"].includes(v.status),
      "Visit is not active.",
    );
    for (const k of ["pulse", "weight", "temp"])
      if (d[k])
        check(
          Number.isFinite(Number(d[k])) &&
            Number(d[k]) >= 0 &&
            Number(d[k]) <= (k === "temp" ? 150 : 500),
          "Enter valid observations.",
          400,
        );
    Object.assign(v, d, {
      vitalsRecorded: true,
      vitalsAt: new Date().toISOString(),
      vitalsBy: actor?.username,
    });
  } else if (name === "consult" || name === "finalize") {
    editable(v);
    const { allergies, approved, next, ...notes } = d;
    if (name === "finalize")
      check(approved, "Confirm approval before finalizing the encounter.", 400);
    Object.assign(v, notes);
    if (allergies !== undefined)
      s.patients.find((p) => p.id === v.patient).allergies =
        allergies || "Not recorded";
    if (name === "finalize")
      performAction(s, next ? "completeNext" : "complete", [v.id], actor);
  } else if (name === "amend") {
    check(
      v.status === "completed",
      "Finalize the encounter before adding an amendment.",
    );
    (v.amendments ||= []).push({
      ...d,
      at: new Date().toISOString(),
      actor: actor?.username,
    });
  } else if (name === "rx") {
    editable(v);

    v.rx.push({ ...d, dispensed: false });
  } else if (name === "rxFile") {
    editable(v);
    v.attachment = d.attachment;
  } else if (name === "lab") {
    editable(v);
    check(
      d.external || !s.settings.disableLab,
      "In-house laboratory is disabled.",
    );
    v.lab.push({
      id: id("L"),
      ...d,
      status: "pending",
      orderedAt: new Date().toISOString(),
      orderedBy: actor?.username,
    });
    if (!d.external)
      v.charges.push({ name: d.name, amount: d.price, dept: "Laboratory" });
  } else if (name === "labResult") {
    const l = v.lab.find((l) => l.id === lid);
    if (!l) throw new HttpError(404, "Investigation not found");
    check(
      ["pending", "collected"].includes(l.status),
      "This report cannot be submitted in its current state.",
    );
    Object.assign(l, d, { status: "uploaded" });
  } else if (name === "dispensing") {
    allocateDispense(s, v, [d], today(), actor);
  } else if (name === "dispenseReturn") {
    returnDispensing(s, v, d, actor);
  } else if (["payment", "refund", "discount", "creditRefund"].includes(name)) {
    applyFinancialEntry(v, name, d, actor);
  }
  if (d.requestId)
    (v.operations ||= Object.create(null))[d.requestId] = JSON.stringify([
      name,
      d,
    ]);
  return v;
}
export function performAction(s, name, args, actor) {
  if (name === "resolveCallback") {
    const task = s.callbacks?.find((x) => x.id === args[0]);
    check(task && task.status === "open", "Open callback not found.", 404);
    task.status = "closed";
    task.closedBy = actor?.username;
    task.closedAt = new Date().toISOString();
    return task;
  }
  let v =
    name === "callNext" ? waiting(s, actor, args[0])[0] : getVisit(s, args[0]);
  if (v)
    check(
      allowed(s, v, actor),
      "This encounter is outside your assigned schedule.",
      403,
    );
  if (name === "callNext") {
    check(v, "No patients are waiting.");
    name = "call";
  }
  if (name === "cancel") {
    check(
      v.status === "confirmed",
      "Only confirmed appointments can be cancelled.",
    );
    check(v.paid === 0, "Refund the advance before cancelling.");
    v.status = "cancelled";
    message(s, v, "Cancellation");
  } else if (name === "noShow") {
    check(
      v.status === "confirmed" && v.date <= today(),
      "Only due, unarrived appointments can be marked no-show.",
    );
    check(
      v.paid === 0,
      "Refund the advance before marking this appointment no-show.",
    );
    v.status = "no-show";
    message(s, v, "Missed appointment");
  } else if (name === "transfer") {
    const assigned = clinicians(s.settings).find((c) => c.name === args[1]);
    check(
      assigned &&
        assigned.name !== v.doctor &&
        !assigned.leave?.includes(v.date),
      "Choose another available clinician.",
      400,
    );
    check(
      ["waiting", "hold", "called"].includes(v.status),
      "Only queued patients can transfer before consultation.",
    );
    check(
      !s.visits.some(
        (other) =>
          other.id !== v.id &&
          other.doctor === assigned.name &&
          other.date === v.date &&
          other.time === v.time &&
          other.visitType !== "Walk-in" &&
          !["cancelled", "no-show"].includes(other.status),
      ),
      "The receiving clinician has a booking at this visit time.",
    );
    v.doctor = assigned.name;
    v.room = assigned.room;
    v.status = "waiting";
  } else if (name === "checkin") {
    check(
      v.status === "confirmed" && v.date === today(),
      "Only today’s confirmed appointments can check in.",
    );
    check(
      args[1] === "verified",
      "Confirm the patient’s name and mobile number or patient ID before check-in.",
      400,
    );
    v.identityVerifiedAt = new Date().toISOString();
    const highest = Math.max(
      0,
      ...active(s).map((v) => Number(v.token?.split("-")[1]) || 0),
    );
    v.token = "A-" + String(highest + 1).padStart(3, "0");
    v.arrivedAt = new Date().toISOString();
    v.status = "waiting";
  } else if (name === "call" || name === "start") {
    check(
      v.date === today() &&
        (name === "call"
          ? v.status === "waiting"
          : ["waiting", "called"].includes(v.status)),
      "Select a waiting patient.",
    );
    check(
      !current(s, v) || current(s, v).id === v.id,
      "Finish or hold the current patient first.",
    );
    check(
      eligible(s, v),
      "Nursing assessment is required before the consultation.",
    );
    v.status = name === "call" ? "called" : "consulting";
    v[name === "call" ? "calledAt" : "consultedAt"] = new Date().toISOString();
    announce(s, v);
  } else if (name === "recall") {
    check(
      ["called", "consulting"].includes(v.status) && v.date === today(),
      "Patient is not currently called.",
    );
    announce(s, v);
  } else if (name === "hold") {
    check(
      ["waiting", "called"].includes(v.status),
      "This patient cannot be held.",
    );
    v.status = "hold";
  } else if (name === "resume") {
    check(
      v.status === "hold" && v.date === today(),
      "This patient cannot rejoin today’s queue.",
    );
    v.status = "waiting";
  } else if (name === "removeRx") {
    editable(v);
    check(
      Number.isInteger(args[1]) && args[1] >= 0 && args[1] < v.rx.length,
      "Prescription item not found.",
      404,
    );
    v.rx.splice(args[1], 1);
  } else if (name === "complete" || name === "completeNext") {
    editable(v);
    v.status = "completed";
    v.signedAt = new Date().toISOString();
    v.signedBy = actor?.username || v.doctor;
    if (name === "completeNext") {
      const n = waiting(s, actor, v.doctor)[0];
      if (n) {
        n.status = "called";
        announce(s, n);
      }
    }
  } else if (name === "dispense") {
    const requests = v.rx.flatMap((row, line) => {
      const qty = remaining(row);
      if (!qty) return [];
      const batch = s.stock.find(
        (m) =>
          m.name.toLowerCase() === row.name.toLowerCase() &&
          m.qty >= qty &&
          m.expiry >= today(),
      );
      check(batch, "Select a batch and dispense the available quantity.");
      return [{ line, batch: batch.id, qty }];
    });
    allocateDispense(s, v, requests, today(), actor);
  } else if (["collectLab", "rejectSample"].includes(name)) {
    nextLabState(s, v, name, args, actor);
  } else if (name === "verifyLab") {
    const l = v.lab.find((l) => l.id === args[1]);
    if (!l) throw new HttpError(404, "Investigation not found");
    check(
      !actor ||
        (s.settings.clinicianLabRelease
          ? actor.role === "doctor"
          : actor.role === "lab"),
      "This account cannot release reports.",
      403,
    );
    check(l.status === "uploaded", "Submit the result before verification.");
    l.status = "verified";
    l.verifiedAt = new Date().toISOString();
    l.verifiedBy = actor?.username;
    s.history.push({
      patient: v.patient,
      date: today(),
      title: l.name + " report",
      detail: l.result,
    });
    message(s, v, "Lab report");
  } else if (name === "reviewLab") {
    const l = v.lab.find((l) => l.id === args[1]);
    if (!l) throw new HttpError(404, "Investigation not found");
    check(
      l.status === "verified" && !l.reviewedAt,
      "Only a verified, unreviewed result can be acknowledged.",
    );
    l.reviewedAt = new Date().toISOString();
  } else if (name === "checkout") {
    check(
      v.status === "completed" && !v.checkout,
      "This visit cannot be checked out.",
    );
    check(
      balance(v) === 0 || args[2] === "due",
      "Record payment or explicitly leave the balance due.",
    );
    if (!s.settings.disablePharmacy && v.rx.some((r) => remaining(r))) {
      check(
        args[1] === "external",
        "Confirm that undispensed medicines will be purchased externally.",
      );
      v.externalPurchase = true;
    }
    v.invoice ||= "INV-" + v.date.replaceAll("-", "") + "-" + v.id.slice(-6);
    v.checkedOutAt = new Date().toISOString();
    v.checkout = true;
    v.checkoutWithDues = balance(v) > 0;
    if (v.followup)
      message(
        s,
        v,
        "Follow-up due",
        new Date(v.followup + "T09:00:00+05:30").toISOString(),
      );
    message(s, v, "Checkout");
  } else throw new HttpError(404, "Unknown action");
  return v;
}
export function projectState(s, actor) {
  const role = typeof actor === "string" ? actor : actor.role;
  const result = structuredClone(s);
  for (const v of result.visits) delete v.operations;
  delete result.contactStops;
  if (role !== "reception") delete result.callbacks;
  if (role !== "owner") {
    result.settings.clinicians = (s.settings.clinicians || []).map(
      ({ username, ...publicFields }) => publicFields,
    );
    delete result.settings.primaryUsername;
  }
  result.metrics = {
    patients: s.patients.length,
    pharmacyOrders: active(s).filter((v) => v.rx.length).length,
    labOrders: active(s).reduce((n, v) => n + v.lab.length, 0),
    lowStock: s.stock.filter((m) => m.qty < 10).length,
  };
  if (role === "doctor") {
    result.visits = result.visits.filter((v) =>
      allowed(s, v, typeof actor === "string" ? null : actor),
    );
    const permitted = new Set(result.visits.map((v) => v.patient));
    result.patients = result.patients.filter((p) => permitted.has(p.id));
    result.history = result.history.filter((h) => permitted.has(h.patient));
    result.stock = result.stock.map(({ id, name, qty, expiry }) => ({
      id,
      name,
      qty,
      expiry,
    }));
    result.events = [];
    result.messages = [];
    for (const v of result.visits)
      for (const l of v.lab) {
        if (l.status === "verified" || s.settings.clinicianLabRelease) continue;
        delete l.result;
        delete l.attachment;
      }
    return result;
  }
  result.history = [];
  result.messages = role === "reception" ? result.messages : [];
  result.stock = role === "pharmacy" ? result.stock : [];
  result.events = ["owner", "evolix"].includes(role) ? result.events : [];
  if (role === "evolix") {
    result.patients = [];
    result.visits = [];
    return result;
  }
  if (role === "owner") result.patients = [];
  else
    result.patients = result.patients.map((p) => {
      const { id, name, phone, age, gender, consent, promo, allergies } = p;
      return {
        id,
        name,
        phone: ["reception", "accounts"].includes(role) ? phone : "",
        age,
        gender,
        consent,
        promo,
        ...(["nurse"].includes(role) ? { allergies } : {}),
      };
    });
  if (role === "nurse")
    result.visits = result.visits.filter(
      (v) =>
        v.date === today() &&
        ["waiting", "called", "consulting"].includes(v.status),
    );
  if (role === "pharmacy")
    result.visits = result.visits.filter(
      (v) => v.status === "completed" && (v.rx.length || v.attachment),
    );
  if (role === "lab") result.visits = result.visits.filter((v) => v.lab.length);
  if (["nurse", "lab", "pharmacy"].includes(role)) {
    const ids = new Set(result.visits.map((v) => v.patient));
    result.patients = result.patients.filter((p) => ids.has(p.id));
  }
  if (role === "owner") {
    const visits = active(s);
    const prescriptions = visits.filter((visit) => visit.rx.length);
    const investigations = visits.flatMap((visit) => visit.lab);
    const counts = [
      ["Consultations", visits.filter((visit) => visit.status === "completed").length,
        visits.filter((visit) => ["waiting", "called", "consulting", "hold"].includes(visit.status)).length, "Consultation"],
      ["Pharmacy dispensing", prescriptions.filter((visit) => visit.rx.every((entry) => !remaining(entry))).length,
        prescriptions.filter((visit) => !visit.externalPurchase && visit.rx.some(remaining)).length, "Pharmacy"],
      ["Laboratory", investigations.filter((test) => test.status === "verified").length,
        investigations.filter((test) => test.status !== "verified").length, "Laboratory"],
    ];
    const charges = visits.flatMap((visit) => visit.charges);
    result.metrics.departments = counts.map(([department, completed, pending, chargeDepartment]) => ({
      department, completed, pending,
      billed: charges.filter((charge) => charge.dept === chargeDepartment).reduce((total, charge) => total + charge.amount, 0),
    }));
    result.metrics.lowStockItems = s.stock
      .filter((item) => item.qty < 10)
      .map(({ name, qty, batch }) => ({ name, qty, batch }));
  }
  for (const v of result.visits) {
    if (["reception", "accounts"].includes(role)) {
      v.serviceStatus = {
        consultation: v.status === "completed" ? "Signed" : "Pending",
        pharmacy: v.externalPurchase ? "External" : !v.rx.length ? "No order" :
          v.rx.some(remaining) ? "Awaiting dispensing" : "Dispensed",
        labOrders: v.lab.length,
        labPending: v.lab.filter((test) => test.status !== "verified").length,
      };
    }
    for (const k of [
      "notes",
      "complaint",
      "followup",
      "attachment",
      "amendments",
      "examination",
      "historyOfIllness",
      "followupInstructions",
    ])
      if (!(k === "attachment" && role === "pharmacy")) delete v[k];
    if (role !== "nurse")
      for (const k of [
        "bp",
        "pulse",
        "weight",
        "temp",
        "height",
        "spo2",
        "assessmentNote",
      ])
        delete v[k];
    if (role !== "pharmacy")
      v.rx =
        role === "reception"
          ? v.rx.map((r) => ({ dispensed: r.dispensed }))
          : [];
    if (role !== "lab") v.lab = [];
    if (role === "owner") v.patient = "";
    if (!["pharmacy", "accounts", "reception"].includes(role))
      v.charges = v.charges.map((c) => ({ ...c, name: c.dept + " charge" }));
  }
  return result;
}
export function publicState(s) {
  return {
    settings: Object.fromEntries(
      Object.entries(s.settings)
        .filter(([key]) =>
          [
            "clinic",
            "doctor",
            "fee",
            "room",
            "language",
            "address",
            "phone",
            "portrait",
            "opens",
            "closes",
            "disableOnlineBooking",
            "enableKiosk",
          ].includes(key),
        )
        .concat([
          [
            "clinicians",
            clinicians(s.settings).map((c) => ({
              name: c.name,
              room: c.room,
              fee: c.fee,
            })),
          ],
        ]),
    ),
    patients: [],
    stock: [],
    history: [],
    events: [],
    messages: [],
    announcement: s.announcement,
    visits: active(s)
      .filter((v) => ["waiting", "called", "consulting"].includes(v.status))
      .map((v) => ({
        id: v.token,
        date: v.date,
        token: v.token,
        room: room(s, v),
        status: v.status,
        time: "",
        rx: [],
        lab: [],
        charges: [],
        paid: 0,
      })),
  };
}
