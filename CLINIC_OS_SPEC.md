# ClinicOS (working name): Universal Multi-Tenant Clinic Platform

One platform. Many clinics. Each clinic gets its own **dashboard (OS)** and its own **public website**, both driven by the same data.

---

## 1. Vision

- A SaaS that Evolix sells to clinics: General, Dental, Physiotherapy, Skin, Eye, Paediatrics, Gynae, Ortho, Ayurveda and more.
- **Core product** works for any clinic. **Specialty Packs** add the specialty-specific features (tooth chart, body chart, exercise plans and so on).
- Each clinic enters its information **once** (doctors, services, timings, photos). The website, booking, billing and reminders all read from that one source.
- The public website must look like a **big hospital website** (trust, depth, many sections), not like a software dashboard.

### Is it possible to make it universal?
**Yes.** The trick is: never hard-code a specialty into the core. Core stays generic. Specialty is a plug-in made of 6 things (see section 4):

1. Form templates (JSON-driven forms for consultation / assessment)
2. Widgets (tooth chart, body map, photo timeline)
3. Service catalogue seed (default services and prices)
4. Terminology (Patient / Client, Doctor / Therapist, Visit / Session)
5. Website section presets and theme
6. Report presets

A new specialty = a new pack (config + maybe one widget), **not** a new codebase.

---

## 2. Tech Stack (recommended)

| Layer | Choice |
|---|---|
| Language | TypeScript everywhere |
| App | Next.js (App Router) single app, host-based routing |
| UI | Tailwind CSS + shadcn/ui + Radix; Lucide icons |
| DB | PostgreSQL with **Row Level Security (RLS)** |
| ORM | Prisma (or Drizzle) + SQL migrations |
| Auth | Auth.js (credentials + phone OTP), sessions in DB, optional 2FA for staff |
| Jobs / queue | BullMQ + Redis (reminders, notifications, PDFs, exports) |
| Files | S3-compatible storage (Cloudflare R2 / S3) with signed URLs |
| PDF | React-PDF or Playwright-to-PDF for prescriptions and invoices |
| Payments | Razorpay (India) behind a payment-provider interface; Stripe-ready |
| Messaging | WhatsApp Cloud API / MSG91 / Twilio behind a provider interface, plus email (Resend/SES) |
| Search | Postgres full-text (patients, doctors, services) |
| Validation | Zod shared between client and server |
| Tests | Vitest (unit), Playwright (end-to-end) |
| Deploy | Docker; Vercel or a VPS; wildcard subdomain + custom domains |

### 2.1 Routing model (one codebase, three surfaces)

| Host | Surface |
|---|---|
| `admin.yourdomain.com` | **Platform admin** (Evolix staff: create clinics, plans, domains) |
| `app.yourdomain.com` | **Clinic OS dashboard** (staff + patient portal). Clinic is resolved from the logged-in membership |
| `{slug}.yourdomain.com` | **Public clinic website** (default) |
| `www.theirclinic.com` | **Public clinic website** (custom domain, resolved from `clinic_domains`) |

Next.js `middleware.ts` reads the `Host` header, looks up the tenant (cached), and rewrites to the right route group:
`(platform)`, `(app)`, `(site)`.

### 2.2 Folder structure

```
/apps/web
  /app
    /(platform)      # super admin
    /(app)           # clinic dashboard
      /dashboard /patients /appointments /encounters /billing /inventory
      /reports /website /settings /portal
    /(site)          # public clinic websites (section renderer)
    /api             # route handlers, webhooks
/packages
  /db                # schema, migrations, RLS policies, seeds
  /core              # domain logic (services, events, permissions)
  /packs             # specialty packs: general, dental, physio, ...
  /site-kit          # website section components + themes
  /ui                # shared UI
  /notifications     # providers (whatsapp, sms, email) + templates
```

---

## 3. Multi-Tenancy and Security

- Every business table has `clinic_id uuid not null`.
- **Postgres RLS** on every table: `USING (clinic_id = current_setting('app.clinic_id')::uuid)`. Each request sets `app.clinic_id` inside a transaction. Even a coding mistake cannot leak another clinic's data.
- Optional `branch_id` scoping for multi-branch clinics (a user can be limited to certain branches).
- **RBAC:** permission strings (e.g. `patient.read`, `clinical.write`, `billing.refund`) assigned to roles; clinics can create custom roles.
- **Audit log:** every read of a clinical record, every create/update/delete (before/after JSON), login, export, permission change.
- **Encryption:** TLS everywhere, encrypted DB and storage at rest, application-level encryption for sensitive fields (ID numbers).
- **Consent:** store consent for data use, treatment, photos and marketing messages with timestamp and version.
- **Soft delete** for clinical data; hard delete only through an admin-approved purge flow.
- **Backups:** daily DB backups with a tested restore; per-clinic data export (JSON + CSV).
- **Rate limiting + CAPTCHA** on public forms (booking, contact, OTP).
- Compliance targets: India DPDP Act (and optional ABDM/ABHA); keep GDPR/HIPAA-ready (data export, deletion request, access logs).
- Public website only ever reads from **published**, **public-flagged** data (never patient data).

