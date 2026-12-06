import { z } from "zod";

export const roles = [
  "reception",
  "doctor",
  "nurse",
  "pharmacy",
  "lab",
  "accounts",
  "owner",
  "evolix",
];
export const today = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(
    new Date(),
  );
const text = (max = 200) => z.string().trim().min(1).max(max);
const optional = (max = 4000) =>
  z.string().trim().max(max).optional().default("");
const number = (max = 1e7) =>
  z.preprocess(
    (v) =>
      typeof v === "number" ||
      (typeof v === "string" && /^\d+(?:\.\d+)?$/.test(v.trim()))
        ? Number(v)
        : NaN,
    z.number().finite().min(0).max(max),
  );
const integer = (max = 1e6) =>
  number(max).refine(Number.isInteger, "Enter a whole number");
const currency = number().refine(
  (n) => Math.abs(n * 100 - Math.round(n * 100)) < 0.00001,
  "Use at most two decimal places",
);
export const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((v) => {
    const d = new Date(v + "T12:00:00Z");
    return Number.isFinite(+d) && d.toISOString().slice(0, 10) === v;
  }, "Enter a valid date");
const consent = z.preprocess((v) => v === true || v === "on", z.boolean());
const patientFields = {
  name: text(100),
  phone: z.string().regex(/^\d{10}$/, "Mobile number must have 10 digits"),
  age: integer(120),
  gender: z
    .enum(["Female", "Male", "Other", "Prefer not to say"])
    .default("Prefer not to say"),
  consent,
  promo: consent,
};
export const account = z.object({
  name: text(100),
  username: z
    .string()
    .trim()
    .toLowerCase()
    .regex(
      /^[a-z0-9._-]{3,50}$/,
      "Username must be 3–50 letters, numbers, dots, underscores or hyphens",
    ),
  password: z
    .string()
    .min(10, "Password must have at least 10 characters")
    .max(128),
  role: z.enum(roles),
});
export const setup = account
  .omit({ role: true })
  .extend({ demo: z.boolean().default(false) });
export const credentials = z.object({
  username: text(50).transform((v) => v.toLowerCase()),
  password: z.string().min(1).max(128),
});
const vitals = {
  bp: optional(30),
  pulse: optional(10),
  weight: optional(10),
  temp: optional(10),
  height: optional(10),
  spo2: optional(10),
  assessmentNote: optional(2000),
};
const requestId = z
  .string()
  .regex(/^[\w-]{12,80}$/)
  .optional();
const moneyEntry = z.object({
  amount: currency.refine((n) => n > 0),
  requestId,
});
const payment = moneyEntry.extend({
  reference: optional(100),
  method: z.enum(["UPI", "Cash", "Card"]),
});
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const hours = z.object({
  opens: time,
  closes: time,
  slotMinutes: z.coerce.number().refine((v) => [15, 20, 30, 60].includes(v)),
  breakStart: z.union([time, z.literal("")]).default(""),
  breakEnd: z.union([time, z.literal("")]).default(""),
  leave: z.array(date).max(100).default([]),
});
const validHours = (s) =>
  s.opens < s.closes &&
  ((!s.breakStart && !s.breakEnd) ||
    (s.opens <= s.breakStart &&
      s.breakStart < s.breakEnd &&
      s.breakEnd <= s.closes));
const attachment = z
  .object({ name: text(120), data: z.string().max(700000) })
  .refine((a) => {
    const match =
      /^data:(application\/pdf|image\/png|image\/jpeg);base64,([A-Za-z0-9+/]+={0,2})$/.exec(
        a.data,
      );
    if (!match) return false;
    const bytes = Buffer.from(match[2], "base64");
    return (
      bytes.length <= 500000 &&
      ((match[1] === "application/pdf" &&
        bytes.subarray(0, 5).toString() === "%PDF-") ||
        (match[1] === "image/png" &&
          bytes.subarray(0, 8).toString("hex") === "89504e470d0a1a0a") ||
        (match[1] === "image/jpeg" &&
          bytes[0] === 255 &&
          bytes[1] === 216 &&
          bytes[2] === 255))
    );
  }, "Choose a valid PDF, PNG or JPEG up to 500 KB");
