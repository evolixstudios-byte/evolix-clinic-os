import { scryptSync, timingSafeEqual } from "node:crypto";
import { DateTime, IANAZone } from "luxon";
import { z } from "zod";
import { database, resolveHost, withScope, type Transaction, type HostClinic } from "@clinicos/db";
import { packKeys, packs, themeKeys, websiteThemes } from "@clinicos/packs";
import { recordTreatmentBooking,schedulableTreatment } from "./treatment-plans";
export { acceptTreatmentPlan,createTreatmentPlan } from "./treatment-plans";
import { createSlots, permissionSets, type Permission, type Role } from "./domain";
import { ClinicError, check, checkBranch, clinicAction, event, log, notFound, type Actor, type Member } from "./access";
import { transitionAppointment } from "./appointment-transition";
import {phone,phoneVerification,verifyPhoneCode} from "./phone-verification";
import {linkPortalPatient,portalAction} from "./portal-access";
import {readInvoiceDocument} from "./invoice-document";
import {assertNoOnlineCheckout} from "./online-payments";
import {draftWebsite,publishLegacySite,siteContent} from "./website";
import {queueWhatsApp,storeWhatsAppConsent} from "./whatsapp";
import type {WebsiteContent} from "./website-schema";
import {accountPassword as password,accountPasswordMin,hashPassword,platformOwnerPassword} from "./password";
export {accountPasswordMax,hashPassword,platformOwnerPasswordMin} from "./password";
export {activatePlatformOwner,ownerActivationAvailable} from "./owner-activation";
export { getConsultation, getPrescription, saveConsultation, saveVitals, completeConsultation } from "./consultation";
export { vitalFields, type ClinicalDocument, type VitalMeasurements } from "./clinical-schema";
export { createInvestigation, updateInvestigation, type InvestigationOrder } from "./investigations";
export { attachClinicalFile, readClinicalFile, type ClinicalAttachment } from "./clinical-attachments";
export { clinicalFileLimit } from "./clinical-file-input";
export { cancelFollowUp, type FollowUpReminder } from "./clinical-follow-up";
export {formSettings,publishForm} from "./form-templates";
export type {CustomField,FormSchema} from "./form-schema";
export {changeRecallConsent,recallSettings,saveRecallRule} from "./treatment-recall";
export {requestPhoneCode} from "./phone-verification";
export {portalSessionSeconds,signInPatient,signOutPatient} from "./portal-access";
export {patientHome,patientInvoice,patientPrescription} from "./patient-portal";
export {closeClinicCheckout,onlinePaymentsEnabled,patientCheckout,processPaymentWebhook} from "./online-payments";
export {publishWebsite,restoreWebsiteDraft,saveWebsiteDraft,websiteSettings,websiteWorkspace} from "./website";
export {beginDomainClaim,changeDomain,domainSettings,normalizeDomain,verifyDomainClaim} from "./website-domains";
export {sectionKinds,type WebsiteContent,type WebsiteSection} from "./website-schema";
export {captureLead,listLeads,updateLead,leadStates} from "./leads";
export {addInventoryItem,adjustStock,inventoryWorkspace,receiveStock,stockCategories} from "./inventory";
export {clinicReports,reportCsv} from "./reports";
export {changeWhatsAppConsent,enableWhatsAppTemplate,saveWhatsAppTemplate,syncWhatsAppTemplate,whatsappWorkspace} from "./whatsapp";
export { ClinicError, resolveHost, websiteThemes, permissionSets };

const uuid = z.uuid();
const email = z.email().transform((value) => value.toLowerCase());
const label = z.string().trim().min(2).max(120);
const slug = z.string().trim().min(2).max(55).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
const timezone = z.string().refine((value) => IANAZone.isValidZone(value), "Choose a valid time zone.");
const photo = z.union([z.literal(""), z.string().regex(/^\/media\/[a-z0-9-]+\.(webp|jpg|png)$/), z.url().refine((value) => new URL(value).protocol === "https:", "Photo URLs must use HTTPS.")]);
const hour = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/);
const day = z.iso.date();
type Clinic = { id: string; name: string; slug: string; timezone: string; currency: string; status: string };
type Person = { id: string; name: string; email: string; passwordHash: string; active: boolean; platformRole: string | null };
const appDomain = () => process.env.CLINICOS_DOMAIN || "localhost";

