# ClinicOS browser-test walkthrough

The accounts, clinic names, and screenshots in this document are browser-test fixtures. Initialize the active platform owner through the [ClinicOS setup](../README.md#clinicos-nextjs-and-postgresql).

The disposable browser suite serves platform administration, the staff workspace, and the fixture websites on port `3041`. It starts and stops these surfaces as part of `pnpm e2e`.

For a hands-on demo on Windows, run `.\scripts\Start-ClinicOS-Demo.ps1` with local PostgreSQL and Redis running, then choose a password in the masked prompt. The command starts [City Care's booking website](http://city-care.localhost:3042), the [clinic workspace](http://app.localhost:3042/sign-in), and [platform administration](http://admin.localhost:3042/sign-in). Use the password you chose for the sample admin, owner, receptionist, doctor, and billing desk accounts below. Refresh the [test SMS inbox](http://127.0.0.1:56481/inbox) to read booking codes. Use a fictional patient and record pretend payments in Billing. Press Ctrl+C to stop the demo and discard its database. To run alongside an existing demo, set `CLINICOS_DEMO_PORT` and `CLINICOS_DEMO_SMS_PORT` to unused local ports before launching.

## Onboard two clinics

1. In Platform administration, sign in as `admin@clinicos.test`. Select **Create clinic**, choose General practice, and enter the owner details. Use two separate owner emails when creating two clinics.
2. In Clinic workspace, sign in as each owner in a separate browser profile. Under **Staff & hours**, add a receptionist and a doctor. Fill in the doctor’s profile, select their services, and set their weekly consultation hours.
3. Use **Settings** to set the site locations, departments, services, durations and prices. Use **Website** to publish the headline, image and theme. The website directory and booking picker read the published doctor, service and hours records from the clinic workspace.

## Book and bill a visit

1. On the clinic website, open **Book appointment**. Select a service, doctor, location, date and time. Enter your name and phone number, verify the SMS code, then confirm. The browser suite uses a local SMS fixture for this step. The preview requires a configured SMS relay for website booking.
2. As reception, open **Appointments** and choose the appointment date. The booking is visible immediately. Click **Check in** when the patient arrives.
3. Sign in as the assigned doctor. In **Appointments**, select **Open consultation** for the checked-in visit. Enter measurements and select **Save vitals**. Under **Investigation orders**, add a laboratory or imaging order and mark it in progress when appropriate. Enter the clinical notes, diagnosis and prescription. Select **Save draft** to pause and resume later.
4. Enter a **Follow-up date**. Select **Patient agreed to a follow-up SMS** if the patient consents. Select **Sign & send to billing** to generate the invoice and schedule the reminder. Open **View prescription**, then **Print prescription** to print or save it as a PDF.
5. When a report comes back, reopen the visit from **Appointments**. Under **Clinical attachments**, select the PDF, PNG or JPEG, optionally link it to an investigation, and upload it. Open the investigation’s **Record result** control and save the findings. The assigned doctor can record results and attach reports after sign-off.
6. Check **Follow-up reminder** in the signed consultation. The worker submits the text to the configured SMS relay at 9:00 AM on the follow-up date in the clinic’s time zone. If that time has passed on the same day, the reminder is due immediately. Use **Stop reminder** before it begins sending if consent is withdrawn.
7. As reception or billing staff, open **Billing** and record a cash, UPI or card payment received at the clinic. The amount can be partial. Open the invoice to print the receipt and view the remaining balance.

## Browser-test accounts

The browser runner generates a fresh test password and supplies it to the fixture processes. The fixture creates these accounts:

- Platform owner — `admin@clinicos.test`
- Clinic owner — `owner@city-care.clinicos.test`, `owner@lakeview.clinicos.test`
- Receptionist — `reception@city-care.clinicos.test`, `reception@lakeview.clinicos.test`
- Doctor — `doctor@city-care.clinicos.test`, `doctor@lakeview.clinicos.test`
- Accountant — `billing@city-care.clinicos.test`, `billing@lakeview.clinicos.test`

The specialty walkthroughs use `doctor@brightsmile.clinicos.test` and `reception@brightsmile.clinicos.test` for BrightSmile Dental, and `doctor@activelife.clinicos.test` and `reception@activelife.clinicos.test` for ActiveLife Physio.

## Dental and Physiotherapy walkthroughs

1. Reception books the assessment and checks in the patient. In the clinician’s consultation, record tooth findings for Dental or the body region, pain score and other assessment notes for Physiotherapy. Sign the consultation to close the assessment and issue its invoice.
2. From the consultation, select **New treatment plan** or **New rehab plan**. Choose a treatment service and a tooth and surfaces or a body region and side. Add the number of sittings or sessions. For a prepaid course, select its package option and enter the agreed price. Propose the plan and record the patient’s acceptance.
3. Select **Schedule sitting** or **Schedule session**, find an available time and book it for the same patient. Reception checks in the treatment appointment, and the clinician completes and signs it using the usual consultation flow.
4. A pay-per-sitting visit generates its accepted service charge. The first package session generates the package invoice. Collect payment in **Billing**. Subsequent covered sessions decrement the remaining balance and produce a zero-due receipt. Open the plan from any visit with that clinician to review progress and the balance.

## Publish a consultation template and set up recalls

1. Sign in as `owner@brightsmile.clinicos.test` or `owner@activelife.clinicos.test`. Go to **Settings → Consultation form**. Choose which pack fields to show. Add a question such as **Bite review notes** for Dental or **Exercise confidence** for Physio. Choose the answer type and mark any required questions, then select **Publish template**. Visits with an existing encounter keep their original questions and answers.
2. Go to **Settings → Automatic recalls**. Review or change the interval. The defaults are six calendar months for Dental and 30 days for Physiotherapy. The interval is counted from the plan’s final signed session, with the SMS scheduled for 9:00 AM in the clinic’s time zone.
3. The clinician completes the usual assessment and plan acceptance. On the accepted plan, open **Record recall consent** under **Automatic recall** and record permission for this SMS. Its status is **Awaiting completion** while any sittings or sessions remain.
4. When the clinician signs the final session, ClinicOS issues the applicable invoice and schedules the recall. The date and delivery status appear on the same plan. Use **Stop recall** if consent is withdrawn before sending. The worker skips recalls if the consented number has changed, the rule is off when delivery is due, or the scheduled day has passed.
5. A recall invites the patient to contact the clinic for a new appointment. In the browser walkthrough, the worker handed the message to a local SMS relay. Live delivery requires the configured worker and SMS relay.

## Patient portal and online billing

1. Open [City Care](http://city-care.localhost:3040) and select **Patient portal**. Verify the same mobile number the clinic keeps on file, or use a new number to book your first visit. Select a service, doctor, branch, date and slot. Enter your name if needed, accept the booking privacy notice, and confirm.
2. Reception opens **Appointments** and checks in the booking marked **Patient portal**. The assigned doctor completes the consultation and selects **Sign & send to billing**.
3. In the patient portal, open **My appointments → View prescription** to view or print the signed document. Under **My invoices**, open the issued bill and check the balance.
4. If online payments are enabled for the clinic, select **Pay online**, complete the payment on Razorpay, and return to the invoice. When the provider confirms capture, the patient sees the updated balance and the clinic sees the same online payment in **Billing**.
5. Staff can close a pending checkout from **View invoice** before taking a manual payment. If the provider has already captured the payment, closing reconciles the ledger instead.

The automated walkthrough uses a loopback SMS relay and a loopback payment provider. It never charges a patient. The normal local preview requires your own Razorpay test credentials to use Razorpay Test Mode.

## Edit, preview and publish a clinic website

1. Sign in as `owner@city-care.clinicos.test` and open **Website**. Edit the headline, theme, introduction, or hero image. Under **Page sections**, change headings and text, show or hide sections, and drag sections or use the move buttons. Add a question-and-answer section, gallery, or other optional section as needed.
2. Select **Preview draft** and switch between **Desktop**, **Tablet**, and **Phone**. This saves any pending edits as a draft. **Open full preview** opens the same private draft in a separate tab. The public site still displays the current published version.
3. Select **Publish changes**. The new version appears on the clinic’s assigned subdomain immediately. To roll back, load a previous version from **Version history**, preview it, then publish it as a new version.
4. A Pro clinic owner can choose **Website addresses → Connect domain** and enter a clinic-owned hostname. Add the TXT ownership record and the routing record shown, then select **Verify DNS**. Once verified, the same published site is available on both addresses. Use **Set … as primary** to set the canonical address used by search engines and the live-site link.
5. In the browser walkthrough, a loopback DNS fixture supplies the records for `www.website-demo.example`, a test hostname. Public HTTPS uses the [ClinicOS deployment configuration](../README.md#public-websites-and-custom-domains).

## Convert a website inquiry and review clinic operations

1. Open [City Care’s booking page](http://city-care.localhost:3040/book) and select **Request a callback**. Enter a name, mobile number, and location. Add a scheduling note and consent to contact.
2. Sign in as `reception@city-care.clinicos.test`, open **Leads inbox**, and use **Mark contacted** after speaking to the patient. Select **Book from inquiry**, choose the service, doctor and available time, then confirm. The appointment appears in **Appointments** with the source **Website inquiry**. The linked lead shows **Booked**.
3. Check in the patient. The doctor signs the consultation and reception records any payment under **Billing**. In the test, the consultation billed ₹600 and reception recorded a ₹400 payment.
4. Sign in as `owner@city-care.clinicos.test`. **Inventory** shows usable and expiring stock by location. Add a stock item, receive a batch, and record a movement against the completed visit. The test records 24 packs received and 20 used, leaving four packs and a low-stock indicator at a reorder level of five.
5. Open **Reports**, choose dates and a location, then compare billed, collected, and outstanding amounts. Read the doctor, service and payment-method breakdowns or select **Download CSV** for the filtered report.
6. Under **WhatsApp**, create an appointment template, select its variables, submit it to Meta or refresh its approval, then enable it after approval. Record separate opt-in on booking or in **Patients**. The browser walkthrough uses a local Meta and delivery fixture.

## Verification coverage

- The production-mode browser suite creates two clinics and exercises booking, check-in, ordering an investigation, sign-off, uploading and downloading a linked report, recording its result, printing the prescription, and paying the invoice.
- The suite verifies file ownership, role and tenant isolation, follow-up consent, future scheduling and cancellation. A PostgreSQL test checks that concurrent requests cannot double book a slot or generate duplicate invoices.
- The attachment walkthrough was also run with a loopback S3-compatible fixture. It uploaded a report, downloaded and compared its bytes, and checked that reception and the second clinic were denied access.
- Phone verification and confirmation delivery use a local text relay and the BullMQ worker. The browser tests do not send messages to real phones.

The clinic worker sends reminder dates and clinic contact prompts without including diagnosis, medication or investigation details in the text. **Sent** means the relay accepted the message. Clinical attachments are downloaded through the authenticated workspace. Patient flags and hosted document sharing are separate features.

## Stitch design preview

- Public homepage desktop and mobile use the published hero and configured sections. **Find a doctor** opens the directory and individual profiles. **Departments** opens the profile for a published department. **Book an appointment** reuses scheduling and OTP with a booking summary. **Contact** shows published locations and hours beside the callback form.
- Clinic staff open the dashboard schedule and queue, the appointment day view, the patient profile from a name in the schedule or directory, and Billing. Doctors open the consultation, dental chart, or Physio Assessment from the assigned visit. Website Manager retains its draft, preview, publication and custom-domain tools. Platform Admin opens the existing clinic provisioning form in a slide-over.
- The browser suite writes previews to `output/clinicos-stitch`. It uses a disposable tenant database and local messaging and payment fixtures. After sending a callback, the suite confirms the lead is pending and absent from appointments. Reception books from the inquiry, finds the visit in the schedule, and checks it into the dashboard queue.
- The same test records the filled phone form, callback receipt, pending desktop inbox, prefilled booking, and scheduled appointment in `output/clinicos-inquiry-walkthrough`.

### Website performance measurement

Set `CLINICOS_LIGHTHOUSE_CLI` to the installed Lighthouse package’s `cli/index.js`. Run `pnpm e2e --lighthouse` for the local production homepage. Set `CLINICOS_LIGHTHOUSE_RUNS=3` for three mobile runs and one desktop run. The runner uses Chrome, a disposable database, and the standard Lighthouse presets. It writes HTML and JSON reports to `output/clinicos-performance`.

## Test a callback from a phone on Wi-Fi

1. Keep the ClinicOS server running on the PC. Run `node scripts/clinic-callback-wifi.mjs <PC-Wi-Fi-IPv4> <clinic-slug>` from the project directory.
2. If Windows blocks incoming traffic, allow inbound TCP 3042 for Node on the Wi-Fi interface. Scope the firewall rule to the PC's Wi-Fi IPv4 address and its local subnet.
3. On a phone connected to the same Wi-Fi, open the printed `/contact` link and send a callback using fictional details. Reception opens [the PC workspace](http://app.localhost:3040/sign-in), selects **Leads inbox**, and uses **Book from inquiry**.

The Wi-Fi address accepts callback submissions. Use the PC workspace for reception actions. The callback form gets its retry identifier from the server and can submit directly over LAN HTTP while the development browser runtime initializes.

