# ClinicOS decisions

- ClinicOS lives in `apps/web` and `packages`. The original Express/SQLite app and its Badshah Clinic database remain a separate installation. No implicit data migration runs.
- Next.js 16 uses `proxy.ts` for hostname-based routing. Server-side permissions and PostgreSQL policies enforce access separately.
- Auth.js Credentials uses its supported JWT cookie flow. The cookie carries a revocable session ID and every protected request validates the persisted session before resolving permissions.
- The development hosts are `admin.localhost`, `app.localhost` and `<clinic>.localhost`. Deployment hosts and URLs are configured through the environment.
- Synthetic demo data is written through database services. Provider integrations require explicit configuration before delivering patient messages.

## Phase 0 and Phase 1 decisions

- The first billing flow issued the service invoice when reception completed the visit. Phase 2 moved this step into the assigned doctor’s consultation.
- Clinic workspaces support day and week scheduling, patient lookup, checkout, and partial manual payments. Card and UPI entries record money collected by the clinic.
- SMS is the first notification channel. The browser suite delivers real queue jobs to a loopback fixture. Live delivery requires an SMS relay account and configuration.
- The public templates are server-rendered. Directory and schedule records flagged for the website remain current on the next request.
- The current seed has two General-clinic tenants. City Care uses Hospital Classic and Lakeview uses Modern Care. The bundled reception image illustrates the preview site. The complete specialty seed and full role matrix still need coverage.
- The initial UI uses Tailwind tokens, semantic HTML, and native dialogs. The full shadcn component library and Lighthouse audit are still outstanding.
- The Compose files are included for deployment. The Windows preview and browser suite run directly against PostgreSQL and Redis.

## Doctor consultation decisions

- The assigned doctor signs the consultation and creates the booked-service invoice in a single transaction. Reception and billing staff record payments. Existing invoices can predate the consultation workflow.
- Signed prescriptions retain a snapshot of prescriber, patient and medication details. Staff print or save the document to PDF through the browser. The sign-off records the doctor account and time.
- Vitals and notes have independent version checks. Signed consultation notes are read-only. Investigation results and attached reports have their own audit history and can be added after sign-off.
- Investigation orders are managed by the assigned doctor. They support laboratory and imaging requests with an in-progress, completed or cancelled status.
- Attachments are private and limited to 5 MB per file. Local mode stores the bytes in PostgreSQL. Configured S3 mode stores file bytes in a private bucket and keeps ownership, integrity data and an upload reservation in PostgreSQL. Older PostgreSQL attachments can still be downloaded after adding a bucket.
- Consent is recorded with the appointment’s patient number at signing. The worker checks the number and expiry before sending. A recorded date alone does not authorize an SMS, and existing signed visits are not enrolled retroactively.

## Specialty treatment decisions

- Dental charts record findings against adult or primary FDI tooth numbers. A dental plan item can also record tooth surfaces. Physiotherapy uses region, side and clinician-entered measurements and notes. Completed rehabilitation sessions display the recorded values on the plan.
- The assigned clinician records the name of the patient or guardian and attests to their agreement. The app records the clinician account and time with the accepted plan and its charges.
- Treatments share appointment availability, check-in, consultation signing and receipts. Pay-per-sitting amounts are fixed when proposed. The first completed package session creates the purchase invoice and accounts for its first unit. Later sessions decrement the balance after payment and use a zero-due receipt. The validity period begins on the first completed session.
- The owner or clinic administrator can publish a consultation template for the clinic’s primary pack. A published version is immutable. An encounter pins the applicable version when its first clinical action creates the record. Answers live in its existing `document.observations` JSON alongside `template_version` so the consultation has one source of truth. The editor supports the included specialty widgets and editable consultation questions. External dental-lab tracking and patient-portal exercise adherence remain pending.
- Automatic recall is an invitation to arrange another visit. It runs once after all accepted plan items are completed and the clinician has recorded SMS consent. The defaults are six calendar months for Dental and 30 days for Physiotherapy. The clinic can edit its interval, disable the rule, or withdraw a plan’s consent through the clinician. Scheduling snapshots the due date. The worker checks consent, phone and clinic policy again before handing off a generic SMS.

