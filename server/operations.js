import { randomUUID } from "node:crypto";
import { HttpError, requireCondition as check } from "./validation.js";

export const round = (value) => Math.round(value * 100) / 100;
export const balance = (visit) =>
  round(
    visit.charges.reduce((sum, charge) => sum + charge.amount, 0) - visit.paid,
  );
export const remaining = (row) =>
  row.dispensed ? 0 : row.qty - (row.dispensedQty || 0);
const now = () => new Date().toISOString();
export function nextLabState(s, v, name, args, actor) {
  const order = v.lab.find((l) => l.id === args[1]);
  if (!order) throw new HttpError(404, "Investigation not found");
  if (name === "collectLab") {
    check(
      ["pending", "recollect"].includes(order.status),
      "The sample is already collected or the report has been submitted.",
    );
    order.accession =
      "S-" + randomUUID().slice(0, 12).replace("-", "").toUpperCase();
    order.collectedAt = now();
    order.status = "collected";
  } else {
    check(
      order.status === "collected",
      "Only collected samples can be rejected.",
    );
    check(
      typeof args[2] === "string" && args[2].trim(),
      "Record a reason for recollection.",
      400,
    );
    (order.samples ||= []).push({
      accession: order.accession,
      rejectedAt: now(),
      reason: args[2].trim(),
      actor: actor?.username,
    });
    order.status = "recollect";
  }
}
export function allocateDispense(s, v, requests, today, actor) {
  check(
    v.status === "completed" && !v.checkout,
    "Visit is not open for dispensing.",
  );
  check(requests.length, "All prescription items have already been dispensed.");
  for (const request of requests) {
    const row = v.rx[request.line],
      batch = s.stock.find((m) => m.id === request.batch);
    check(
      row && request.qty <= remaining(row),
      "Quantity exceeds the unfilled prescription.",
    );
    check(
      batch &&
        batch.name.toLowerCase() === row.name.toLowerCase() &&
        batch.expiry >= today &&
        batch.qty >= request.qty,
      "Choose an in-date batch with enough stock.",
    );
    batch.qty -= request.qty;
    row.dispensedQty = (row.dispensedQty || 0) + request.qty;
    row.dispensed = row.dispensedQty === row.qty;
    (v.dispensings ||= []).push({
      ...request,
      id: randomUUID(),
      at: now(),
      actor: actor?.username,
      unitPrice: batch.price,
    });
    v.charges.push({
      name: `${row.name} × ${request.qty}`,
      amount: round(batch.price * request.qty),
      dept: "Pharmacy",
    });
  }
}
export function returnDispensing(s, v, d, actor) {
  const entry = v.dispensings?.find((x) => x.id === d.dispensing),
    row = entry && v.rx[entry.line];
  check(
    row && d.qty <= entry.qty - (entry.returned || 0),
    "Return quantity exceeds the original dispensing.",
  );
  const batch = s.stock.find((m) => m.id === entry.batch);
  check(batch, "The original batch is unavailable.");
  entry.returned = (entry.returned || 0) + d.qty;
  batch.quarantined = (batch.quarantined || 0) + d.qty;
  row.dispensedQty = (row.dispensedQty || 0) - d.qty;
  row.dispensed = row.dispensedQty === row.qty;
  v.charges.push({
    name: "Dispensing return",
    dept: "Pharmacy",
    amount: -round(d.qty * entry.unitPrice),
    at: now(),
    reason: d.reason,
    actor: actor?.username,
  });
}
export function applyFinancialEntry(v, name, d, actor) {
  const adjustment = name === "discount" || name === "creditRefund";
  if (adjustment) {
    const cap = name === "discount" ? balance(v) : v.paid;
    check(
      (!v.checkout || name === "creditRefund") && d.amount <= cap,
      "This adjustment exceeds the available amount.",
      400,
    );
    v.charges.push({
      name: name === "discount" ? "Discount" : "Refund credit",
      amount: -d.amount,
      dept: "Adjustments",
      reason: d.reason,
      actor: actor?.username,
      at: now(),
    });
    if (name === "discount") return;
  }
  const refund = ["refund", "creditRefund"].includes(name);
  if (refund)
    check(d.amount <= v.paid, "Refund exceeds recorded payments.", 400);
  else {
    check(
      (!v.checkout || v.checkoutWithDues) &&
        !["cancelled", "no-show"].includes(v.status),
      "This visit is not open for payment.",
    );
    check(
      d.amount <= balance(v),
      "Payment exceeds the outstanding balance.",
      400,
    );
  }
  const amount = refund ? -d.amount : d.amount;
  v.paid = round(v.paid + amount);
  if (v.checkout) v.checkoutWithDues = balance(v) > 0;
  v.payment = d.method;
  v.invoice ||= "INV-" + v.date.replaceAll("-", "") + "-" + v.id.slice(1);
  (v.payments ||= []).push({
    ...d,
    amount,
    id: randomUUID(),
    at: now(),
    actor: actor?.username,
  });
}
