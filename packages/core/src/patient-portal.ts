import type {HostClinic} from "@clinicos/db";
import {z} from "zod";
import {check,log,notFound} from "./access";
import type {Prescription} from "./consultation";
import {readInvoiceDocument} from "./invoice-document";
import {portalAction} from "./portal-access";

export function patientHome(clinic:HostClinic,token:string|undefined){
  return portalAction(clinic,token,async(tx,session)=>{
    const [visits,invoices]=await Promise.all([
      tx.$queryRaw<{id:string;startsAt:Date;status:string;service:string;doctor:string;branch:string;prescription:boolean}[]>`
        SELECT a.id,a.starts_at AS "startsAt",a.status,s.name AS service,d.display_name AS doctor,b.name AS branch,
          (e.signed_at IS NOT NULL AND e.prescription IS NOT NULL) AS prescription
        FROM appointments a JOIN services s ON s.clinic_id=a.clinic_id AND s.id=a.service_id
        JOIN staff_profiles d ON d.clinic_id=a.clinic_id AND d.id=a.staff_id JOIN branches b ON b.clinic_id=a.clinic_id AND b.id=a.branch_id
        LEFT JOIN encounters e ON e.clinic_id=a.clinic_id AND e.appointment_id=a.id
        WHERE a.clinic_id=app_clinic() AND a.patient_id=${session.patientId}::uuid
        ORDER BY (a.status='booked' AND a.starts_at>now()) DESC,
          CASE WHEN a.status='booked' AND a.starts_at>now() THEN a.starts_at END, a.starts_at DESC LIMIT 100`,
      tx.$queryRaw<{id:string;number:string;date:Date;remaining:number;currency:string;service:string}[]>`
        SELECT i.id,i.number::text AS number,i.issued_at AS date,i.subtotal_minor+i.tax_minor-i.paid_minor AS remaining,trim(i.currency) AS currency,s.name AS service
        FROM invoices i JOIN appointments a ON a.clinic_id=i.clinic_id AND a.id=i.appointment_id
        JOIN services s ON s.clinic_id=a.clinic_id AND s.id=a.service_id
        WHERE i.clinic_id=app_clinic() AND i.patient_id=${session.patientId}::uuid
        ORDER BY (i.paid_minor<i.subtotal_minor+i.tax_minor) DESC,i.issued_at DESC LIMIT 100`,
    ]);
    return {name:session.name,hasPatient:!!session.patientId,visits,invoices};
  });
}

export function patientPrescription(clinic:HostClinic,token:string|undefined,appointmentId:string){
  z.uuid().parse(appointmentId);
  return portalAction(clinic,token,async(tx,session)=>{
    const [entry]=await tx.$queryRaw<{id:string;signedAt:Date;prescription:Prescription}[]>`
      SELECT e.id,e.signed_at AS "signedAt",e.prescription FROM encounters e
      JOIN appointments a ON a.clinic_id=e.clinic_id AND a.id=e.appointment_id
      WHERE e.clinic_id=app_clinic() AND a.id=${appointmentId}::uuid AND a.patient_id=${session.patientId}::uuid
        AND e.signed_at IS NOT NULL AND e.prescription IS NOT NULL`;
    check(entry,404,notFound);
    await log(tx,clinic.id,null,"portal.prescription_viewed","encounter",entry.id,{patientId:session.patientId});
    return entry;
  });
}

export function patientInvoice(clinic:HostClinic,token:string|undefined,invoiceId:string){
  z.uuid().parse(invoiceId);
  return portalAction(clinic,token,async(tx,session)=>{
    check(session.patientId,404,notFound);
    const document=await readInvoiceDocument(tx,invoiceId,session.patientId);
    check(document,404,notFound);
    await log(tx,clinic.id,null,"portal.invoice_viewed","invoice",invoiceId,{patientId:session.patientId});
    return document;
  });
}