---

## 4. Specialty Pack Architecture

```
packages/packs/<specialty>/
  pack.json            # id, name, terminology, default roles, enabled widgets
  forms/*.json         # form schemas (JSON Schema + UI schema)
  widgets/             # React components (tooth chart, body map, ...)
  services.seed.json   # default services + price hints
  site.presets.json    # website sections + recommended theme
  reports.json         # report definitions
  prescriptions.json   # templates (quick prescriptions)
```

### 4.1 Form engine
- `form_templates` stores a JSON schema per (clinic, pack, kind) such as `consultation`, `assessment`, `intake`, `consent`.
- Clinic can **clone and edit** the default template (add or hide fields).
- Answers are stored in `form_responses.data` (JSONB) with `template_version`, linked to an encounter.
- Field types: text, textarea, number with unit, select, multiselect, checkbox, date, scale (0-10), body-region picker, tooth picker, image annotate, signature, table/repeater, calculated (BMI).

### 4.2 Widgets
- Generic widgets: Vitals panel, Photo timeline (before/after), Document uploader, Signature pad.
- Dental: **Odontogram** (tooth chart).
- Physio: **Body map**, **ROM table**, **Exercise program builder**.

### 4.3 Terminology map (per pack, overridable per clinic)

| Key | General | Dental | Physio |
|---|---|---|---|
| patient | Patient | Patient | Patient / Client |
| provider | Doctor | Dentist | Physiotherapist |
| encounter | Consultation | Visit / Sitting | Session |
| plan | Treatment plan | Treatment plan | Rehab plan |

### 4.4 Enabling packs
- `clinic_modules(clinic_id, module_key, enabled, config jsonb)`.
- Plans decide which modules are allowed. A clinic admin can turn on allowed modules. Navigation, permissions, forms and website sections react to the enabled modules.

---

## 5. Roles and Permissions

### 5.1 Roles

**Platform:** `platform_owner`, `platform_support` (time-limited, logged access, no clinical data by default).

**Clinic (defaults, all editable):** `clinic_owner`, `clinic_admin`, `doctor` (also dentist / physio), `receptionist`, `nurse_assistant`, `accountant`, `pharmacist_lab` (optional), `content_manager` (website only), `patient` (portal).

### 5.2 Permission matrix (default)

| Capability | Owner | Admin | Doctor | Reception | Nurse | Accountant | Content | Patient |
|---|---|---|---|---|---|---|---|---|
| Clinic settings, plan, domains | Y | Y | - | - | - | - | - | - |
| Manage staff and roles | Y | Y | - | - | - | - | - | - |
| Patients: view and register | Y | Y | Y | Y | Y | limited | - | self |
| Appointments: create and edit | Y | Y | own | Y | view | view | - | own |
| Clinical notes / prescriptions | view | view | **Y (own)** | - | partial | - | - | own (shared) |
| Vitals | Y | Y | Y | - | **Y** | - | - | own |
| Billing: create invoice, take payment | Y | Y | optional | Y | - | **Y** | - | pay own |
| Refund / discount above limit | Y | Y | - | - | - | approve | - | - |
| Inventory | Y | Y | - | view | Y | Y | - | - |
| Reports | all | all | own | basic | - | financial | - | - |
| Website editor | Y | Y | bio only | - | - | - | **Y** | - |
| Audit log | Y | Y | - | - | - | - | - | - |
| Export data | Y | - | - | - | - | - | - | self |

Rules: a receptionist never sees clinical notes; a doctor sees only their own earnings; any permission can be customised per clinic.

---

## 6. Database Schema

Conventions: `id uuid pk`, `clinic_id uuid` on every tenant table, `created_at`, `updated_at`, `deleted_at` (soft delete), `created_by`. JSONB for flexible data. Money as integer minor units + `currency`. Times in UTC with clinic timezone stored on `clinics`.

### 6.1 Platform

