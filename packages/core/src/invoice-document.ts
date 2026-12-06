import type {Transaction} from "@clinicos/db";

export async function readInvoiceDocument(tx:Transaction,invoiceId:string,patientId?:string){
  const [invoice]=await tx.$queryRaw<{id:string;number:string;patient:string;subtotal:number;tax:number;total:number;paid:number;
    currency:string;date:Date;clinic:string;timezone:string;address:string|null;phone:string|null;branchId:string;onlinePending:boolean}[]>`
    SELECT i.id,i.number::text AS number,concat_ws(' ',p.first_name,p.last_name) AS patient,i.subtotal_minor AS subtotal,i.tax_minor AS tax,
      i.subtotal_minor+i.tax_minor AS total,i.paid_minor AS paid,trim(i.currency) AS currency,i.issued_at AS date,c.name AS clinic,c.timezone,
      b.address,b.phone,b.id AS "branchId",EXISTS(SELECT 1 FROM online_checkouts x WHERE x.clinic_id=i.clinic_id AND x.invoice_id=i.id AND x.status='open') AS "onlinePending"
    FROM invoices i JOIN patients p ON p.clinic_id=i.clinic_id AND p.id=i.patient_id JOIN clinics c ON c.id=i.clinic_id
    JOIN appointments a ON a.clinic_id=i.clinic_id AND a.id=i.appointment_id JOIN branches b ON b.clinic_id=a.clinic_id AND b.id=a.branch_id
    WHERE i.clinic_id=app_clinic() AND i.id=${invoiceId}::uuid AND (${patientId??null}::uuid IS NULL OR i.patient_id=${patientId??null}::uuid)`;
  if(!invoice)return null;
  const items=await tx.$queryRaw<{id:string;description:string;quantity:number;price:number}[]>`
    SELECT id,description,quantity,unit_price_minor AS price FROM invoice_items WHERE clinic_id=app_clinic() AND invoice_id=${invoiceId}::uuid ORDER BY id`;
  const payments=await tx.$queryRaw<{id:string;method:string;amount:number;date:Date;reference:string|null}[]>`
    SELECT id,method,amount_minor AS amount,paid_at AS date,reference FROM payments WHERE clinic_id=app_clinic() AND invoice_id=${invoiceId}::uuid ORDER BY paid_at`;
  return {invoice,items,payments};
}
