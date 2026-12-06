import { DateTime } from "luxon";

export const permissionKeys = [
  "settings.read", "settings.write", "staff.write", "catalogue.write", "patient.read", "patient.write",
  "appointment.read", "appointment.write", "billing.read", "billing.write", "website.write", "audit.read", "clinical.read", "clinical.write", "vitals.read", "vitals.write",
  "lead.write", "inventory.read", "inventory.write", "reports.read", "messages.write",
] as const;
export type Permission = (typeof permissionKeys)[number];
const adminPermissions = permissionKeys.filter(permission=>permission!=="clinical.write");
export const permissionSets = {
  clinic_owner: adminPermissions,
  clinic_admin: adminPermissions,
  doctor: ["appointment.read", "clinical.read", "clinical.write", "vitals.read", "vitals.write", "reports.read"],
  receptionist: ["patient.read", "patient.write", "appointment.read", "appointment.write", "billing.read", "billing.write", "lead.write", "reports.read"],
  nurse_assistant: ["appointment.read", "vitals.read", "vitals.write", "inventory.read"],
  accountant: ["billing.read", "billing.write", "inventory.read", "reports.read"],
  pharmacist_lab: ["inventory.read", "inventory.write"],
  content_manager: ["website.write"],
  patient: [],
} as const satisfies Record<string, readonly Permission[]>;
export type Role = keyof typeof permissionSets;

export function can(role: Role, permission: Permission) {
  const permissions: readonly Permission[] = permissionSets[role];
  return permissions.includes(permission);
}

type Interval = { startsAt: Date; endsAt: Date };
export function createSlots(
  day: string, timezone: string, start: string, end: string, duration: number,
  blocked: Interval[], now = new Date(),
): Interval[] {
  let clock = DateTime.fromISO(day + "T" + start, { zone: timezone });
  const closes = DateTime.fromISO(day + "T" + end, { zone: timezone });
  if (!clock.isValid || !closes.isValid || duration < 5) return [];
  const slots: Interval[] = [];
  while (clock.plus({ minutes: duration }) <= closes) {
    const boundary = clock.plus({ minutes: duration });
    const slot = { startsAt: clock.toJSDate(), endsAt: boundary.toJSDate() };
    if (slot.startsAt > now && !blocked.some((item) => item.startsAt < slot.endsAt && item.endsAt > slot.startsAt)) slots.push(slot);
    clock = boundary;
  }
  return slots;
}

export function invoiceTotals(amount: number, basisPoints: number) {
  const tax = Math.round(amount * basisPoints / 10000);
  return { subtotal: amount, tax, total: amount + tax };
}