- **plans**: key, name, price_monthly, limits_json (staff, branches, patients, storage), allowed_modules[]
- **clinics**: slug, name, legal_name, specialty_primary, timezone, currency, locale, status (trial/active/suspended), plan_id, trial_ends_at, owner_user_id, settings jsonb
- **clinic_domains**: clinic_id, host, type (subdomain/custom), verified_at, ssl_status, is_primary
- **clinic_modules**: clinic_id, module_key, enabled, config
- **subscriptions** / **platform_invoices**: provider ids, status, period
- **platform_audit_log**

### 6.2 Identity and access

- **users**: email, phone, password_hash, name, avatar, mfa fields, last_login
- **memberships**: user_id, clinic_id, role_id, branch_ids[], status (a user can belong to many clinics)
- **roles**: clinic_id (null for system), key, name, is_system
- **permissions**: key, description
- **role_permissions**: role_id, permission_key
- **branches**: clinic_id, name, address, geo, phone, timings jsonb, is_main
- **staff_profiles**: membership_id, kind (doctor/nurse/...), display_name, slug, qualification[], specializations[], registration_no, registration_council, experience_years, languages[], bio, photo_id, consultation_fee, **show_on_website**, sort_order, signature_image_id, department_id

### 6.3 Departments and services

- **departments**: name, slug, description, icon, hero_image_id, show_on_website
- **services**: department_id, pack_key, name, slug, description_md, duration_min, price, tax_rate, is_bookable_online, requires_resource_type, show_on_website, faq jsonb, seo jsonb
- **staff_services**: staff_id, service_id, custom_price, custom_duration
- **resources**: branch_id, type (room/chair/machine/bed), name, is_active

### 6.4 Patients

- **patients**: uhid (clinic-unique, auto), first_name, last_name, dob, sex, phone, whatsapp, email, address jsonb, blood_group, occupation, referral_source, photo_id, preferred_language, status, merged_into_id, portal_user_id
- **patient_contacts**: relation, name, phone, is_emergency, is_guardian
- **patient_medical_flags**: type (allergy/condition/medication/habit/implant), label, severity, notes, since (structured, searchable, shown as banner in every encounter)
- **patient_consents**: kind (treatment, data, photo, marketing, whatsapp), version, granted, signed_at, signature_id, ip
- **patient_identifiers**: type (aadhaar/abha/passport), value_encrypted
- **tags** / **patient_tags**

### 6.5 Scheduling

- **working_hours**: staff_id or resource_id or branch_id, weekday, start, end, slot_minutes, buffer_minutes
- **time_off**: owner (staff/branch), start, end, reason (holidays, leave)
- **appointments**: branch_id, patient_id, staff_id, service_id, resource_id, starts_at, ends_at, status (`requested, booked, confirmed, arrived, in_progress, completed, no_show, cancelled, rescheduled`), source (website/reception/phone/whatsapp/portal), mode (in_clinic/video/home), token_no, reason, notes, cancellation_reason, package_balance_id, created_by
- **appointment_events**: appointment_id, from_status, to_status, by, at
- **waitlist**: patient_id, service_id, preferred window
- **queue_tokens**: branch_id, date, token_no, appointment_id, status (live walk-in queue)
- **video_sessions**: appointment_id, provider, join_url (optional telemedicine)

Slot generation = working_hours minus time_off minus existing appointments minus resource conflicts. Use a DB exclusion constraint to prevent double-booking.

### 6.4b Clinical (generic core)

- **encounters**: patient_id, appointment_id, staff_id, branch_id, pack_key, started_at, ended_at, status (open/signed/amended), chief_complaint, summary
- **vitals**: encounter_id, bp_sys, bp_dia, pulse, temp, spo2, weight, height, bmi, resp_rate, glucose, recorded_by
- **clinical_notes**: encounter_id, type (SOAP/free/addendum), content, signed_at, amends_id
- **diagnoses**: encounter_id, code_system (ICD-10), code, label, kind (primary/secondary)
- **form_templates**: clinic_id (null = system default), pack_key, kind, name, schema jsonb, ui_schema jsonb, version, is_active
- **form_responses**: encounter_id, template_id, template_version, data jsonb, signed_at
- **medicines**: name, generic, form, strength, manufacturer (clinic catalogue, importable)
- **prescriptions**: encounter_id, notes, advice, follow_up_date, signed_at, pdf_file_id
- **prescription_items**: medicine_id/free_text, dose, frequency, duration, instructions
- **investigation_orders**: encounter_id, kind (lab/imaging), name, status, result_file_id, result_notes
- **attachments** (generic): entity_type, entity_id, file_id, label, taken_at, tags (tooth no, body region)
- **files**: storage_key, mime, size, checksum, uploaded_by, is_public (public only for website media)