## Patient portal and payment decisions

- The published clinic website links to `/portal/<clinic-slug>` on the app host. Patient sessions and one-time codes are separate from staff authentication and booking codes. A session is scoped to one clinic and one verified mobile number. The current registry supports a single patient record per mobile number per clinic. Family accounts, released reports and rescheduling are separate portal work.
- The server returns signed prescriptions and issued invoices after checking both the clinic and the patient on the source record. The portal uses the same print views and billing ledger as staff.
- ClinicOS creates a hosted Razorpay Payment Link for the full outstanding INR amount. A pending link reserves the invoice against manual payment. Billing staff can close the link after checking it with Razorpay. Repeated requests reuse the same provider reference until that checkout is settled or closed.
- Clinic account credentials are deployment secrets keyed by the clinic slug. A browser redirect can prompt a status check. Only a captured payment with matching provider reference, amount and currency is posted to the ledger. The invoice and settlement record update in one transaction.

## Website publishing and domain decisions

- The editor manages the homepage, its theme, section order and visibility, media URLs with descriptions, and search metadata. Preview renders the saved draft in the owner workspace with the same components as the public site. Appointments, doctors, services, and hours still read the clinic catalogue. Separate authored pages, blog, and a media uploader are outside this editor pass.
- A publication snapshots the editable content in PostgreSQL. A previous version can be loaded into the draft and published as a new version. Existing public sites continue through their original records until their first new publication. Saved draft revisions detect competing edits.
- The assigned subdomain stays available. Pro clinics can claim a custom address by proving ownership with a TXT token and routing through a configured CNAME or approved address records. Only verified addresses can serve the website and qualify for certificates. Setting a primary address changes the public link and search canonical URL. The subdomain and verified addresses all serve the site.
- The optional ClinicOS Caddy edge asks a private app endpoint before obtaining a certificate for a clinic host. Certificate issuance depends on public DNS and the deployed edge. The browser suite uses loopback DNS and HTTP, and exercises the certificate authorization decision without requesting any public certificate.

## Clinic operations decisions

- The published website captures explicit callback requests by location. Reception can mark an inquiry contacted, close or reopen it, and convert it to one appointment. The conversion uses the same patient lookup and slot engine as staff bookings. The inquiry message stays in the inbox. Abandoned-booking capture is separate.
- Pro inventory uses whole units and costs in minor currency units. Receipts, usage, waste, and corrections are journaled by batch and location. Usable quantities and cost-based values exclude expired batches. Consumption is recorded by staff and may link to a completed appointment. Supplier catalogues, purchase orders, and automatic consumption recipes remain separate.
- Reports use the clinic's time zone and permission scope. Billed uses invoice date. Collected uses payment date. Outstanding is the current balance on invoices issued in the selected period. New and returning counts use completed visits within the selected report scope. Reception sees operational metrics. Finance roles see financial breakdowns and doctors see their own figures.
- WhatsApp supports text-only appointment utility templates with ordered clinic name, visit date, and booking reference variables. Meta approves the template definition. ClinicOS enables the approved template for an appointment event and checks patient opt-in before queueing and again before delivery. The current locale picks an enabled English template first, then another configured language in a consistent order. Live sending uses the clinic-aware relay with an idempotency key.

## December 2026 Stitch design

- The 12 exported screens supplied visual references. The two design systems also guide Contact, Physio Assessment, Website Manager and Platform Admin. Hospital Classic changes visual tokens without rewriting saved content or other website theme keys. Inter and Source Serif 4 are served locally with their font licenses.
- The public doctor directory, doctor profiles and department pages use the same published catalogue as public booking. Hiding a directory or department section also hides its route. Missing photos use the existing icon system. Reviews, trust metrics, emergency and WhatsApp contacts require corresponding published clinic data. The Contact form continues to create callback inquiries.
- Staff calendar cards show actual appointments by doctor in chronological order. Schedule changes stay in the booking and appointment actions. Patient profiles show the existing patient, appointment and invoice records within actor scope. Consultation history returns signed visits within the clinic, assigned provider and branch scope. Body maps, new demographic fields, prescription templates and installments remain separate work.

