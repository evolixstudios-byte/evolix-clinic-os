import { z } from "zod";

const optionalText = (limit: number) => z.string().trim().max(limit).default("");

const medication = z.object({
  medicine: optionalText(150),
  dose: optionalText(100),
  frequency: optionalText(120),
  duration: optionalText(100),
  instructions: optionalText(400),
});

export const clinicalDocument = z.object({
  chiefComplaint: optionalText(1000),
  observations: z.record(z.string().max(40), z.string().trim().max(2000)).default({}),
  primaryDiagnosis: optionalText(300),
  diagnosisCode: optionalText(24),
  medications: z.array(medication).max(12).default([]).transform((entries) =>
    entries.filter((entry) => Object.values(entry).some(Boolean))),
  patientInstructions: optionalText(2000),
  followUp: z.union([z.iso.date(), z.literal("")]).default(""),
  followUpSms: z.boolean().default(false),
});

export const signingDocument = clinicalDocument.superRefine((document, context) => {
  if (!document.chiefComplaint) context.addIssue({code: "custom", path: ["chiefComplaint"], message: "Enter a chief complaint before signing."});
  if (!document.primaryDiagnosis) context.addIssue({code: "custom", path: ["primaryDiagnosis"], message: "Enter a primary diagnosis before signing."});
  if (document.followUpSms&&!document.followUp) context.addIssue({code:"custom",path:["followUp"],message:"Choose a follow-up date for the SMS reminder."});
  document.medications.forEach((entry, index) => {
    if (!(entry.medicine && entry.dose && entry.frequency && entry.duration)) {
      context.addIssue({code: "custom", path: ["medications", index], message: "Enter the medicine, dose, frequency, and duration for each prescription item."});
    }
  });
});

export type ClinicalDocument = z.output<typeof clinicalDocument>;

export const vitalFields = [
  {key: "systolic", label: "Systolic BP", unit: "mmHg"},
  {key: "diastolic", label: "Diastolic BP", unit: "mmHg"},
  {key: "pulse", label: "Pulse", unit: "bpm"},
  {key: "temperature", label: "Temperature", unit: "°C"},
  {key: "oxygen", label: "Oxygen saturation", unit: "%"},
  {key: "respiration", label: "Respiratory rate", unit: "breaths/min"},
  {key: "weight", label: "Weight", unit: "kg"},
  {key: "height", label: "Height", unit: "cm"},
] as const;

function measurement(max = 9999) {
  const number = z.number().finite().gt(0).max(max);
  return z.union([
    z.literal("").transform(() => null),
    z.string().trim().regex(/^\d{1,4}(?:\.\d{1,2})?$/,"Enter a number with up to two decimal places.").transform(Number).pipe(number),
    number, z.null(),
  ]).default(null);
}

export const vitalMeasurements = z.object({
  systolic: measurement(), diastolic: measurement(), pulse: measurement(), temperature: measurement(),
  oxygen: measurement(100), respiration: measurement(), weight: measurement(), height: measurement(),
});

export type VitalMeasurements = z.output<typeof vitalMeasurements>;