### 6.5b Treatment plans, sessions and packages (generic, used by dental and physio)

- **treatment_plans**: patient_id, staff_id, title, status (draft/proposed/accepted/in_progress/completed/cancelled), estimated_total, accepted_at, accepted_signature_id
- **treatment_plan_items**: plan_id, service_id, target jsonb (`{"tooth":"36","surfaces":["O","D"]}` or `{"region":"lumbar spine","side":"left"}`), sittings_planned, price, priority, status
- **treatment_sessions**: plan_item_id, encounter_id, sitting_no, performed_at, notes, status
- **packages**: service_id, name, sessions_count, price, validity_days (e.g. 10 physio sessions)
- **package_balances**: patient_id, package_id, sessions_total, sessions_used, expires_at, invoice_id

### 6.6 Dental pack tables

- **dental_chart_entries**: patient_id, encounter_id, tooth_fdi (11-48, 51-85), surfaces[], condition (healthy, caries, filling, crown, RCT, missing, implant, bridge, impacted, fracture, mobile...), procedure_service_id, status (existing/planned/done), noted_at, notes
- **dental_perio**: encounter_id, tooth_fdi, pocket_depths jsonb, bleeding, mobility, recession
- **ortho_cases**: patient_id, appliance_type, start_date, expected_months, status
- **ortho_adjustments**: case_id, encounter_id, wire, elastics, notes, next_due
- **lab_orders**: patient_id, plan_item_id, lab_id, item (crown/bridge/denture/aligner), tooth, shade, sent_on, due_on, received_on, fitted_on, cost, status
- **dental_labs**: name, contact
- Tooth numbering system is a clinic setting: FDI (default), Universal, Palmer. Store FDI, convert for display.

### 6.7 Physio pack tables

- **physio_assessments**: encounter_id, pain_scale, pain_regions jsonb, posture notes, rom jsonb (joint, side, active, passive), strength jsonb (muscle, grade 0-5), special_tests jsonb, functional_scores jsonb (e.g. ODI, DASH), goals
- **exercises**: clinic_id (null = system library), name, body_region, description, media_id (video/image), default_sets, default_reps, default_hold
- **exercise_programs**: patient_id, staff_id, title, start_date, end_date, status
- **exercise_program_items**: program_id, exercise_id, sets, reps, hold_sec, frequency, notes
- **exercise_logs**: program_item_id, patient_id, done_on, pain_after, notes (patient portal tracking)
- Outcome tracking: compare functional scores and pain over sessions (chart).

### 6.8 Billing

- **price_lists** / **price_list_items** (optional, e.g. insurance or corporate rates)
- **invoices**: number (clinic-unique series), patient_id, encounter_id, appointment_id, branch_id, status (draft/issued/partially_paid/paid/void), subtotal, discount, tax, total, balance, due_date, notes, pdf_file_id
- **invoice_items**: invoice_id, service_id/item_id, description, qty, unit_price, discount, tax_rate, staff_id (for doctor revenue), treatment_plan_item_id
- **payments**: invoice_id, patient_id, amount, method (cash/upi/card/netbanking/wallet/insurance/online), reference, provider, provider_payment_id, status, received_by, paid_at
- **refunds**: payment_id, amount, reason, approved_by
- **installment_plans** / **installments**: invoice_id, due_date, amount, status
- **cash_register_sessions**: opened_by, opening, closing, variance (daily reconciliation)
- **insurance_claims** (optional later): patient insurance, TPA, claim status

### 6.9 Inventory (optional module)

- **inventory_items**: name, sku, category (medicine/consumable/dental material), unit, reorder_level, is_sellable
- **stock_batches**: item_id, batch_no, expiry, qty, cost
- **stock_movements**: item_id, batch_id, type (purchase/consume/sale/adjust/waste), qty, ref_type, ref_id
- **suppliers**, **purchase_orders**, **purchase_order_items**
- Consumption can be linked to a treatment (auto deduct) and low-stock/expiry alerts feed the notification system.

### 6.10 Communication

- **message_templates**: channel, key, language, body, variables, provider_template_id (WhatsApp templates need approval)
- **reminder_rules**: event (appointment.booked/ -24h / -2h / no_show / follow_up / recall), channel, template_id, enabled
- **messages**: patient_id, channel, template_key, payload, status (queued/sent/delivered/failed), provider_message_id, sent_at
- **notifications** (in-app for staff)
- **outbox_events**: type, payload, status, attempts (reliable domain events, see section 9)

