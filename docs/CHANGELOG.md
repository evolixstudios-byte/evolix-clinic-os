# ClinicOS changelog

## Hosted deployment

- Added a loopback-only demo with fictional clinic fixtures and an SMS inbox for booking tests.
- Rebuilt the platform overview with live registration and status charts, a searchable clinic directory, and clearer clinic password and website setup.
- Load the website editor and domain settings in one scoped database transaction to reduce connection contention.
- Added an expiring one-time activation code so the first platform owner can set their password on the platform admin site.
- Set a 7-character minimum for platform owner setup and sign-in. Clinic accounts require 12 characters.
- Added a Cloudflare Workers gateway for Render-backed ClinicOS installs, secure cookies on public sign-in hosts, and a PostgreSQL readiness check for Render.
- Added a ClinicOS startup screen that replaces the hosting splash page and opens the requested page automatically when the server is ready.
- Added a GitHub Actions workflow to test and deploy changes to the three Cloudflare Workers from `main`.

## Clinic workflow cases

- Added fictional general OPD, dental and physiotherapy browser walkthroughs with a repeatable case guide.
- Reception can book a return visit from an existing patient profile. Signed dental findings and physiotherapy measurements are available next to the current visit.

## Workspace cleanup

- Removed the retired legacy palette preview, unused browser helpers, and CSS for screens that no longer emit that markup.

## Clean clinic onboarding

- Clinics start with an empty service catalogue and a private website draft. The owner enters actual services and fees before publishing and accepting bookings.
- Moved sample clinic records to the disposable browser-test runner and removed reference imagery from the served application. WhatsApp previews show variable labels. Package billing uses an explicitly entered price.
- Added a masked Windows prompt for initializing the first real platform owner and made the standard launcher open ClinicOS.

## Wi-Fi callback preview

- Added a callback-only Wi-Fi listener for testing the published form from a phone while reception books the inquiry on the PC.
- Callback retry identifiers now come from the server, allowing submission over local HTTP without a browser-only secure-context API.

## Patient website performance

- The built-in reception photo now has a lighter responsive source for phone screens. The Stitch layout keeps the original image and crop.
- The public shell and homepage use browser links so the initial visit does not prefetch unrelated booking, directory and contact routes. The public forms and staff workspace keep their existing interaction and permissions.
- The published homepage omits the Next browser runtime. It shares the same Stitch components and published data loader as the rest of the website.
- Added an optional Lighthouse run on the disposable production build and expanded the phone-to-reception inquiry walkthrough captures.

## December 2026 Stitch design

- Updated Hospital Classic with the editorial hero, responsive navigation, quick actions, published doctor and department pages, booking summary and Contact layout.
- Updated the staff workspace with a compact blue-and-slate shell, dashboard schedule and live queue, day columns, scoped patient profiles, consultation navigation and history, dental chart, Physio Assessment, invoice payment layout, Website Manager, and Platform Admin drawer.
- Extended the local browser checks to verify the pending callback, receptionist prefill, schedule and queue, and to capture mobile and desktop previews using fictional data.

## Foundation and first General-clinic workflow

- Added the Next.js workspace, Auth.js sessions, scoped PostgreSQL data access, tenant hostname routing, and clinic provisioning with audit records.
- Added owner settings, staff accounts, doctor profiles, branch hours and service catalogues.
- Connected Hospital Classic and Modern Care patient websites to clinic data and phone-verified online appointments.
- Added reception scheduling, attendance states, patient lookup, invoices, partial payments and print layouts.
- Added transactional notification outbox delivery with BullMQ and a relay contract for appointment texts.
- Added end-to-end verification in a disposable PostgreSQL database and a local SMS fixture.

## Doctor consultation to billing

- Added clinic-scoped consultations, vitals and assigned-doctor sign-off. Nurses can record vitals, and reception and billing can process payments.
- Moved consultation completion and invoice creation into one signing transaction, with protection against duplicate requests.
- Added print-ready prescriptions, clinical access audits, and tests for isolation and draft conflicts.
- Added laboratory and imaging orders, private consultation attachments and linked result reports, and consent-based follow-up SMS with delivery status and cancellation.

## Dental and Physiotherapy

- Added Dental and Physiotherapy provisioning, consultation fields, tooth findings and rehabilitation measurements.
- Added treatment proposals, recorded acceptance, plan-based appointments, and treatment progress.
- Connected sitting charges and package purchase, settlement, expiry and balance use to consultation signing and billing.
- Added clinic-published consultation templates with editable questions, required fields at sign-off and preserved historical versions.
- Added configurable, consented recalls that schedule automatically after the final treatment session and report SMS relay status.

## Patient portal and online payments

- Added clinic-specific mobile OTP sign-in, patient booking and appointment history, signed prescription viewing and invoice access.
- Connected hosted Razorpay checkout, signed payment webhooks, payment reconciliation and manual billing safeguards.
- Added a mobile browser walkthrough with a local payment provider fixture and duplicate webhook verification.

## Website editing and custom domains

- Added versioned homepage drafts, desktop/tablet/phone previews, section editing and reordering, SEO text, and version restore through the draft.
- Added DNS ownership and routing checks, selectable primary addresses, and automatic HTTPS configuration for the ClinicOS edge.

## Reception, inventory, reporting, and WhatsApp

- Added published-site callback requests, reception lead tracking, and idempotent conversion into a booking.
- Added batch stock receipts and adjustments, expiry and reorder indicators, and completed-visit usage links.
- Added period and location reports for clinical activity, billed and collected revenue, outstanding balances, and CSV export.
- Added appointment WhatsApp drafts, Meta approval synchronization, activation, explicit opt-in, and relay delivery tracking.