## Published homepage performance

- The public homepage uses a server-rendered Pages Router entry with the browser runtime disabled in production. The shared Stitch components, tenant hostname resolution and published content loader are also used by the interactive App Router routes. Booking and inquiry forms still run on their existing routes. The owner preview still uses the shared Stitch components inside its authenticated route.
- Only the existing bundled hero has a smaller responsive asset. Clinic-configured image URLs are kept intact. The Lighthouse runner uses the built app, standard presets and a disposable database, without running other browser scenarios during the audit.

## Local Wi-Fi callback preview

- The Wi-Fi listener binds an explicit private IPv4 address and uses the configured clinic slug to reach the original public hostname on the loopback server. It forwards public pages and assets, accepts only callback submissions, and leaves the staff workspace on loopback. Reception books in the same tenant as the callback.
- The public inquiry gets its retry identifier from the server to support HTTP on the trusted LAN. Use fictional details in the preview.

## Commercial onboarding

- A new clinic has its own workspace, main location, private specialty department, and unpublished website draft. A clinic owner records the actual catalogue, prices, and staff details before publishing. Specialty treatment packages retain their booking and session rules and get their agreed price from the clinician.
- Sample accounts and catalogues exist only in isolated browser tests. Reference imagery lives outside the served assets. The local commercial database is separate from the retained preview and legacy databases.

## Workspace cleanup

- The legacy app remains a supported path for existing SQLite installations. Cleanup covers regenerable tool output and legacy code with no remaining callers. Keep clinic databases, database client generation inputs, walkthrough captures, and design handoffs with the project.

## Clinic workflow cases

- A return appointment is a confirmed booking under the same patient ID. The follow-up reminder remains its own state. The booking operation checks the same patient visibility and branch permissions as the workspace.
- Packs choose which signed findings appear in previous-visit previews. The preview uses the existing tenant, branch and clinician visibility rules and never copies prior values into the current visit.

## Hosted source repository

- The GitHub repository carries application source, migrations, deployment templates, and automated tests. Runtime configuration, clinic records, local walkthrough output, and the legacy clinic’s supplied portrait and hero image stay outside Git. Legacy installations can supply those files locally.

- The Workers URL setup preserves the existing host-based tenant model. Each Worker forwards to a single Render origin using a shared secret. This keeps staff sign-in, platform administration and patient websites on separate hostnames without a custom DNS zone.

- Cloudflare serves the startup screen inline so it can load without any origin assets. Readiness checks begin when a visitor sees that screen and end after two minutes. Only the original page navigation resumes automatically. API callers decide whether to retry their requests.

- Cloudflare Worker releases run from trusted pushes to `main` that affect the edge. They upload versions to the three existing Workers and keep dashboard-managed bindings. Render continues to deploy the app independently.

- An operator issues the first platform owner's invitation from a trusted terminal and configures the code digest, recipient, and expiry on the web service. Redemption requires the platform host and serializes with the existing bootstrap operation. Creating the owner and recording the activation in the platform audit log happen in one transaction. The owner chooses their password during redemption.
- Platform owner activation, bootstrapping, and sign-in require a password of at least 7 characters. Clinic accounts require at least 12 characters. Either password can consist of letters alone.
- The hands-on demo reuses browser fixtures and binds to loopback. Its database and Redis queue namespace are disposable. Texts go to a local test inbox and external payments are disabled.
- Platform charts use clinic registration and status data available to platform owners. The platform directory labels clinic hostnames as reserved because publication and Cloudflare routing require their own setup. Clinic owner password fields clear when the onboarding drawer closes.

