import general from "../general/pack.json" with {type:"json"};
import { generalConsultation } from "../general/consultation";
import { dental } from "../dental/config";
import { physio } from "../physio/config";
export { readChart, readSelections, type ObservationField, type TreatmentConfig } from "./model";
export const packs = { general: {...general, consultation: generalConsultation, treatment:null}, dental, physio } as const;
export type PackKey = keyof typeof packs;
export const packKeys=Object.keys(packs) as PackKey[];

export const websiteThemes = {
  "hospital-classic": { name: "Hospital Classic", primary: "#0B3C5D", accent: "#F28C28", surface: "#F4F8FB" },
  "modern-care": { name: "Modern Care", primary: "#1c5149", accent: "#89512e", surface: "#f6f8f5" },
  "dental-bright": { name: "Dental Bright", primary: "#116b70", accent: "#955137", surface: "#eefafa" },
  "physio-active": { name: "Physio Active", primary: "#214c6f", accent: "#963e24", surface: "#f0f6fa" },
} as const;
export type ThemeKey = keyof typeof websiteThemes;
export const themeKeys=Object.keys(websiteThemes) as ThemeKey[];


