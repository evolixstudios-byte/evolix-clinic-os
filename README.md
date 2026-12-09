# Evolix ClinicOS

Evolix ClinicOS provides clinic administration, staff workspaces, and a patient website with booking and billing. The current application uses Next.js, PostgreSQL, and Redis. Start it with **Start Clinic.cmd** after the [ClinicOS setup](#clinicos-nextjs-and-postgresql).

## Legacy Evolix installation

The retained Express and SQLite application has its own database and start command. To open it locally on port 3000, start from PowerShell.

```powershell
cd 'D:\clinic software'
npm ci
npm start
```

Open **http://127.0.0.1:3000/admin/** to create the first platform super-admin. Create a clinic, then share its owner setup link and code with its owner. The owner opens **Staff & access** to create individual reception, clinical and finance logins.

The public homepage redirects to the first clinic at `/c/city-care/`. New clinic sites use `/c/<clinic-slug>/`. Each clinic stores its own users, patients, appointments and financial records. Platform management records are stored separately. The local data from the previous version remains in the first clinic database.

Publish clinic websites on a configured Evolix subdomain or connect a DNS-verified custom domain in **Clinic website settings**. In production, `/subscribe/` can onboard paying clinics through a hosted Razorpay subscription checkout. See [deployment instructions](DEPLOYMENT.md#paid-clinic-signup-and-website-domains).

## Working workflows

- Reception: patient registration and editing, appointment booking and rescheduling, check-in, daily queue tokens, call/hold/resume, checkout, printable tickets and receipts.
- Doctor: patient history, vitals and clinical notes, prescriptions, prescription attachments, investigations, a result-review inbox, consultation completion and next-patient calling.
- Nurse: active assessment queue and patient observations.
- Pharmacy: medicine inventory, batch and expiry details, stock adjustment, prescription dispensing with stock and charge updates.
- Lab: ordered investigations, result entry, PDF/image attachments, verification and history updates.
- Accounts: invoices, partial or full payments, balances and finance CSV export. These are manual payment records, not payment-gateway transactions.
- Owner: aggregate business reports, clinic settings, staff accounts and channel activity. Medical records are excluded from owner responses.
- Technical support: application status and activity log without patient records.
- Patients: public clinic website, available-time booking with a privacy notice, guided booking assistant, and a waiting-room token display with optional browser speech.
- Visit journey: a selected patient’s progress is visible across the relevant staff workspaces.

Changes are saved on the server. Other browsers refresh data about every five seconds when idle; staff can also use **Refresh**. An open consultation or assessment keeps its form intact while background data updates. The application uses Asia/Kolkata dates for daily queues. The clinic can configure multiple doctor schedules and rooms from **Doctors & modules**. Doctor accounts with assigned schedules can access only their assigned visits. Queue rules permit one active consultation per doctor and room.

## Data and configuration

The first clinic database is `data/clinic.sqlite`. New clinics get separate files in `data/clinics/`. Platform onboarding and audit records live in `data/platform.sqlite`. Browser storage is not used for patient records or login tokens. Session cookies are HttpOnly and SameSite Strict; passwords are salted and hashed with scrypt. Role permissions and all record changes are checked by the backend. Booking, dispensing and payment updates run in database transactions. Audit events identify the staff account and time.

Copy `.env.example` to `.env` to set local `PORT`, `HOST`, or `DATABASE_PATH`. The default host is loopback. For deployment, follow [DEPLOYMENT.md](DEPLOYMENT.md); it includes Docker Compose, a Caddy HTTPS proxy, protected owner bootstrap, encrypted automatic backups and restoration instructions. Production startup requires a valid HTTPS origin, setup token and backup key.

With `BACKUP_KEY` configured, the server takes authenticated encrypted backups on startup and every six hours. `npm run backup` creates another backup; `npm run restore -- backup.sqlite.enc new-database.sqlite` verifies and restores to a new file. Existing databases are never overwritten. Keep encrypted copies off-server and the backup key separately. The active SQLite database requires encrypted host storage; the application does not encrypt the live database itself.

PDF, PNG and JPEG attachments are limited to 500 KB each. Reception can issue a single-use patient portal code for an arrived visit after verifying the recipient. The optional kiosk checks today's booking reference and mobile number and reprints the existing token on repeat check-in.

Prescriptions support structured dose, route, frequency and duration. Finalization records the approving doctor and keeps amendments as separate entries. Pharmacy can dispense part of an order from selected batches and quarantine returned units. Lab collection, recollection, release and clinician review are tracked separately from checkout. Billing supports advance and partial payments, discounts, dues and recorded refunds.

Meta and Twilio adapters are configured separately. The WhatsApp flow hands appointment requests to the booking website and routes questions to reception. The phone menu transfers callers or creates a callback. The system tracks WhatsApp delivery events and opt-outs. See the [deployment guide](DEPLOYMENT.md) for provider details and pilot checks.

## Development and verification

```powershell
npm run dev
npm test
npm run test:coverage
```

Tests use temporary databases and do not alter your clinic database. The API includes `/api/status`, `/api/setup`, `/api/login`, `/api/logout`, `/api/password`, `/api/state`, `/api/staff`, `/api/forms/:name`, `/api/actions/:name`, `/api/public`, `/api/book`, and `/api/availability?date=YYYY-MM-DD`. JSON requests must use `Content-Type: application/json` and originate from the same site. The UI and API are served together.

Run the suite after changes to validate appointment and queue concurrency, clinical and financial transitions, public portal access, provider webhook retries and backup restoration. They cover the patient workflow, invalid appointments, role isolation, account revocation, password changes, and database/session persistence after reopening. Tests were written before the backend existed; the initial run failed for the missing implementation. The allergy regression test failed before the fix and passed afterward. Browser checks cover owner setup, staff creation, reception login, booking, check-in and doctor notes, with desktop and phone layouts inspected.

Project layout: `public/` contains the frontend, `server/` contains clinic workflows, authentication, SQLite and backup services, `scripts/` contains deployment and backup commands, `deploy/` contains the HTTPS proxy configuration, and `test/` contains integration and operations tests. Docker was unavailable in the development environment; exercise the container deployment on the target server before launch.

## ClinicOS (Next.js and PostgreSQL)

ClinicOS runs alongside the existing Evolix installation. The new platform has its own application, accounts and database. Start it locally with Node 24+, pnpm 10, PostgreSQL and Redis.

1. Copy `.env.clinicos.example` to `.env.clinicos` and set independent secrets and database credentials.
2. Run `pnpm install --frozen-lockfile` and `pnpm --filter @clinicos/db exec prisma generate --schema prisma/schema.prisma`.
3. Run `pnpm clinicos:db` to apply migrations and provision the restricted runtime role.
4. On Windows, run `& .\scripts\Initialize-ClinicOS-Owner.ps1` to enter the platform owner's email, name, and new password. For a managed installation, provide the three `CLINICOS_BOOTSTRAP_*` values through the deployment environment and run `pnpm clinicos:admin` once.
5. Run `pnpm clinicos:dev` or open **Start Clinic.cmd**. Open [Platform Admin](http://admin.localhost:3040/sign-in) and create the first clinic. Its owner uses [Clinic workspace](http://app.localhost:3040/sign-in) to add real services and fees, set clinician hours, and publish the website when ready.
6. For real booking texts, configure `CLINICOS_SMS_RELAY_URL` and `CLINICOS_SMS_RELAY_TOKEN`, then run `pnpm clinicos:worker`. The relay receives an HTTPS JSON `POST` with `phone` and `body`, bearer authentication and an `Idempotency-Key`. Return a successful JSON response with an optional provider message `id`. Honor the idempotency key when retrying delivery.

The assigned doctor records vitals and diagnosis, then signs the consultation to issue the invoice and unlock the printable prescription. The browser suite loads its fixtures into a disposable PostgreSQL database. Run `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm e2e` and `pnpm clinicos:build`. The browser suite requires local PostgreSQL, local Redis and Chrome or Playwright Chromium.

On Windows, run `.\scripts\Start-ClinicOS-Demo.ps1` for a [hands-on local demo](docs/DEMO.md) with fictional clinics and a test SMS inbox. The launcher asks for the demo password privately.

### First platform owner on a hosted installation

On a trusted terminal, run `pnpm clinicos:owner-code owner@example.com "Owner name"`. Save the generated JSON value as `CLINICOS_OWNER_ACTIVATION` on the web service and restart or redeploy it. Give the 12-character code privately to the owner and direct them to `/activate` on the platform admin hostname. The invitation expires after one hour. The owner enters the original email address, the code, and a password of at least 7 characters. Letters alone are accepted. After activation, the owner signs in with that password.

The server setting contains the code’s digest. Remove the setting after activation or replace it if the code expires before the owner has set up the account. Activation is available only before a platform owner exists.

Next.js recreates `apps/web/.next` on startup or build. The browser suite recreates `apps/web/.next-e2e` and `output/clinicos-playwright` when it runs. These directories can be cleared when the server and browser suite are stopped.

Use the [general OPD, dental and physiotherapy cases](docs/CLINIC_CASES.md) to check the staff workflow with fictional records.

Select Dental or Physiotherapy when creating a ClinicOS tenant. The Dental consultation has a tooth chart and treatment plans by tooth and surface. Physiotherapy captures assessment and progress fields and plans by body region. Both packs let clinicians record acceptance, schedule sessions and bill per session or draw down a prepaid package at the agreed price. For treatment plan scheduling, use the `restoration` or `scaling` service URL names in Dental and `rehab` or `manual-therapy` in Physiotherapy.

Clinic settings includes the versioned consultation form editor and automatic recall timing. A specialty recall is scheduled when the clinician signs a plan’s final session and the patient has agreed to a recall SMS. See the [forms and recalls walkthrough](docs/DEMO.md#publish-a-consultation-template-and-set-up-recalls).

Patients open **Patient portal** from the published clinic website, sign in with a mobile verification code, book appointments, and view their signed prescriptions and bills. See the [patient workflow](docs/DEMO.md#patient-portal-and-online-billing).

To enable online payment, set `CLINICOS_RAZORPAY_ACCOUNTS` on the web service to a JSON object keyed by clinic slug, with `keyId`, `keySecret`, and `webhookSecret` fields for each clinic’s Razorpay account. Set `CLINICOS_APP_ORIGIN` to the HTTPS app URL for public use and restart the web service. Register `https://app.<your-domain>/api/payments/razorpay/<clinic-slug>` on the matching Razorpay account for `payment_link.paid`, `payment_link.cancelled`, and `payment_link.expired`. Start with Test Mode. A real test webhook requires a publicly reachable HTTPS URL. [Razorpay Payment Link webhooks](https://razorpay.com/docs/webhooks/payment-links) · [Razorpay Test Mode](https://razorpay.com/docs/payments/dashboard/test-live-modes/)

### Public websites and custom domains

Clinic owners edit and preview the homepage in **Website** and publish to their assigned subdomain. Pro clinics can connect a hostname they control by adding the TXT ownership record and a routing record. The editor displays the exact values. [Website owner walkthrough](docs/DEMO.md#edit-preview-and-publish-a-clinic-website)

For a hosted evaluation without a purchased domain, see [Render and Neon behind a Cloudflare Workers URL](DEPLOYMENT.md#render-and-neon-behind-a-cloudflare-workers-url). This setup includes the ClinicOS startup screen and deployment from GitHub.

For a public installation, set `CLINICOS_DOMAIN` to the platform base domain, `CLINICOS_APP_ORIGIN` and `CLINICOS_ADMIN_ORIGIN` to the corresponding HTTPS origins, and `CLINICOS_ACME_EMAIL` to the certificate contact email. Point the base domain and `*.<base domain>` at the edge server via DNS, or create explicit host records including `app`, `admin`, `sites`, and each clinic subdomain. Set `CLINICOS_CUSTOM_DOMAIN_TARGET` if you use an ingress hostname other than `sites.<base domain>`. Set `CLINICOS_CUSTOM_DOMAIN_IPS` to the comma-separated public edge IPs if owners should be able to connect root domains with A or AAAA records.

Start the edge with `docker compose --env-file .env.clinicos -f compose.clinicos.yaml -f compose.clinicos.edge.yaml up --build`. The edge needs public TCP ports 80 and 443. It requests and renews certificates for verified clinic hosts and keeps the certificate permission endpoint private. For a custom subdomain, use the displayed CNAME directly and leave DNS proxying off unless the external proxy is configured to support ownership, routing validation and certificate issuance. [Caddy automatic HTTPS](https://caddyserver.com/docs/automatic-https#on-demand-tls)

### Reception, inventory, reports and WhatsApp

Website callback requests go to **Leads inbox**. Reception can book from a lead using its saved contact details. **Inventory** is available on Pro and tracks batch receipts, expiry, reorder levels and usage. **Reports** shows billed, collected and outstanding amounts with a date and location filter and CSV export. [Operations walkthrough](docs/DEMO.md#convert-a-website-inquiry-and-review-clinic-operations)

**Hospital Classic** uses the navy, teal and orange patient design from the December 2026 Stitch handoff. Clinic and platform staff use the compact blue-and-slate ClinicOS workspace. The other published website themes remain selectable in Website Manager. Find the [screen mapping and previews](docs/DEMO.md#stitch-design-preview) in the walkthrough.

The published homepage renders the shared Stitch design on the server and displays images supplied by the clinic. Use the [production Lighthouse check](docs/DEMO.md#website-performance-measurement) to verify performance locally.

Use the [Wi-Fi callback walkthrough](docs/DEMO.md#test-a-callback-from-a-phone-on-wi-fi) to test on a second device while reception books from the PC.

For WhatsApp management, set `CLINICOS_WHATSAPP_ACCOUNTS` to JSON keyed by clinic slug with `accountId` (Meta WhatsApp Business Account ID) and `token` (with `whatsapp_business_management`). Set `CLINICOS_WHATSAPP_GRAPH_VERSION` to the supported version for your account. Owners can submit utility drafts, refresh approval status, and enable approved appointment templates. [Meta template API](https://developers.facebook.com/docs/graph-api/reference/whats-app-business-account/message_templates/)

For delivery, configure `CLINICOS_WHATSAPP_RELAY_URL` and `CLINICOS_WHATSAPP_RELAY_TOKEN` and run the notification worker. The relay accepts HTTPS JSON with `clinicId`, `phone`, and `template` containing `name`, `language`, and ordered `parameters`. It receives bearer authentication and `Idempotency-Key`. Route by clinic, send the approved template through the clinic's WhatsApp sender, use the key to deduplicate requests, and return a JSON object with the provider message `id`. The worker checks the appointment state and patient opt-in before handoff.

Follow-up SMS uses the same worker and relay as online booking. The assigned doctor records consent before signing. The preview queues reminders in PostgreSQL. Live delivery requires the running worker and a configured SMS relay.

Clinical attachments default to PostgreSQL storage. For S3-compatible storage, set `CLINICOS_S3_BUCKET` and `CLINICOS_S3_REGION` on the web service. For a compatible service with its own hostname, also set `CLINICOS_S3_ENDPOINT` to its HTTPS URL. The SDK can use the web service’s assigned IAM role or the `CLINICOS_S3_ACCESS_KEY_ID` and `CLINICOS_S3_SECRET_ACCESS_KEY` variables. Use a private bucket and allow the service to read and write its `clinical/` prefix. ClinicOS authenticates every download and verifies the stored file’s digest. [AWS guidance on blocking public access](https://docs.aws.amazon.com/AmazonS3/latest/userguide/access-control-block-public-access.html)

For the Compose setup, provide URL-safe values for `CLINICOS_DB_ADMIN_PASSWORD` and `CLINICOS_DB_APP_PASSWORD`. Run `docker compose --env-file .env.clinicos -f compose.clinicos.yaml up --build web`. For the initial account, use `docker compose --env-file .env.clinicos -f compose.clinicos.yaml run --rm -e CLINICOS_BOOTSTRAP_EMAIL -e CLINICOS_BOOTSTRAP_NAME -e CLINICOS_BOOTSTRAP_PASSWORD migrate pnpm clinicos:admin` with those values exported in the shell. Enable `--profile notifications` when switching on the SMS worker. This compose project publishes the web service on loopback and uses separate volumes from Evolix.