export async function signInAccount(input: unknown) {
  const parsed = z.object({ email, password: platformOwnerPassword }).safeParse(input);
  if (!parsed.success) return null;
  const [user] = await database().$queryRaw<Person[]>`SELECT id,name,email,active,platform_role AS "platformRole",password_hash AS "passwordHash" FROM users WHERE email=${parsed.data.email}`;
  const [salt, hash] = (user?.passwordHash ?? "invalid:" + "0".repeat(128)).split(":");
  const matches = timingSafeEqual(scryptSync(parsed.data.password, salt, 64), Buffer.from(hash, "hex"));
  if (!user?.active || !matches) return null;
  if (user.platformRole !== "platform_owner" && parsed.data.password.length < accountPasswordMin) return null;
  return withScope({ userId: user.id }, async (tx) => {
    const [session] = await tx.$queryRaw<{id: string}[]>`INSERT INTO auth_sessions(user_id,expires_at) VALUES (${user.id}::uuid, now()+interval '8 hours') RETURNING id`;
    if (user.platformRole === "platform_owner") {
      await tx.$executeRaw`INSERT INTO platform_audit_log(user_id,action) VALUES (${user.id}::uuid,'session.signed_in')`;
    }
    const memberships = await tx.$queryRaw<{ clinicId: string }[]>`SELECT clinic_id AS "clinicId" FROM memberships WHERE user_id=${user.id}::uuid AND active`;
    for (const membership of memberships) {
      await tx.$queryRaw`SELECT set_config('app.clinic_id', ${membership.clinicId}, true)`;
      await log(tx, membership.clinicId, user.id, "session.signed_in", "user", user.id);
    }
    return { id: user.id, email: user.email, name: user.name, sessionId: session.id };
  });
}
export async function accountForSession(sessionId: string | undefined) {
  if (!uuid.safeParse(sessionId).success) return null;
  const [user] = await database().$queryRaw<Actor[]>`SELECT u.id,u.name,u.email,u.platform_role AS "platformRole"
    FROM auth_sessions s JOIN users u ON u.id=s.user_id WHERE s.id=${sessionId}::uuid AND s.revoked_at IS NULL AND s.expires_at>now() AND u.active`;
  return user ?? null;
}
export async function revokeSession(sessionId: string) {
  if (uuid.safeParse(sessionId).success) await database().$executeRaw`UPDATE auth_sessions SET revoked_at=now() WHERE id=${sessionId}::uuid`;
}
export async function listMemberships(actor: Actor) {
  return withScope({ userId: actor.id }, async (tx) => {
    const entries = await tx.$queryRaw<{clinicId: string; role: Role}[]>`SELECT clinic_id AS "clinicId",role_key AS role FROM memberships WHERE active AND user_id=${actor.id}::uuid ORDER BY id`;
    const results: (Clinic & {role: Role})[] = [];
    for (const entry of entries) {
      await tx.$queryRaw`SELECT set_config('app.clinic_id', ${entry.clinicId}, true)`;
      const [clinic] = await tx.$queryRaw<Clinic[]>`SELECT id,name,slug,timezone,currency,status FROM clinics WHERE id=${entry.clinicId}::uuid AND status<>'suspended'`;
      if (clinic) results.push({ ...clinic, role: entry.role });
    }
    return results;
  });
}
export function platformDirectory(actor: Actor) {
  check(actor.platformRole === "platform_owner", 403, "Platform owner access is required.");
  return withScope({userId: actor.id}, async (tx) => ({
    clinics: await tx.$queryRaw<(Clinic & {plan: string; specialty: string; createdAt: Date})[]>`
      SELECT c.id,c.slug,c.name,c.timezone,c.currency,c.status,p.name AS plan,
        c.specialty_primary AS specialty,c.created_at AS "createdAt"
      FROM clinics c JOIN plans p ON p.id=c.plan_id ORDER BY c.created_at DESC`,
    plans: await tx.plan.findMany({orderBy: {key:"asc"}, select:{key:true,name:true,allowedModules:true}}),
  }));
}
const clinicInput = z.object({ name: label, slug, timezone, plan: z.enum(["starter", "pro"]), pack: z.enum(packKeys), ownerName: label, ownerEmail: email, ownerPassword: password });
export function provisionClinic(actor: Actor, input: unknown) {
  check(actor.platformRole === "platform_owner", 403, "Platform owner access is required.");
  const data = clinicInput.parse(input);
  check(!["admin","app","www","api","sites"].includes(data.slug), 400, "Choose a different clinic address.");
  const pack = packs[data.pack];
  return withScope({userId: actor.id}, async (tx) => {
    const [plan] = await tx.$queryRaw<{id: string; allowedModules: string[]}[]>`SELECT id,allowed_modules AS "allowedModules" FROM plans WHERE key=${data.plan}`;
    check(plan?.allowedModules.includes(data.pack), 400, "The selected plan does not include this pack.");
    const [owner] = await tx.$queryRaw<{id: string}[]>`INSERT INTO users(name,email,password_hash) VALUES (${data.ownerName},${data.ownerEmail},${hashPassword(data.ownerPassword)}) ON CONFLICT(email) DO NOTHING RETURNING id`;
    check(owner, 409, "That owner email already has an account.");
    const [clinic] = await tx.$queryRaw<Clinic[]>`INSERT INTO clinics(name,slug,plan_id,specialty_primary,timezone) VALUES (${data.name},${data.slug},${plan.id}::uuid,${data.pack},${data.timezone}) ON CONFLICT(slug) DO NOTHING RETURNING id,name,slug,timezone,currency,status`;
    check(clinic, 409, "That clinic web address is taken.");
    const clinicId = clinic.id;
    await tx.$queryRaw`SELECT set_config('app.clinic_id', ${clinicId}, true)`;
    await tx.$executeRaw`INSERT INTO clinic_domains(clinic_id,host,type,verified_at,is_primary) VALUES (${clinicId}::uuid,${data.slug + "." + appDomain()},'subdomain',now(),true)`;
    await tx.$executeRaw`INSERT INTO clinic_modules(clinic_id,module_key) VALUES (${clinicId}::uuid,${data.pack})`;
    for (const [key, permissions] of Object.entries(permissionSets)) {
      await tx.$executeRaw`INSERT INTO roles(clinic_id,key,name,permissions) VALUES (${clinicId}::uuid,${key},${key.replaceAll("_"," ")},${[...permissions]}::text[])`;
    }
    await tx.$executeRaw`INSERT INTO memberships(clinic_id,user_id,role_key) VALUES (${clinicId}::uuid,${owner.id}::uuid,'clinic_owner')`;
    await tx.$executeRaw`INSERT INTO branches(clinic_id,name,is_main) VALUES (${clinicId}::uuid,${clinic.name},true)`;
    await tx.$executeRaw`INSERT INTO departments(clinic_id,name,slug,description,show_on_website)
      VALUES (${clinicId}::uuid,${pack.department.name},${pack.department.slug},'',false)`;
    const [site] = await tx.$queryRaw<{id: string}[]>`INSERT INTO sites(clinic_id,theme_key,headline,intro)
      VALUES (${clinicId}::uuid,${pack.site.theme},${clinic.name},'') RETURNING id`;
    for (const [index,type] of pack.site.sections.entries()) {
      await tx.$executeRaw`INSERT INTO site_sections(clinic_id,site_id,type,sort_order,bindings)
        VALUES (${clinicId}::uuid,${site.id}::uuid,${type},${index},${JSON.stringify({source:type})}::jsonb)`;
    }
    await tx.$executeRaw`INSERT INTO platform_audit_log(user_id,action,clinic_id) VALUES (${actor.id}::uuid,'clinic.provisioned',${clinicId}::uuid)`;
    await log(tx, clinicId, actor.id, "clinic.provisioned", "clinic", clinicId);
    await event(tx, clinicId, "clinic.provisioned", { clinicId,siteId:site.id });
    return clinic;
  });
}

export type { Actor, Clinic };
export const appointmentStatuses = ["booked","arrived","completed","cancelled","no_show"] as const;
type Status = (typeof appointmentStatuses)[number];
type Branch = { id: string; name: string; address: string | null; phone: string | null; isMain: boolean };
type Department = { id: string; name: string; slug: string; description: string; visible: boolean };
type Service = { id: string; name: string; slug: string; departmentId: string; description: string; minutes: number; price: number; tax: number; visible: boolean; online: boolean };
type Clinician = { id: string; membershipId: string; name: string; departmentId: string; slug: string; qualification: string[]; bio: string; photo: string | null; visible: boolean };
type Hours = { staffId: string; branchId: string; weekday: number; start: string; end: string };
type PublishedSite = { theme: keyof typeof websiteThemes; headline: string; intro: string; hero: string | null };
type Staff = { id: string; userId: string; name: string; email: string; role: Role; active: boolean };
type Appointment = { id: string; patientId: string; doctorId: string; name: string; service: string; doctor: string; branch: string; startsAt: Date; endsAt: Date; status: Status; source: string; hasEncounter: boolean };
type Invoice = { id: string; number: string; patient: string; service: string; total: number; paid: number; currency: string; date: Date; packageCovered:boolean; onlinePending:boolean };
type Patient = { id: string; uhid: string; name: string; phone: string; whatsappConsent:boolean };
const branches = (tx: Transaction) => tx.$queryRaw<Branch[]>`SELECT id,name,address,phone,is_main AS "isMain" FROM branches WHERE clinic_id=app_clinic() ORDER BY is_main DESC,name`;
const departments = (tx: Transaction, publicOnly: boolean) => tx.$queryRaw<Department[]>`SELECT id,name,slug,description,show_on_website AS visible FROM departments WHERE clinic_id=app_clinic() AND (${!publicOnly} OR show_on_website) ORDER BY name`;
const services = (tx: Transaction, publicOnly: boolean) => tx.$queryRaw<Service[]>`SELECT s.id,s.name,s.slug,s.department_id AS "departmentId",s.description,s.duration_minutes AS minutes,s.price_minor AS price,s.tax_basis_points AS tax,s.show_on_website AS visible,s.is_bookable_online AS online
  FROM services s JOIN departments d ON d.id=s.department_id WHERE s.clinic_id=app_clinic() AND (${!publicOnly} OR (s.show_on_website AND d.show_on_website)) ORDER BY s.name`;
const clinicians = (tx: Transaction, publicOnly: boolean) => tx.$queryRaw<Clinician[]>`SELECT p.id,p.membership_id AS "membershipId",p.display_name AS name,p.department_id AS "departmentId",p.slug,p.qualification,p.bio,p.photo_url AS photo,p.show_on_website AS visible
  FROM staff_profiles p JOIN memberships m ON m.id=p.membership_id JOIN departments d ON d.id=p.department_id
  WHERE p.clinic_id=app_clinic() AND m.active AND (${!publicOnly} OR (p.show_on_website AND d.show_on_website)) ORDER BY p.display_name`;