### 6.11 Website CMS

- **sites**: clinic_id, theme_id, theme_tokens jsonb (colors, fonts, radius), logo_id, favicon_id, tagline, contact jsonb, social jsonb, announcement jsonb, languages[], analytics ids, seo defaults, published_at
- **site_themes**: key, name, preview, default_tokens, supported_sections
- **site_pages**: site_id, slug, type (home/about/department/doctor/service/blog/contact/custom/legal), title, seo jsonb, status (draft/published), published_version
- **site_sections**: page_id, type (see 8.3), variant, content jsonb, bindings jsonb, sort_order, is_visible
- **site_nav_items**: site_id, parent_id, label, target (page or url), sort_order, location (header/footer/utility)
- **blog_posts**: author_staff_id, title, slug, body, cover_id, tags, status, published_at
- **testimonials**: patient_name (display only), rating, text, video_url, source (google/manual), approved
- **faqs**: scope (site/department/service), question, answer
- **gallery_items**: media_id, category, caption (before/after pairs supported)
- **accreditations**: name, logo_id, link
- **leads**: source (contact_form/booking_abandoned/whatsapp), name, phone, message, status, assigned_to
- **form_submissions**: site_id, kind, payload, spam_score
- **redirects**, **site_versions** (snapshot on publish; allows rollback)

### 6.12 Audit and reports

- **audit_logs**: user_id, action, entity_type, entity_id, diff jsonb, ip, user_agent, at
- **phi_access_logs**: user_id, patient_id, view, at (who opened which patient)
- Reports use SQL views/materialized views: daily summary, doctor-wise revenue, service-wise, new vs returning, no-show rate, collection, outstanding, referral source, package usage.

---

## 7. Clinic OS (Dashboard) Screens

1. **Login / role redirect / clinic switcher**
2. **Dashboard:** today's appointments, live queue, revenue today, pending bills, low stock, new web bookings and leads, recall due.
3. **Appointments:** day/week calendar by doctor and by resource; drag to reschedule; new booking drawer with slot picker; status actions; walk-in token queue; waitlist.
4. **Patients:** list and search (name, phone, UHID), registration form, merge duplicates, patient profile tabs: Overview, Visits, Treatment plans, Documents, Billing, Messages, Portal access.
5. **Encounter workspace** (doctor): patient banner (allergies, conditions), vitals, pack form (general / dental chart / physio assessment), notes, diagnosis, prescription builder (with templates), orders, attachments, follow-up, "Complete and bill".
6. **Treatment plans and sessions** (dental and physio): plan builder, per-item sittings, package balances.
7. **Billing:** quick invoice from encounter, partial payments, UPI/card/cash, installments, receipts, refunds, daily cash close.
8. **Inventory:** items, batches, purchase, consumption, alerts.
9. **Communication:** templates, reminder rules, message log, broadcast (with consent filter).
10. **Website manager:** pages, sections editor with live preview, theme and brand, doctors and services toggles, blog, gallery, testimonials, leads inbox, SEO, domain connect, publish and rollback.
11. **Reports.**
12. **Settings:** clinic profile, branches, working hours and holidays, departments, services and prices, staff and roles, modules, form templates, prescription and invoice templates, integrations (WhatsApp, payment), data export, audit log.
13. **Patient portal** (mobile-first): login with OTP, book, reschedule, upcoming and past visits, prescriptions and reports download, invoices and pay online, exercise program (physio), family members.

Platform admin screens: clinics list, create clinic wizard (picks specialty pack and plan, seeds data), plan editor, domain verification, usage and billing, impersonate (logged, time-limited), feature flags.

---

## 8. Public Website: "Big Hospital" Look

### 8.1 Design direction
The site must feel like a **multi-specialty hospital website**, not a SaaS UI.

- **Feel:** trustworthy, calm, premium, human. Large real photography (doctors, building, patients). No dashboard-style cards-with-borders everywhere.
- **Layout:** full-width hero, big headings, generous whitespace, alternating image/text bands, large department grid, mega-menu navigation, rich footer.
- **Colour:** one calm primary (medical blue / teal / green, set per clinic) + a warm accent for CTAs + neutral whites. Avoid neon, avoid purple gradients.
- **Type:** a refined serif or humanist display font for headlines + clean sans for body (set per theme). Minimum 16px body, large readable headings.
- **Components:** large rounded images, subtle shadows, thin dividers, icon sets for departments, counters (years, doctors, patients), logo strips (accreditations, insurers).
- **Motion:** gentle only (fade/slide on scroll, counter animation). No heavy effects. Respect `prefers-reduced-motion`.
- **Mobile:** sticky bottom bar with Call / WhatsApp / Book. Fast, thumb-friendly.
- **Accessibility:** WCAG AA contrast, keyboard navigation, alt text, focus states, language switcher, RTL support.
- **Performance:** LCP under 2.5s, image optimisation (next/image, AVIF/WebP), ISR/edge caching with on-publish revalidation.
- **SEO:** schema.org `MedicalClinic` / `Hospital`, `Physician`, `MedicalProcedure`, `FAQPage`, `LocalBusiness`; sitemap.xml, robots.txt, OpenGraph, canonical URLs, per-page meta.

