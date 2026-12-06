# ClinicOS implementation plan

## Phase 0 · Foundation

1. Add a pnpm workspace alongside the existing Evolix application.
2. Set up PostgreSQL migrations, a restricted runtime role and transaction-local tenant context.
3. Wire Auth.js login, revocable sessions, platform and clinic roles, and audit records.
4. Resolve the three surfaces by hostname. Provision a clinic and publish its first website from platform administration.
5. Verify provisioning, tenant isolation and frontend access with PostgreSQL integration and browser tests.

## Phase 1 · Connected booking

1. Build owner settings and directory records for branches, services, clinicians and working hours.
2. Read public profiles, services, hours and published site sections from that same data. Introduce Hospital Classic and Modern Care.
3. Verify phone ownership and consume the verification inside the booking transaction. Enforce provider overlap protection in PostgreSQL.
4. Show bookings in reception, capture manual payments, and queue patient confirmation and reminders.
5. Run lint, type checking, unit and integration tests, and the browser walkthrough before moving to the clinical phase.

## Phase 2 · Clinical workflow

1. Add tenant-scoped encounters, vitals, observations, clinician notes, diagnosis, prescriptions, orders, patient flags and follow-up dates.
2. Allow doctors to open a checked-in patient’s encounter and render the General pack form from its schema. Record access to clinical data and enforce permissions on the API.
3. Generate signed prescription PDFs and integrate S3-compatible attachments with clinic-controlled access. Keep patient records tenant scoped.
4. Complete the encounter and build its invoice in one transaction. Add line items, send an authorized receipt and schedule the follow-up.
5. Verify the reception-to-clinician handoff, PDF, payment, follow-up and rejection of clinical requests from reception and the other clinic.

## Phase 3 · Dental and Physiotherapy

1. Provision specialty clinics and load their consultation forms, service catalogues and public themes.
2. Create plans with clinical targets and accepted charges. Schedule visits from a plan against the assigned clinician’s availability.
3. Record each completed visit and issue the correct invoice in the signing transaction. Track payment, expiry and remaining units for packages.
4. Verify the dental sitting and rehabilitation package independently with fictional patients, including duplicate sign-off and access checks.
5. Let clinic administrators publish versioned consultation forms and keep recorded answers attached to their encounter’s version.
6. Schedule consented recall messages when a plan is completed and verify delivery through the local SMS fixture.

## Phase 4 · Patient portal and payments

1. Link each clinic’s published site to a phone-verified portal. Reuse the public booking engine with the patient session and connect the appointment to the reception queue.
2. Authorize patient access to each signed prescription and issued invoice by clinic and patient. Preserve staff access and printable documents.
3. Connect each enabled clinic’s Razorpay account. Reserve the outstanding balance, reuse the checkout if retried, and settle the invoice only after verified capture.
4. Verify the mobile patient journey, staff billing, cross-patient access denial, checkout cancellation and duplicate webhook delivery with a disposable database and loopback fixtures.
5. Add a clinic-owned homepage draft, responsive preview, section controls, search metadata, and publish history.
6. Connect Pro custom domains with DNS ownership and routing checks. Serve the same published snapshot on the assigned subdomain and verified domains, with a Caddy certificate allowlist for deployment.
7. Route published-site callback requests to a reception inbox and convert each inquiry once through the normal appointment slot engine.
8. Record stock receipts and usage by location and batch, flag expiring and low stock, and link movements to completed visits where applicable.
9. Add date- and location-filtered activity, billing, collection, and outstanding reports with a scoped CSV export.
10. Manage appointment WhatsApp drafts, synchronize Meta approval, and queue enabled templates for visits with recorded consent.