const hours = (tx: Transaction) => tx.$queryRaw<Hours[]>`SELECT staff_id AS "staffId",branch_id AS "branchId",weekday,start_time::text AS start,end_time::text AS "end" FROM working_hours WHERE clinic_id=app_clinic() ORDER BY weekday,start_time`;
const associations = (tx: Transaction) => tx.$queryRaw<{staffId: string;serviceId: string}[]>`SELECT staff_id AS "staffId",service_id AS "serviceId" FROM staff_services WHERE clinic_id=app_clinic()`;
async function bookingCatalogue(tx:Transaction,branchIds:string[]){
  return {branches:(await branches(tx)).filter(branch=>!branchIds.length||branchIds.includes(branch.id)),
    departments:await departments(tx,false),services:await services(tx,false),clinicians:await clinicians(tx,false),associations:await associations(tx)};
}
const siteSettings = (tx: Transaction, published: boolean) => tx.$queryRaw<PublishedSite[]>`SELECT theme_key AS theme,headline,intro,hero_image AS hero FROM sites WHERE clinic_id=app_clinic() AND (${!published} OR published_at IS NOT NULL)`;
async function siteDirectory(tx:Transaction,site:WebsiteContent){
    const [clinic] = await tx.$queryRaw<Clinic[]>`SELECT id,name,slug,timezone,currency,status FROM clinics WHERE id=app_clinic()`;
    check(clinic,404,notFound);
    const [primary]=await tx.$queryRaw<{host:string}[]>`SELECT host FROM clinic_domains WHERE clinic_id=app_clinic() AND verified_at IS NOT NULL
      ORDER BY is_primary DESC,type='subdomain' DESC,host LIMIT 1`;
    const directory = await clinicians(tx,true);
    const catalogue = await services(tx,true);
    return {clinic,site,primaryHost:primary?.host,sections:site.sections.filter(section=>section.visible),branches:await branches(tx),departments:await departments(tx,true),services:catalogue,clinicians:directory.map(({id,name,departmentId,slug,qualification,bio,photo:portrait})=>({id,name,departmentId,slug,qualification,bio,photo:portrait})),
      hours:(await hours(tx)).filter((item)=>directory.some((profile)=>profile.id===item.staffId)),
      associations:(await associations(tx)).filter((item)=>directory.some((profile)=>profile.id===item.staffId)&&catalogue.some((service)=>service.id===item.serviceId))};
}
export async function publishedSite(host: HostClinic) {
  return withScope({clinicId:host.id}, async tx=>{
    const site=await siteContent(tx);
    return site?siteDirectory(tx,site):null;
  });
}
export function previewWebsite(actor:Actor,clinicId:string){
  return clinicAction(actor,clinicId,"website.write",async tx=>siteDirectory(tx,await draftWebsite(tx)));
}
function range(clinic: Clinic, requested: string | undefined, view: "day" | "week") {
  const now = DateTime.now().setZone(clinic.timezone);
  const target = requested ? DateTime.fromISO(day.parse(requested),{zone:clinic.timezone}) : now;
  const start = target.startOf(view);
  return {start:start.toJSDate(), end:start.plus(view==="day"?{days:1}:{weeks:1}).toJSDate(), target:target.toISODate()!, today:now.startOf("day").toJSDate(), tomorrow:now.startOf("day").plus({days:1}).toJSDate()};
}
export function workspace(actor: Actor, clinicId: string, request: {date?:string; view:"day"|"week"; query?:string}) {
  return clinicAction(actor,clinicId,null,async (tx, member) => {
    const [clinic] = await tx.$queryRaw<Clinic[]>`SELECT id,name,slug,timezone,currency,status FROM clinics WHERE id=app_clinic()`;
    const window = range(clinic,request.date,request.view);
    const has = (permission: Permission) => member.permissions.includes(permission);
    const search = (request.query ?? "").trim().slice(0,100);
    const branchIds = member.branchIds;
    const provider = member.role === "doctor" ? member.membershipId : null;
    const appointments = has("appointment.read") ? await tx.$queryRaw<Appointment[]>`SELECT a.id,a.patient_id AS "patientId",a.staff_id AS "doctorId",concat_ws(' ',p.first_name,p.last_name) AS name,s.name AS service,d.display_name AS doctor,b.name AS branch,a.starts_at AS "startsAt",a.ends_at AS "endsAt",a.status,a.source, EXISTS(SELECT 1 FROM encounters e WHERE e.clinic_id=a.clinic_id AND e.appointment_id=a.id) AS "hasEncounter"
      FROM appointments a JOIN patients p ON p.id=a.patient_id JOIN services s ON s.id=a.service_id JOIN staff_profiles d ON d.id=a.staff_id JOIN branches b ON b.id=a.branch_id
      WHERE a.clinic_id=app_clinic() AND a.starts_at>=${window.start} AND a.starts_at<${window.end}
      AND (cardinality(${branchIds}::uuid[])=0 OR a.branch_id=ANY(${branchIds}::uuid[]))
      AND (${provider}::uuid IS NULL OR d.membership_id=${provider}::uuid) ORDER BY a.starts_at` : [];
    const patients = has("patient.read") ? await tx.$queryRaw<Patient[]>`SELECT p.id,p.uhid::text AS uhid,concat_ws(' ',p.first_name,p.last_name) AS name,p.phone,
      EXISTS(SELECT 1 FROM patient_consents c WHERE c.clinic_id=p.clinic_id AND c.patient_id=p.id AND c.kind='whatsapp' AND c.version='1' AND c.granted) AS "whatsappConsent" FROM patients p
      WHERE p.clinic_id=app_clinic() AND (${search}='' OR strpos(lower(concat_ws(' ',p.first_name,p.last_name,p.phone,p.uhid::text)),lower(${search}))>0)
      AND (cardinality(${branchIds}::uuid[])=0 OR EXISTS(SELECT 1 FROM appointments a WHERE a.patient_id=p.id AND a.branch_id=ANY(${branchIds}::uuid[]))) ORDER BY p.created_at DESC LIMIT 100` : [];
    const invoices = has("billing.read") ? await tx.$queryRaw<Invoice[]>`SELECT i.id,i.number::text AS number,concat_ws(' ',p.first_name,p.last_name) AS patient,
      coalesce((SELECT line.description FROM invoice_items line WHERE line.clinic_id=i.clinic_id AND line.invoice_id=i.id ORDER BY line.id LIMIT 1),s.name) AS service,
      i.subtotal_minor+i.tax_minor AS total,i.paid_minor AS paid,trim(i.currency) AS currency,i.issued_at AS date,
      EXISTS(SELECT 1 FROM treatment_sessions t JOIN package_balances b ON b.clinic_id=t.clinic_id AND b.plan_id=t.plan_id AND b.item_id=t.item_id
        WHERE t.clinic_id=i.clinic_id AND t.appointment_id=a.id AND b.invoice_id<>i.id) AS "packageCovered",
      EXISTS(SELECT 1 FROM online_checkouts x WHERE x.clinic_id=i.clinic_id AND x.invoice_id=i.id AND x.status='open') AS "onlinePending"
      FROM invoices i JOIN patients p ON p.id=i.patient_id JOIN appointments a ON a.id=i.appointment_id JOIN services s ON s.id=a.service_id
      WHERE i.clinic_id=app_clinic() AND (cardinality(${branchIds}::uuid[])=0 OR a.branch_id=ANY(${branchIds}::uuid[])) ORDER BY i.issued_at DESC LIMIT 100` : [];
    const [metrics] = has("appointment.read") ? await tx.$queryRaw<{booked:number;arrived:number;online:number;completed:number}[]>`SELECT count(*) FILTER(WHERE status IN ('booked','arrived','completed'))::int AS booked,count(*) FILTER(WHERE status='arrived')::int AS arrived,count(*) FILTER(WHERE source='website')::int AS online,count(*) FILTER(WHERE status='completed')::int AS completed FROM appointments a JOIN staff_profiles s ON s.id=a.staff_id WHERE a.clinic_id=app_clinic() AND starts_at>=${window.today} AND starts_at<${window.tomorrow} AND (cardinality(${branchIds}::uuid[])=0 OR a.branch_id=ANY(${branchIds}::uuid[])) AND (${provider}::uuid IS NULL OR s.membership_id=${provider}::uuid)` : [];
    const [balance] = has("billing.read") ? await tx.$queryRaw<{paid:number;outstanding:number}[]>`SELECT
      coalesce((SELECT sum(p.amount_minor) FROM payments p JOIN invoices i ON i.id=p.invoice_id JOIN appointments a ON a.id=i.appointment_id WHERE p.clinic_id=app_clinic() AND p.paid_at>=${window.today} AND p.paid_at<${window.tomorrow} AND (cardinality(${branchIds}::uuid[])=0 OR a.branch_id=ANY(${branchIds}::uuid[]))),0)::float8 AS paid,
      coalesce((SELECT sum(i.subtotal_minor+i.tax_minor-i.paid_minor) FROM invoices i JOIN appointments a ON a.id=i.appointment_id WHERE i.clinic_id=app_clinic() AND (cardinality(${branchIds}::uuid[])=0 OR a.branch_id=ANY(${branchIds}::uuid[]))),0)::float8 AS outstanding` : [];
    const manage = has("settings.read") || has("staff.write") || has("catalogue.write") || has("appointment.write");
    const settings = manage ? {...await bookingCatalogue(tx,branchIds),hours:await hours(tx)} : null;
    const staff = has("staff.write") ? await tx.$queryRaw<Staff[]>`SELECT m.id,m.user_id AS "userId",u.name,u.email,m.role_key AS role,m.active FROM memberships m JOIN users u ON u.id=m.user_id WHERE m.clinic_id=app_clinic() ORDER BY u.name` : [];
    const [site] = has("website.write") ? await siteSettings(tx,false) : [];
    const audit = has("audit.read") ? await tx.$queryRaw<{id:string;action:string;name:string|null;at:Date}[]>`SELECT a.id::text,a.action,u.name,a.recorded_at AS at FROM audit_logs a LEFT JOIN users u ON a.user_id=u.id WHERE a.clinic_id=app_clinic() ORDER BY a.id DESC LIMIT 50` : [];
    const [domain] = manage || site ? await tx.$queryRaw<{host:string;published:boolean}[]>`SELECT d.host,(s.published_at IS NOT NULL) AS published
      FROM clinic_domains d LEFT JOIN sites s ON s.clinic_id=d.clinic_id WHERE d.clinic_id=app_clinic() AND d.type='subdomain' AND d.verified_at IS NOT NULL LIMIT 1` : [];
    return {clinic,role:member.role,permissions:member.permissions,window,appointments,patients,invoices,metrics,balance,settings,staff,site,audit,host:domain?.host,sitePublished:domain?.published??false};
  });
}