### 8.2 Page map

| Page | Content (all pulled from OS data unless marked manual) |
|---|---|
| **Home** | Utility bar, mega-menu header, hero, quick-action cards, departments grid, featured doctors, stats counters, health packages, why choose us, testimonials, news/blog, accreditation strip, appointment CTA band, footer |
| **About** | Story, vision and mission, leadership, facilities, timeline, accreditations (manual) |
| **Departments / Specialties** | Grid + one page per department: overview, conditions treated, procedures, doctors in this department, FAQs, book CTA |
| **Doctors** | Directory with filters (department, name, availability, language) + doctor profile: photo, qualifications, registration no., experience, specialties, timings, languages, publications (manual), "Book with Dr X" |
| **Services / Treatments** | Service pages: what it is, who needs it, procedure steps, recovery, duration, price range (optional), FAQs, related doctors |
| **Health Packages** | Checkup packages (from `packages` flagged public) |
| **Book Appointment** | Multi-step: department > service > doctor > date/time > details > OTP verify > confirm. Writes directly to the OS |
| **Patient Portal link** | Login, reports, bills |
| **Facilities / Technology** | Equipment, rooms, labs (manual + gallery) |
| **Gallery** | Photo and video, before/after (consent flagged) |
| **Testimonials / Reviews** | Approved reviews, Google rating (manual or via API) |
| **Blog / Health Library** | Doctor-authored articles, categories |
| **International / Insurance** | Insurance partners, cashless info (optional) |
| **Careers** | Openings + application form (optional) |
| **Contact** | Branches with maps, timings, phone, WhatsApp, emergency, enquiry form |
| **Legal** | Privacy, terms, medical disclaimer, grievance officer |

### 8.3 Section library (the site is a list of sections)

`utility_bar`, `mega_header`, `hero_slider`, `hero_split`, `quick_actions`, `department_grid`, `doctor_carousel`, `doctor_directory`, `service_list`, `stats_counter`, `package_cards`, `testimonial_slider`, `video_testimonial`, `blog_grid`, `gallery_grid`, `before_after`, `accreditation_strip`, `insurance_strip`, `faq_accordion`, `cta_band`, `timings_card`, `map_contact`, `rich_text`, `image_text_split`, `timeline`, `team_grid`, `footer_multi_column`, `sticky_mobile_bar`, `floating_actions` (WhatsApp, emergency).

Each section has: `type`, `variant`, `content` (editable text/images), `bindings` (data source, e.g. `{"source":"staff","filter":{"show_on_website":true,"department":"cardiology"}}`), `is_visible`, `sort_order`.
Sections with `bindings` always show **live OS data**; the clinic does not retype anything.

### 8.4 Themes (different looks per clinic)

| Theme | Look | Best for |
|---|---|---|
| **Hospital Classic** | White + deep blue, mega-menu, dense information, serif headings | Multi-specialty, big hospitals |
| **Modern Care** | Teal/green, large imagery, soft rounded blocks | General clinics, polyclinics |
| **Dental Bright** | Fresh white + aqua, smile imagery, before/after first | Dental |
| **Physio Active** | Energetic blue/orange, movement photography, programme cards | Physio and rehab |
| **Boutique Clinic** | Neutral luxe, editorial type | Skin, aesthetics, premium |

Themes are defined by tokens (colors, fonts, radius, spacing, section variants). The same sections render differently per theme. Specialty packs recommend a default theme and section order.

### 8.5 Website editor requirements
- Live preview (desktop/tablet/mobile), reorder sections by drag, toggle visibility, edit text and images in place.
- Draft vs Published, version history with rollback.
- Media library with image cropping, alt text required.
- Domain wizard: default subdomain instantly; custom domain with DNS instructions, verification and automatic SSL.
- AI helper (optional later): draft department/service copy from a few fields (clinician must review).

---

## 9. How Everything Is Connected (Source of Truth Map)