const consult = z.object({
  ...vitals,
  allergies: z.string().trim().max(2000).optional(),
  complaint: optional(),
  historyOfIllness: optional(),
  examination: optional(),
  notes: optional(12000),
  followupInstructions: optional(),
  followup: z
    .union([date, z.literal("")])
    .optional()
    .default(""),
});
export const schemas = {
  patient: z.object(patientFields),
  callback: z.object({
    name: text(100),
    phone: patientFields.phone,
    source: z
      .enum(["Website", "WhatsApp", "Telephone", "Reception"])
      .default("Reception"),
  }),
  book: z.object({
    ...patientFields,
    date,
    time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
    doctor: text(100),
    visitType: z
      .enum(["Consultation", "Follow-up", "Walk-in"])
      .default("Consultation"),
    source: z
      .enum(["Reception", "Website", "WhatsApp", "AI call"])
      .default("Reception"),
  }),
  vitals: z.object(vitals),
  consult,
  finalize: consult.extend({ approved: consent, next: consent }),
  amend: z.object({ notes: text(12000), reason: text(500) }),
  clinician: hours
    .extend({
      name: text(100),
      room: text(30),
      username: account.shape.username,
      fee: currency,
    })
    .refine(validHours, "Check opening, closing and break times."),
  clinicModules: z.object({
    requireNursing: consent,
    disablePharmacy: consent,
    disableLab: consent,
    disableOnlineBooking: consent,
    clinicianLabRelease: consent,
    enableKiosk: consent,
    reminderHours: integer(168).default(24),
    primaryUsername: z
      .union([account.shape.username, z.literal("")])
      .default(""),
  }),
  rx: z.object({
    name: text(),
    qty: integer(10000).refine((n) => n > 0, "Quantity must be positive"),
    instructions: text(2000),
    dose: optional(100),
    frequency: optional(100),
    route: optional(100),
    duration: optional(100),
  }),
  rxFile: z.object({ attachment }),
  lab: z.object({ name: text(), price: currency, external: consent }),
  labResult: z.object({
    result: text(12000),
    attachment: attachment.nullish(),
    units: optional(60),
    referenceRange: optional(150),
    critical: consent,
    source: optional(100),
  }),
  stock: z.object({
    name: text(),
    batch: text(100),
    expiry: date,
    price: currency,
    qty: integer(),
    supplier: optional(100),
    purchaseReference: optional(100),
  }),
  restock: z.object({ qty: integer(), reason: optional(300) }),
  dispenseReturn: z.object({
    dispensing: text(100),
    qty: integer(10000).refine((n) => n > 0),
    reason: text(400),
    requestId,
  }),
  payment,
  refund: payment.extend({ reason: text(500) }),
  creditRefund: payment.extend({ reason: text(500) }),
  discount: moneyEntry.extend({ reason: text(500) }),
  dispensing: z.object({
    line: integer(),
    batch: text(100),
    qty: integer(10000).refine((n) => n > 0),
    requestId,
  }),
  settings: z
    .object({
      address: z.string().trim().max(500).default(""),
      phone: z.union([z.string().regex(/^\d{10}$/), z.literal("")]).default(""),
      opens: z
        .string()
        .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
        .default("09:00"),
      closes: z
        .string()
        .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
        .default("18:00"),
      slotMinutes: z.coerce
        .number()
        .refine((v) => [15, 20, 30, 60].includes(v))
        .default(30),
      clinic: text(120),
      doctor: text(100),
      fee: currency,
      room: text(30),
      language: z.enum(["en-IN", "hi-IN"]),
    })
    .refine((s) => s.closes > s.opens, {
      message: "Closing time must be after opening time.",
      path: ["closes"],
    }),
};
export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
export function requireCondition(ok, message, status = 409) {
  if (!ok) throw new HttpError(status, message);
}