async function readProfilePatient(tx:Transaction,{branchIds,role,membershipId}:Member,patientId:string){
  const provider=role==="doctor"?membershipId:null;
  const [patient]=await tx.$queryRaw<(Patient&{clinic:string;timezone:string;currency:string})[]>`SELECT p.id,p.uhid::text AS uhid,concat_ws(' ',p.first_name,p.last_name) AS name,p.phone,c.name AS clinic,c.timezone,c.currency,
      EXISTS(SELECT 1 FROM patient_consents x WHERE x.clinic_id=p.clinic_id AND x.patient_id=p.id AND x.kind='whatsapp' AND x.version='1' AND x.granted) AS "whatsappConsent"
      FROM patients p JOIN clinics c ON c.id=p.clinic_id WHERE p.clinic_id=app_clinic() AND p.id=${patientId}::uuid AND
      ((cardinality(${branchIds}::uuid[])=0 AND ${provider}::uuid IS NULL) OR EXISTS(SELECT 1 FROM appointments a JOIN staff_profiles s ON s.clinic_id=a.clinic_id AND s.id=a.staff_id
        WHERE a.clinic_id=p.clinic_id AND a.patient_id=p.id AND (cardinality(${branchIds}::uuid[])=0 OR a.branch_id=ANY(${branchIds}::uuid[])) AND (${provider}::uuid IS NULL OR s.membership_id=${provider}::uuid)))`;
  check(patient,404,notFound);
  return patient;
}

export function patientProfile(actor:Actor,clinicId:string,patientId:string){
  patientId=uuid.parse(patientId);
  return clinicAction(actor,clinicId,"patient.read",async(tx,member)=>{
    const {branchIds,permissions,role}=member;
    const provider=role==="doctor"?member.membershipId:null;
    const patient=await readProfilePatient(tx,member,patientId);
    const visits=permissions.includes("appointment.read")?await tx.$queryRaw<{id:string;service:string;doctor:string;branch:string;startsAt:Date;status:Status;hasEncounter:boolean}[]>`
      SELECT a.id,s.name AS service,d.display_name AS doctor,b.name AS branch,a.starts_at AS "startsAt",a.status,EXISTS(SELECT 1 FROM encounters e WHERE e.clinic_id=a.clinic_id AND e.appointment_id=a.id) AS "hasEncounter"
      FROM appointments a JOIN services s ON s.id=a.service_id JOIN staff_profiles d ON d.id=a.staff_id JOIN branches b ON b.id=a.branch_id
      WHERE a.clinic_id=app_clinic() AND a.patient_id=${patientId}::uuid AND (cardinality(${branchIds}::uuid[])=0 OR a.branch_id=ANY(${branchIds}::uuid[]))
      AND (${provider}::uuid IS NULL OR d.membership_id=${provider}::uuid) ORDER BY abs(extract(epoch FROM (a.starts_at-now()))) LIMIT 60`:[];
    const [balance]=permissions.includes("billing.read")?await tx.$queryRaw<{outstanding:number}[]>`SELECT coalesce(sum(i.subtotal_minor+i.tax_minor-i.paid_minor),0)::float8 AS outstanding
      FROM invoices i JOIN appointments a ON a.clinic_id=i.clinic_id AND a.id=i.appointment_id WHERE i.clinic_id=app_clinic() AND i.patient_id=${patientId}::uuid
      AND (cardinality(${branchIds}::uuid[])=0 OR a.branch_id=ANY(${branchIds}::uuid[]))`:[];
    await log(tx,clinicId,actor.id,"patient.viewed","patient",patientId);
    const booking=permissions.includes("appointment.write")?await bookingCatalogue(tx,branchIds):null;
    return {patient,visits,balance,permissions,role,booking};
  });
}