**Rule: one source of truth for every fact. Nothing is typed twice. No mock data.**

| Data entered once in | Used automatically by |
|---|---|
| Staff profile (doctor) | Website doctor directory + profile, booking doctor picker, calendar, prescription header (name, reg. no., signature), invoices (doctor revenue), reports |
| Departments | Website menu and department pages, booking filters, doctor grouping, reports |
| Services + prices + duration | Booking slot length, website service pages, invoices, treatment plans, packages, reports |
| Working hours, holidays, branch timings | Slot generator, website timings/footer/contact, "open now" badge, reminder timing |
| Patient record | Appointments, encounters, billing, portal, messages, reports |
| Appointment | Calendar, queue, reminders, encounter creation, invoice draft, portal, analytics |
| Encounter (visit) | Prescription PDF, invoice, follow-up reminder, treatment plan progress, portal documents |
| Treatment plan | Billing (stage invoices), appointments (next sitting), lab orders, recall, portal |
| Payments | Invoice balance, cash close, accountant reports, receipts via WhatsApp/email |
| Testimonials / gallery / blog | Website sections |
| Branding (logo, colors, theme) | Website, invoice and prescription templates, emails, WhatsApp templates, portal |

### 9.1 Key flows (must work end to end)

**Website booking:**
1. Visitor picks department/service/doctor/slot on the website.
2. API validates slot availability (real-time, race-safe) and verifies phone by OTP.
3. Find or create `patient` by phone (dedupe rules), create `appointment` (status `requested` or `booked` by clinic setting), source = website.
4. Emit `appointment.created` event.
5. Workers send confirmation (WhatsApp/SMS/email) to patient, notify staff in-app, show on reception calendar instantly.
6. Reminders scheduled by `reminder_rules`.

**Visit to payment:**
Appointment `arrived` > encounter opened > vitals > pack form > prescription > "Complete" > invoice draft auto-built from service + extra items > payment > receipt + prescription PDF sent > follow-up/recall scheduled.

**Treatment plan (dental/physio):**
Plan proposed > patient accepts (signature) > items scheduled as sittings/sessions > each completed sitting updates chart/progress and adds invoice line > package balance decrements > recall created at completion.

**Lead capture:** contact form / abandoned booking > `leads` > reception inbox > convert to patient + appointment.

### 9.2 Event system
- Domain events written to `outbox_events` in the same DB transaction, processed by workers (reliable, retryable).
- Events: `appointment.created/updated/cancelled/no_show`, `encounter.completed`, `invoice.issued`, `payment.received`, `plan.accepted`, `stock.low`, `lead.created`, `site.published`.
- Subscribers: notifications, reminders, cache revalidation (site), webhooks (future integrations), analytics.

### 9.3 Cache and publish
- On `site.published` or any bound-data change (doctor, service, timings), revalidate the affected public pages (tag-based ISR).

---

## 10. Specialty Packs: Content

### 10.1 General pack (ships first)
- **Forms:** General consultation (complaints, history, examination, systemic review), Follow-up, Paediatric growth (optional), Vitals.
- **Services seed:** Consultation, Follow-up, Teleconsultation, Dressing, Injection, ECG, Blood tests (as order types), Health checkup packages.
- **Prescription templates:** Fever, Cold and cough, Gastritis, Hypertension, Diabetes follow-up.
- **Website preset:** Modern Care or Hospital Classic; sections for departments (General Medicine, Paediatrics, Gynaecology, ENT...).

### 10.2 Dental pack
- **Widgets:** Odontogram (adult and child), perio chart.
- **Forms:** Dental examination, Medical history for dental, Consent (extraction, RCT, implant), Ortho progress.
- **Features:** treatment plan by tooth, sittings, lab tracking, ortho adjustments, installments, recall (6-month scaling), X-ray/photo tagging by tooth.
- **Services seed:** Consultation, Scaling, Filling, RCT, Extraction, Crown, Implant, Braces, Aligners, Whitening, Kids dentistry.
- **Website preset:** Dental Bright; before/after gallery, smile makeover, treatment explainers, emergency dental CTA.

### 10.3 Physiotherapy pack
- **Widgets:** Body map (front/back, region + side), ROM/strength table, exercise program builder (with video library), pain and outcome charts.
- **Forms:** Initial assessment, Daily SOAP session note, Discharge summary.
- **Features:** session packages (e.g. 10 sessions) with balance, home exercise program via portal with adherence logs, progress comparison.
- **Services seed:** Assessment, Physio session, Manual therapy, Electrotherapy, Dry needling, Sports rehab, Post-op rehab, Home visit.
- **Website preset:** Physio Active; conditions treated (back pain, neck pain, sports injury), recovery stories.

