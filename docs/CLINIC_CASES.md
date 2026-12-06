# ClinicOS workflow cases

The browser suite runs these cases in a disposable database using fictional people, a local message relay, and simulated billing. The amounts below are test inputs. In a live clinic, use its own service catalogue, fees, staff permissions, and consent process.

## General outpatient clinic

A patient completes an initial visit and books a return visit through reception. The scenario follows reception, rooming and vitals, the clinician visit, and checkout. It uses the outpatient consultation record for the visit documentation steps. [AHRQ office visit workflow](https://digital.ahrq.gov/sites/default/files/docs/workflowtoolkit/CFF_Office_Visit.pdf) · [ABDM outpatient consultation record](https://www.nrces.in/ndhm/fhir/r4/StructureDefinition-OPConsultRecord.html)

1. The patient selects a service, doctor and slot on the clinic website and verifies their mobile number using the test relay. Reception checks in the appointment in **Appointments**.
2. Staff record observations. The doctor records the consultation, places a test investigation order, and signs. Open the printable prescription. Attach the result to the originating order and verify that the receptionist cannot open the clinical file.
3. In **Billing**, record the simulated payment and open the paid invoice. Verify that signing again returns the same invoice.
4. Reception opens the patient profile from the schedule and selects **Book return visit**. Choose a service, doctor and slot. Both appointments must lead to the same patient profile. The follow-up reminder and a confirmed return booking have separate states.

## Dental clinic

A patient returns for two sittings linked to a proposed restoration. The case covers charted findings, documented plan acceptance, and what changed between visits. [ADA guidance on dental records](https://www.ada.org/resources/practice/practice-management/writing-in-the-dental-record) · [ADA guidance on consent and refusal](https://www.ada.org/resources/practice/practice-management/managing-patients-informed-consent-refusal)

1. Reception checks in the consultation. The dentist records a fictional finding on tooth 36 in the FDI chart and signs the visit.
2. Propose a two-sitting plan, select the tooth and surface, and record the patient's acceptance. Schedule the first sitting from the plan.
3. Check in and open the sitting. Expand **Recorded findings** under **Previous visits** to see the earlier signed tooth finding. Record fresh findings for the current sitting as needed. Sign and check Billing for the ₹1,200 sitting charge.
4. Sign the final sitting. With recall consent recorded, verify the recall is scheduled after completion. The automated case confirms delivery using the local relay.

## Physiotherapy clinic

A patient starts a rehab episode with an assessment and two covered sessions. The case follows baseline measurements and functional goals into daily notes and compares progress with the original findings. [APTA initial assessment and plan of care](https://www.apta.org/your-practice/documentation/defensible-documentation/elements-within-the-patientclient-management-model/initial-examination) · [APTA visit and progress documentation](https://www.apta.org/your-practice/documentation/defensible-documentation/elements-within-the-patientclient-management-model/documentation-of-a-visit)

1. Check in the assessment. Record the body region, pain score, range of motion and strength, and functional goals. Sign the assessment.
2. Propose the rehab plan with a ten-session package and an agreed test price of ₹6,500. Record acceptance and schedule the first session. Open its **Previous visits** to compare the signed assessment with the current session.
3. Sign the first session. Verify one package invoice and nine sessions remaining. Attempt to sign the second session before payment and confirm the package stays at nine sessions remaining.
4. Record the package payment in **Billing** and sign the second session. Its invoice shows coverage, the package still has one purchase invoice, and the remaining balance is eight sessions. The suite also completes a separate single-session plan and checks that a consented recall is sent.

## Running the cases

Run `pnpm e2e booking.e2e.ts specialty.e2e.ts` for these cases and the tenant isolation checks. The full `pnpm e2e` also covers inquiries, the portal, checkout, stock and reports, and website publishing. Find the captured screens in `output/clinicos-consultation` and `output/clinicos-specialty`.

## Gaps found and fixed

- OPD reception had to start a new booking and re-enter the patient's details. **Book return visit** now uses the existing patient record. The test checks that both appointments lead to the same profile and rejects booking another clinic's patient.
- Dental chart findings were available only by opening the earlier consultation. The current sitting now shows the earlier signed tooth findings under **Previous visits**. The test checks that the current chart stays ready for new observations, and that every tooth button fits beside the findings panel on desktop and in the stacked layout on mobile.
- Physiotherapy staff could review completed session measurements from the plan, but had to open the initial assessment to see the baseline. The current session now shows allowed signed pain scores, range-of-motion notes, and functional goals in **Previous visits**. The test also checks that an unpaid package cannot consume another session.

These cases exercise appointment checkout and treatment billing. A standalone physiotherapy discharge summary and external ABDM record exchange are outside this validation. The payment and messaging checks use local fixtures.