const optionalText = z.string().trim().max(1800);
const enabled = z.boolean();
const settingsSchema = z.discriminatedUnion("kind", [
  z.object({kind:z.literal("clinic"), name:label,timezone}),
  z.object({kind:z.literal("branch"),id:uuid.optional(),name:label,address:optionalText,phone:z.union([phone,z.literal("")])}),
  z.object({kind:z.literal("department"),id:uuid.optional(),name:label,slug,description:optionalText,visible:enabled}),
  z.object({kind:z.literal("service"),id:uuid.optional(),name:label,slug,departmentId:uuid,description:optionalText,minutes:z.coerce.number().int().min(5).max(480),price:z.coerce.number().int().min(0).max(100000000),tax:z.coerce.number().int().min(0).max(10000),visible:enabled,online:enabled}),
  z.object({kind:z.literal("staff"),name:label,email,password,role:z.enum(["clinic_admin","doctor","receptionist","nurse_assistant","accountant","pharmacist_lab","content_manager"])}),
  z.object({kind:z.literal("staff-access"),id:uuid,active:enabled}),
  z.object({kind:z.literal("doctor"),membershipId:uuid,departmentId:uuid,slug,name:label,qualification:optionalText,bio:optionalText,photo,visible:enabled,serviceIds:z.array(uuid).max(100)}),
  z.object({kind:z.literal("hours"),staffId:uuid,branchId:uuid,weekday:z.coerce.number().int().min(1).max(7),start:hour,end:hour}),
  z.object({kind:z.literal("time-off"),staffId:uuid,startsAt:z.iso.datetime({offset:true}),endsAt:z.iso.datetime({offset:true})}),
  z.object({kind:z.literal("site"),theme:z.enum(themeKeys),headline:label,intro:optionalText,hero:photo}),
]);
const settingsPermissions = {
  clinic:"settings.write",branch:"settings.write",department:"catalogue.write",service:"catalogue.write",staff:"staff.write",
  "staff-access":"staff.write",doctor:"staff.write",hours:"settings.write","time-off":"settings.write",site:"website.write",
} as const;
async function planLimit(tx:Transaction,key:"branches"|"clinicians") {
  const [row] = await tx.$queryRaw<{limit:number}[]>`SELECT (p.limits->>${key})::int AS limit FROM clinics c JOIN plans p ON p.id=c.plan_id WHERE c.id=app_clinic() FOR UPDATE OF c`;
  const [existing] = key==="branches" ? await tx.$queryRaw<{count:number}[]>`SELECT count(*)::int AS count FROM branches WHERE clinic_id=app_clinic()` : await tx.$queryRaw<{count:number}[]>`SELECT count(*)::int AS count FROM staff_profiles WHERE clinic_id=app_clinic()`;
  check(existing.count<row.limit,409,`The current plan allows ${row.limit} ${key}.`);
}
export async function saveSettings(actor:Actor,clinicId:string,input:unknown) {
  const data = settingsSchema.parse(input);
  return clinicAction(actor,clinicId,settingsPermissions[data.kind],async(tx,member)=>{
    let id: string | undefined;
    switch (data.kind) {
      case "clinic":
        await tx.$executeRaw`UPDATE clinics SET name=${data.name},timezone=${data.timezone},updated_at=now() WHERE id=app_clinic()`;
        id=clinicId;
        break;
      case "branch": {
        if (!data.id) await planLimit(tx,"branches");
        const [row] = data.id ? await tx.$queryRaw<{id:string}[]>`UPDATE branches SET name=${data.name},address=${data.address||null},phone=${data.phone||null} WHERE id=${data.id}::uuid AND clinic_id=app_clinic() RETURNING id` :
          await tx.$queryRaw<{id:string}[]>`INSERT INTO branches(clinic_id,name,address,phone) VALUES(app_clinic(),${data.name},${data.address||null},${data.phone||null}) RETURNING id`;
        id=row?.id;
        break;
      }
      case "department": {
        const [row] = data.id ? await tx.$queryRaw<{id:string}[]>`UPDATE departments SET name=${data.name},slug=${data.slug},description=${data.description},show_on_website=${data.visible} WHERE id=${data.id}::uuid AND clinic_id=app_clinic() RETURNING id` :
          await tx.$queryRaw<{id:string}[]>`INSERT INTO departments(clinic_id,name,slug,description,show_on_website) VALUES(app_clinic(),${data.name},${data.slug},${data.description},${data.visible}) RETURNING id`;
        id=row?.id;
        break;
      }
      case "service": {
        check(!data.online||data.visible,400,"Show the service on the website to allow online booking.");
        const [row] = data.id ? await tx.$queryRaw<{id:string}[]>`UPDATE services SET name=${data.name},slug=${data.slug},department_id=${data.departmentId}::uuid,description=${data.description},duration_minutes=${data.minutes},price_minor=${data.price},tax_basis_points=${data.tax},show_on_website=${data.visible},is_bookable_online=${data.online} WHERE id=${data.id}::uuid AND clinic_id=app_clinic() RETURNING id` :
          await tx.$queryRaw<{id:string}[]>`INSERT INTO services(clinic_id,department_id,pack_key,name,slug,description,duration_minutes,price_minor,tax_basis_points,show_on_website,is_bookable_online) VALUES(app_clinic(),${data.departmentId}::uuid,(SELECT specialty_primary FROM clinics WHERE id=app_clinic()),${data.name},${data.slug},${data.description},${data.minutes},${data.price},${data.tax},${data.visible},${data.online}) RETURNING id`;
        id=row?.id;
        break;
      }
      case "staff": {
        check(member.role==="clinic_owner"||data.role!=="clinic_admin",403,"Only the clinic owner can add clinic administrators.");
        const [user] = await tx.$queryRaw<{id:string}[]>`INSERT INTO users(name,email,password_hash) VALUES(${data.name},${data.email},${hashPassword(data.password)}) ON CONFLICT(email) DO NOTHING RETURNING id`;
        check(user,409,"That email already has an account. Use a different staff address.");
        const [row] = await tx.$queryRaw<{id:string}[]>`INSERT INTO memberships(clinic_id,user_id,role_key) VALUES(app_clinic(),${user.id}::uuid,${data.role}) RETURNING id`;
        id=row.id;
        break;
      }
      case "staff-access": {
        const [row] = await tx.$queryRaw<{id:string}[]>`UPDATE memberships SET active=${data.active} WHERE clinic_id=app_clinic() AND id=${data.id}::uuid AND user_id<>${actor.id}::uuid AND role_key<>'clinic_owner' AND (${member.role==="clinic_owner"} OR role_key<>'clinic_admin') RETURNING id`;
        id=row?.id;
        break;
      }
      case "doctor": {
        const [doctor] = await tx.$queryRaw<{id:string}[]>`SELECT id FROM memberships WHERE clinic_id=app_clinic() AND id=${data.membershipId}::uuid AND role_key='doctor' AND active`;
        check(doctor,404,notFound);
        const [profile] = await tx.$queryRaw<{id:string}[]>`SELECT id FROM staff_profiles WHERE clinic_id=app_clinic() AND membership_id=${data.membershipId}::uuid`;
        if (!profile) await planLimit(tx,"clinicians");
        const [row] = await tx.$queryRaw<{id:string}[]>`INSERT INTO staff_profiles(clinic_id,membership_id,department_id,display_name,slug,qualification,bio,photo_url,show_on_website)
          VALUES(app_clinic(),${data.membershipId}::uuid,${data.departmentId}::uuid,${data.name},${data.slug},${data.qualification.split(",").map((value)=>value.trim()).filter(Boolean)}::text[],${data.bio},${data.photo||null},${data.visible})
          ON CONFLICT(clinic_id,membership_id) DO UPDATE SET department_id=excluded.department_id,display_name=excluded.display_name,slug=excluded.slug,qualification=excluded.qualification,bio=excluded.bio,photo_url=excluded.photo_url,show_on_website=excluded.show_on_website RETURNING id`;
        id=row.id;
        await tx.$executeRaw`DELETE FROM staff_services WHERE clinic_id=app_clinic() AND staff_id=${id}::uuid`;
        for (const service of new Set(data.serviceIds)) await tx.$executeRaw`INSERT INTO staff_services(clinic_id,staff_id,service_id) VALUES(app_clinic(),${id}::uuid,${service}::uuid)`;
        break;
      }
      case "hours": {
        check(data.start<data.end,400,"Closing time must be after opening time.");
        const [row] = await tx.$queryRaw<{id:string}[]>`INSERT INTO working_hours(clinic_id,staff_id,branch_id,weekday,start_time,end_time)
          VALUES(app_clinic(),${data.staffId}::uuid,${data.branchId}::uuid,${data.weekday}::smallint,${data.start}::time,${data.end}::time)
          ON CONFLICT(clinic_id,staff_id,branch_id,weekday) DO UPDATE SET start_time=excluded.start_time,end_time=excluded.end_time RETURNING id`;
        id=row.id;
        break;
      }
      case "time-off": {
        const start = new Date(data.startsAt), end = new Date(data.endsAt);
        check(start<end,400,"Time off must end after it starts.");
        await lockClinician(tx,data.staffId);
        const [overlap] = await tx.$queryRaw<{id:string}[]>`SELECT id FROM appointments WHERE clinic_id=app_clinic() AND staff_id=${data.staffId}::uuid AND status IN ('booked','arrived') AND starts_at<${end} AND ends_at>${start} LIMIT 1`;
        check(!overlap,409,"Reschedule existing appointments before adding time off.");
        const [row] = await tx.$queryRaw<{id:string}[]>`INSERT INTO time_off(clinic_id,staff_id,starts_at,ends_at) VALUES(app_clinic(),${data.staffId}::uuid,${start},${end}) RETURNING id`;
        id=row.id;
        break;
      }
      case "site": {
        const published=await publishLegacySite(tx,actor,clinicId,data);
        return {id:published.id};
      }
    }
    check(id,404,notFound);
    await log(tx,clinicId,actor.id,`settings.${data.kind}.saved`,data.kind,id);
    await event(tx,clinicId,`settings.${data.kind}.saved`,{id});
    return {id};
  });
}