### 10.4 Future packs (same architecture)
Skin/Aesthetics (photo timeline, laser sessions), Eye (visual acuity, refraction, glasses Rx), Gynae/Obstetrics (ANC chart, growth), Paediatrics (growth charts, vaccination schedule), Ortho, ENT, Ayurveda/Homeopathy (case-taking forms), Psychology (session notes with stricter privacy), Diagnostic lab.

---

## 11. Plans and Pricing Model (suggested)

| Plan | Includes |
|---|---|
| Starter | 1 branch, up to 2 doctors, OS core, subdomain website |
| Pro | Up to 10 staff, WhatsApp reminders, custom domain, one specialty pack, inventory |
| Hospital / Multi-branch | Unlimited branches and staff, all packs, advanced reports, API, priority support |
| Add-ons | Extra specialty pack, extra branch, WhatsApp credits, online payments, setup/migration service |

---

## 12. Non-Functional Requirements

- Page load: public site LCP under 2.5s; dashboard interactions under 300ms for common actions.
- Availability target 99.9%. Zero double-booking guarantee.
- Fully responsive; dashboard usable on tablet at the front desk; portal mobile-first.
- i18n: English + Hindi to start; RTL-ready; date/number formats by locale; currency per clinic.
- Offline-tolerant reception screen (optional later).
- Observability: structured logs, error tracking (Sentry), job dashboards, uptime checks.
- Accessibility: WCAG 2.1 AA on the public site.
- Every list: pagination, search, filters, export. Every form: validation and clear errors. Empty and loading states everywhere.

---

## 13. Build Phases

**Phase 0: Foundation.** Monorepo, DB + RLS, auth, tenant resolution by host, roles/permissions, audit log, platform admin (create clinic wizard with seeding), design system.

**Phase 1: Sellable MVP.** Clinic settings, branches, departments, staff and doctor profiles, services, working hours, patients, appointments and calendar, slot engine, **public website v1 (Hospital Classic + Modern Care) with live booking**, notifications (confirmation + reminders), basic billing.

**Phase 2: Clinical.** Encounters, vitals, General pack forms, prescriptions (PDF), investigation orders, attachments, patient banner flags, follow-ups, invoices from encounters, payments, reports v1.

**Phase 3: Packs.** Treatment plans/sessions/packages engine, **Dental pack**, **Physio pack**, form template editor, package balances, recall.

**Phase 4: Growth.** Patient portal, online payments, website editor v2 (all sections, versions, blog, SEO tools), custom domains with auto SSL, leads inbox, inventory, advanced reports, WhatsApp templates manager.

**Phase 5: Scale.** More packs, ABDM, insurance/TPA, telemedicine, API + webhooks, mobile apps, AI helpers.

---

## 14. Seed Data and Demo

Create three seeded demo tenants so everything can be tested immediately:

1. **City Care Multi-Speciality** (General pack, Hospital Classic theme, 6 departments, 12 doctors)
2. **BrightSmile Dental** (Dental pack, Dental Bright theme, 3 dentists, 4 chairs)
3. **ActiveLife Physio** (Physio pack, Physio Active theme, 4 therapists, packages)

Each with realistic patients, appointments (past and future), invoices, a published website with images, and staff accounts for every role (documented in README).

---

## 15. Acceptance Criteria (definition of done)

1. A new clinic can be created in platform admin in under 2 minutes with a specialty pack; the website and OS are live on a subdomain immediately.
2. Changing a doctor's photo/bio/timing in the OS updates the public website without any other edit.
3. A visitor can book from the website; it appears in the reception calendar instantly; patient gets a confirmation; double-booking is impossible even under concurrent requests (tested).
4. Receptionist cannot open clinical notes (API and UI both enforce it).
5. Cross-tenant access is impossible: automated tests attempt cross-clinic reads/writes through every API and RLS blocks them.
6. A full visit works end to end: appointment > encounter > prescription PDF > invoice > payment > receipt message > follow-up reminder.
7. Dental: draw chart, create treatment plan by tooth, complete a sitting, invoice it, track a lab order.
8. Physio: assessment, 10-session package, session notes, exercise program visible in patient portal.
9. Website scores 90+ on Lighthouse (performance, accessibility, SEO) on mobile for the demo tenants, and visually reads as a hospital site (reviewed against section 8.1).
10. Every feature has seeded data, no placeholder or mock screens, and Playwright tests cover the flows in section 9.1.