const choices = z.object({branchId:uuid,staffId:uuid,serviceId:uuid,date:day});
const slotInput = choices.extend({startsAt:z.iso.datetime({offset:true})});
const personInput = {firstName:label,lastName:z.string().trim().max(120),phone};
const contactChoice={whatsappConsent:z.boolean().default(false)};
const websiteBooking = slotInput.extend({...personInput,...phoneVerification.shape,consent:z.literal(true),...contactChoice});
const staffBooking = slotInput.extend({...personInput,...contactChoice});
const appointmentAction = z.object({id:uuid,status:z.enum(["arrived","completed","cancelled","no_show"])});
const money = z.coerce.number().int().positive().max(110000000);
const paymentInput = z.object({invoiceId:uuid, requestId:uuid, amount:money, method:z.enum(["cash","upi","card"]), reference:z.string().trim().max(100)});
type Choice = z.infer<typeof choices>;

async function lockClinician(tx:Transaction,staffId:string) {
  const [row] = await tx.$queryRaw<{id:string}[]>`SELECT id FROM staff_profiles WHERE clinic_id=app_clinic() AND id=${staffId}::uuid FOR UPDATE`;
  check(row,404,notFound);
}
async function scheduling(tx:Transaction,select:Choice,publicOnly:boolean) {
  const [option] = await tx.$queryRaw<{minutes:number;timezone:string;start:string;end:string;service:string;currency:string}[]>`SELECT s.duration_minutes AS minutes,c.timezone,h.start_time::text AS start,h.end_time::text AS "end",s.name AS service,trim(c.currency) AS currency
    FROM services s JOIN staff_services a ON a.service_id=s.id JOIN staff_profiles p ON p.id=a.staff_id JOIN memberships m ON m.id=p.membership_id JOIN working_hours h ON h.staff_id=p.id JOIN clinics c ON c.id=s.clinic_id
    JOIN departments sd ON sd.id=s.department_id JOIN departments pd ON pd.id=p.department_id
    WHERE s.clinic_id=app_clinic() AND s.id=${select.serviceId}::uuid AND p.id=${select.staffId}::uuid AND h.branch_id=${select.branchId}::uuid
    AND h.weekday=extract(isodow from ${select.date}::date) AND m.active
    AND (${!publicOnly} OR (p.show_on_website AND s.show_on_website AND s.is_bookable_online AND sd.show_on_website AND pd.show_on_website
      AND EXISTS(SELECT 1 FROM sites w WHERE w.clinic_id=c.id AND w.published_at IS NOT NULL)))`;
  if (!option) return null;
  const origin = DateTime.fromISO(select.date,{zone:option.timezone}).startOf("day");
  const today = DateTime.now().setZone(option.timezone).startOf("day");
  if (origin < today || origin > today.plus({days:90})) return null;
  return { ...option, from:origin.toJSDate(), to:origin.plus({days:1}).toJSDate() };
}
async function slots(tx:Transaction,select:Choice,publicOnly:boolean,ignore?:string) {
  const option = await scheduling(tx,select,publicOnly);
  if (!option) return [];
  const occupied = await tx.$queryRaw<{startsAt:Date;endsAt:Date}[]>`SELECT starts_at AS "startsAt",ends_at AS "endsAt" FROM appointments
    WHERE clinic_id=app_clinic() AND staff_id=${select.staffId}::uuid AND status NOT IN('cancelled','no_show') AND starts_at<${option.to} AND ends_at>${option.from} AND (${ignore??null}::uuid IS NULL OR id<>${ignore??null}::uuid)
    UNION ALL SELECT starts_at,ends_at FROM time_off WHERE clinic_id=app_clinic() AND staff_id=${select.staffId}::uuid AND starts_at<${option.to} AND ends_at>${option.from}`;
  return createSlots(select.date,option.timezone,option.start,option.end,option.minutes,occupied);
}
export function availableSlots(host:HostClinic|null,actor:Actor|null,clinicId:string|undefined,input:unknown) {
  const select=choices.parse(input);
  if (host) return withScope({clinicId:host.id},(tx)=>slots(tx,select,true));
  check(actor&&clinicId,401,"Sign in to view clinic availability.");
  return clinicAction(actor,clinicId,"appointment.write",(tx,member)=>{checkBranch(member,select.branchId);return slots(tx,select,false);});
}
async function findPatient(tx:Transaction,data:z.infer<typeof staffBooking>|z.infer<typeof patientInput>) {
  const [inserted] = await tx.$queryRaw<{id:string}[]>`INSERT INTO patients(clinic_id,first_name,last_name,phone) VALUES(app_clinic(),${data.firstName},${data.lastName},${data.phone})
    ON CONFLICT(clinic_id,phone) DO NOTHING RETURNING id`;
  if (inserted) return inserted;
  const [existing] = await tx.$queryRaw<{id:string}[]>`SELECT id FROM patients WHERE clinic_id=app_clinic() AND phone=${data.phone}`;
  return existing;
}
const patientInput = z.object(personInput);
export function registerPatient(actor:Actor,clinicId:string,input:unknown) {
  const data = patientInput.parse(input);
  return clinicAction(actor,clinicId,"patient.write",async(tx)=>{
    const patient=await findPatient(tx,data);
    await log(tx,clinicId,actor.id,"patient.registered","patient",patient.id);
    await event(tx,clinicId,"patient.registered",{patientId:patient.id});
    return patient;
  });
}
async function writeBooking(tx:Transaction,clinicId:string,data:z.infer<typeof slotInput>&({firstName:string;lastName:string;phone:string}|{patientId:string}),actorId:string|null,source=actorId?"reception":"website",whatsappConsent=false) {
  await lockClinician(tx,data.staffId);
  const open = await slots(tx,data,!actorId);
  const selected = open.find((slot)=>slot.startsAt.getTime()===new Date(data.startsAt).getTime());
  check(selected,409,"That time is unavailable. Select a new time.");
  const patient = "patientId" in data?{id:data.patientId}:await findPatient(tx,data);
  const [appointment] = await tx.$queryRaw<{id:string}[]>`INSERT INTO appointments(clinic_id,branch_id,patient_id,staff_id,service_id,starts_at,ends_at,source,created_by)
    VALUES(app_clinic(),${data.branchId}::uuid,${patient.id}::uuid,${data.staffId}::uuid,${data.serviceId}::uuid,${selected.startsAt},${selected.endsAt},${source},${actorId}::uuid) RETURNING id`;
  if (!actorId) await tx.$executeRaw`INSERT INTO patient_consents(clinic_id,patient_id,kind,version,granted) VALUES(app_clinic(),${patient.id}::uuid,'booking','1',true) ON CONFLICT DO NOTHING`;
  if(whatsappConsent)await storeWhatsAppConsent(tx,clinicId,patient.id,actorId,true);
  await tx.$executeRaw`INSERT INTO appointment_events(clinic_id,appointment_id,to_status,actor_id) VALUES(app_clinic(),${appointment.id}::uuid,'booked',${actorId}::uuid)`;
  await log(tx,clinicId,actorId,"appointment.created","appointment",appointment.id);
  await event(tx,clinicId,"appointment.created",{appointmentId:appointment.id});
  await queueWhatsApp(tx,"appointment.created",appointment.id,new Date(),selected.startsAt);
  for (const minutes of [1440,120]) {
    const reminderAt=new Date(selected.startsAt.getTime()-minutes*60000);
    if (reminderAt.getTime()>Date.now()){
      await event(tx,clinicId,"appointment.reminder",{appointmentId:appointment.id,startsAt:selected.startsAt},reminderAt);
      await queueWhatsApp(tx,"appointment.reminder",appointment.id,reminderAt,selected.startsAt);
    }
  }
  return {id:appointment.id,patientId:patient.id,...selected};
}
export async function bookWebsite(host:HostClinic,input:unknown) {
  const data=websiteBooking.parse(input);
  const outcome = await withScope({clinicId:host.id},async(tx)=>{
    if(!await verifyPhoneCode(tx,host.id,data,"booking"))return null;
    return writeBooking(tx,host.id,data,null,"website",data.whatsappConsent);
  });
  check(outcome,400,"The verification code is incorrect or expired.");
  return {id:outcome.id,startsAt:outcome.startsAt,endsAt:outcome.endsAt};
}
export function bookPatientPortal(host:HostClinic,token:string|undefined,input:unknown){
  const data=slotInput.extend({consent:z.literal(true),firstName:personInput.firstName.optional(),lastName:personInput.lastName.default(""),...contactChoice}).parse(input);
  return portalAction(host,token,async(tx,session)=>{
    check(session.patientId||data.firstName,400,"Enter your name for this appointment.");
    const identity=session.patientId?{patientId:session.patientId}:{firstName:data.firstName!,lastName:data.lastName,phone:session.phone};
    const booked=await writeBooking(tx,host.id,{...data,...identity},null,"portal",data.whatsappConsent);
    if(!session.patientId)await linkPortalPatient(tx,host.id,token,booked.patientId);
    return {id:booked.id,startsAt:booked.startsAt,endsAt:booked.endsAt};
  },true);
}
export function bookStaff(actor:Actor,clinicId:string,input:unknown) {
  const data=staffBooking.parse(input);
  return clinicAction(actor,clinicId,"appointment.write",(tx,member)=>{checkBranch(member,data.branchId);return writeBooking(tx,clinicId,data,actor.id,"reception",data.whatsappConsent);});
}
export function bookExistingPatient(actor:Actor,clinicId:string,input:unknown){
  const data=slotInput.extend({patientId:uuid,...contactChoice}).parse(input);
  return clinicAction(actor,clinicId,"appointment.write",async(tx,member)=>{
    check(member.permissions.includes("patient.read"),403,"Patient access is required to book a return visit.");
    checkBranch(member,data.branchId);
    await readProfilePatient(tx,member,data.patientId);
    return writeBooking(tx,clinicId,data,actor.id,"reception",data.whatsappConsent);
  });
}
export function bookLead(actor:Actor,clinicId:string,input:unknown){
  const data=slotInput.extend({leadId:uuid,...contactChoice}).parse(input);
  return clinicAction(actor,clinicId,"lead.write",async(tx,member)=>{
    check(member.permissions.includes("appointment.write"),403,"Appointment access is required to convert this inquiry.");
    const [lead]=await tx.$queryRaw<{firstName:string;lastName:string;phone:string;branchId:string;status:string;appointmentId:string|null}[]>`
      SELECT first_name AS "firstName",last_name AS "lastName",phone,branch_id AS "branchId",status,appointment_id AS "appointmentId"
      FROM leads WHERE clinic_id=app_clinic() AND id=${data.leadId}::uuid FOR UPDATE`;
    check(lead,404,notFound);
    checkBranch(member,lead.branchId);
    if(lead.appointmentId){
      const [existing]=await tx.$queryRaw<{id:string;startsAt:Date;branchId:string}[]>`SELECT id,starts_at AS "startsAt",branch_id AS "branchId" FROM appointments
        WHERE clinic_id=app_clinic() AND id=${lead.appointmentId}::uuid`;
      check(existing,404,notFound);
      checkBranch(member,existing.branchId);
      return {id:existing.id,startsAt:existing.startsAt};
    }
    check(lead.status!=="closed",409,"Reopen the inquiry before booking.");
    check(data.branchId===lead.branchId,400,"Use the location requested in this inquiry.");
    const {id,startsAt}=await writeBooking(tx,clinicId,{...data,firstName:lead.firstName,lastName:lead.lastName,phone:lead.phone},actor.id,"lead",data.whatsappConsent);
    await tx.$executeRaw`UPDATE leads SET status='booked',appointment_id=${id}::uuid,assigned_to=${actor.id}::uuid,updated_at=now()
      WHERE clinic_id=app_clinic() AND id=${data.leadId}::uuid`;
    await log(tx,clinicId,actor.id,"lead.converted","lead",data.leadId,{appointmentId:id});
    await event(tx,clinicId,"lead.converted",{leadId:data.leadId,appointmentId:id});
    return {id,startsAt};
  });
}
const treatmentSlotInput=z.object({itemId:uuid,date:day});
export function treatmentSlots(actor:Actor,clinicId:string,input:unknown) {
  const data=treatmentSlotInput.parse(input);
  return clinicAction(actor,clinicId,"clinical.write",async(tx,member)=>{
    const item=await schedulableTreatment(tx,member,data.itemId,data.date);
    return slots(tx,{...item,date:data.date},false);
  });
}
export function bookTreatment(actor:Actor,clinicId:string,input:unknown) {
  const data=treatmentSlotInput.extend({startsAt:z.iso.datetime({offset:true})}).parse(input);
  return clinicAction(actor,clinicId,"clinical.write",async(tx,member)=>{
    const requested=await schedulableTreatment(tx,member,data.itemId,data.date);
    await lockClinician(tx,requested.staffId);
    const item=await schedulableTreatment(tx,member,data.itemId,data.date,true);
    const booking=await writeBooking(tx,clinicId,{...item,date:data.date,startsAt:data.startsAt},actor.id);
    await recordTreatmentBooking(tx,actor,clinicId,booking.id,item);
    return booking;
  });
}
export function rescheduleAppointment(actor:Actor,clinicId:string,input:unknown) {
  const data=slotInput.extend({id:uuid}).parse(input);
  return clinicAction(actor,clinicId,"appointment.write",async(tx,member)=>{
    checkBranch(member,data.branchId);
    await lockClinician(tx,data.staffId);
    const [record]=await tx.$queryRaw<{branchId:string;staffId:string;serviceId:string;linked:boolean;expiresOn:string|null}[]>`
      SELECT a.branch_id AS "branchId",a.staff_id AS "staffId",a.service_id AS "serviceId",
        (t.appointment_id IS NOT NULL) AS linked,b.expires_on::text AS "expiresOn"
      FROM appointments a LEFT JOIN treatment_sessions t ON t.clinic_id=a.clinic_id AND t.appointment_id=a.id
      LEFT JOIN package_balances b ON b.clinic_id=t.clinic_id AND b.plan_id=t.plan_id AND b.item_id=t.item_id
      WHERE a.clinic_id=app_clinic() AND a.id=${data.id}::uuid AND a.status='booked' FOR UPDATE OF a`;
    check(record,404,notFound);
    checkBranch(member,record.branchId);
    check(!record.linked||(data.branchId===record.branchId&&data.staffId===record.staffId&&data.serviceId===record.serviceId),
      409,"Keep the same branch, clinician and service when rescheduling a treatment session.");
    check(!record.expiresOn||data.date<=record.expiresOn,409,"Choose a date within the package validity period.");
    const open=await slots(tx,data,false,data.id);
    const selected=open.find((slot)=>slot.startsAt.getTime()===new Date(data.startsAt).getTime());
    check(selected,409,"That time is unavailable. Select a new time.");
    await tx.$executeRaw`UPDATE appointments SET starts_at=${selected.startsAt},ends_at=${selected.endsAt},branch_id=${data.branchId}::uuid,staff_id=${data.staffId}::uuid,service_id=${data.serviceId}::uuid WHERE clinic_id=app_clinic() AND id=${data.id}::uuid`;
    await log(tx,clinicId,actor.id,"appointment.rescheduled","appointment",data.id);
    await event(tx,clinicId,"appointment.rescheduled",{appointmentId:data.id});
    await queueWhatsApp(tx,"appointment.rescheduled",data.id,new Date(),selected.startsAt);
    for (const minutes of [1440,120]) {
      const reminderAt=new Date(selected.startsAt.getTime()-minutes*60000);
      if (reminderAt.getTime()>Date.now()){
        await event(tx,clinicId,"appointment.reminder",{appointmentId:data.id,startsAt:selected.startsAt},reminderAt);
        await queueWhatsApp(tx,"appointment.reminder",data.id,reminderAt,selected.startsAt);
      }
    }
    return {id:data.id};
  });
}
export function updateAppointment(actor:Actor,clinicId:string,input:unknown) {
  const data = appointmentAction.parse(input);
  return clinicAction(actor,clinicId,"appointment.write",async(tx,member)=>{
    const [record] = await tx.$queryRaw<{status:Status;branchId:string;startsAt:Date;timezone:string}[]>`SELECT a.status,a.starts_at AS "startsAt",c.timezone,a.branch_id AS "branchId"
      FROM appointments a JOIN clinics c ON c.id=a.clinic_id WHERE a.clinic_id=app_clinic() AND a.id=${data.id}::uuid FOR UPDATE OF a`;
    check(record,404,notFound);
    checkBranch(member,record.branchId);
    if (record.status===data.status) return {id:data.id};
    const now=DateTime.now().setZone(record.timezone);
    const visit=DateTime.fromJSDate(record.startsAt,{zone:record.timezone});
    if (data.status==="arrived") check(visit.startOf("day")<=now.startOf("day"),409,"Check-in opens on the day of the appointment.");
    if (data.status==="no_show") check(visit<=now,409,"The scheduled time must pass before marking a no-show.");
    check(data.status!=="completed",409,"The assigned doctor must sign the consultation to complete this visit.");
    check(record.status==="booked"&&["arrived","cancelled","no_show"].includes(data.status),409,"This visit cannot move to that status.");
    await transitionAppointment(tx,clinicId,actor.id,data.id,record.status,data.status);
    return {id:data.id};
  });
}
export function recordPayment(actor:Actor,clinicId:string,input:unknown) {
  const data=paymentInput.parse(input);
  return clinicAction(actor,clinicId,"billing.write",async(tx,member)=>{
    const [bill] = await tx.$queryRaw<{remaining:number;currency:string;branchId:string}[]>`SELECT i.subtotal_minor+i.tax_minor-i.paid_minor AS remaining,trim(i.currency) AS currency,a.branch_id AS "branchId"
      FROM invoices i JOIN appointments a ON a.id=i.appointment_id WHERE i.clinic_id=app_clinic() AND i.id=${data.invoiceId}::uuid FOR UPDATE OF i`;
    check(bill,404,notFound);
    checkBranch(member,bill.branchId);
    const [prior] = await tx.$queryRaw<{id:string;invoice:string;amount:number;method:string}[]>`SELECT id,invoice_id AS invoice,amount_minor AS amount,method FROM payments WHERE clinic_id=app_clinic() AND request_id=${data.requestId}::uuid`;
    if(prior) {
      check(prior.invoice===data.invoiceId&&prior.amount===data.amount&&prior.method===data.method,409,"This payment reference was already used.");
      return {id:prior.id};
    }
    check(data.amount<=bill.remaining,409,"Enter an amount within the outstanding balance.");
    await assertNoOnlineCheckout(tx,data.invoiceId);
    const [payment]=await tx.$queryRaw<{id:string}[]>`INSERT INTO payments(clinic_id,invoice_id,amount_minor,currency,method,reference,request_id,received_by)
      VALUES(app_clinic(),${data.invoiceId}::uuid,${data.amount},${bill.currency},${data.method},${data.reference||null},${data.requestId}::uuid,${actor.id}::uuid) RETURNING id`;
    await tx.$executeRaw`UPDATE invoices SET paid_minor=paid_minor+${data.amount} WHERE clinic_id=app_clinic() AND id=${data.invoiceId}::uuid`;
    await log(tx,clinicId,actor.id,"payment.received","payment",payment.id);
    await event(tx,clinicId,"payment.received",{paymentId:payment.id,invoiceId:data.invoiceId});
    return payment;
  });
}
export function invoiceReceipt(actor:Actor,clinicId:string,invoiceId:string) {
  uuid.parse(invoiceId);
  return clinicAction(actor,clinicId,"billing.read",async(tx,member)=>{
    const document=await readInvoiceDocument(tx,invoiceId);
    check(document,404,notFound);
    checkBranch(member,document.invoice.branchId);
    return {...document,canCloseCheckout:member.permissions.includes("billing.write")};
  });
}






