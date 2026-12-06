import {z} from "zod";
import {withScope,type HostClinic,type Transaction} from "@clinicos/db";
import {check,checkBranch,clinicAction,event,log,notFound,type Actor} from "./access";
import {paymentAccount,providerLink,providerPayment,razorpay,verifyCapturedAmount,verifyWebhook,type ProviderLink,type ProviderPayment} from "./payment-provider";
import {portalAction} from "./portal-access";

type Checkout={id:string;invoiceId:string;amount:number;currency:string;providerId:string|null;status:string;expiresAt:Date};
type Bill={remaining:number;currency:string;branchId:string};
type Gateway=ReturnType<typeof razorpay>;

export function onlinePaymentsEnabled(slug:string,currency:string){
  return currency==="INR"&&!!paymentAccount(slug);
}

async function invoiceBalance(tx:Transaction,invoiceId:string,patientId?:string){
  const [invoice]=await tx.$queryRaw<Bill[]>`SELECT i.subtotal_minor+i.tax_minor-i.paid_minor AS remaining,trim(i.currency) AS currency,a.branch_id AS "branchId"
    FROM invoices i JOIN appointments a ON a.clinic_id=i.clinic_id AND a.id=i.appointment_id
    WHERE i.clinic_id=app_clinic() AND i.id=${invoiceId}::uuid AND (${patientId??null}::uuid IS NULL OR i.patient_id=${patientId??null}::uuid) FOR UPDATE OF i`;
  check(invoice,404,notFound);
  return invoice;
}

async function openCheckout(tx:Transaction,invoiceId:string){
  const [row]=await tx.$queryRaw<Checkout[]>`SELECT id,invoice_id AS "invoiceId",amount_minor AS amount,trim(currency) AS currency,
    provider_link_id AS "providerId",status,expires_at AS "expiresAt" FROM online_checkouts
    WHERE clinic_id=app_clinic() AND invoice_id=${invoiceId}::uuid AND status='open'`;
  return row??null;
}

export async function assertNoOnlineCheckout(tx:Transaction,invoiceId:string){
  check(!await openCheckout(tx,invoiceId),409,"An online checkout is open. Close it from the invoice before recording a manual payment.");
}

function assertLink(attempt:Checkout,link:ProviderLink){
  check(link.reference_id===attempt.id&&(!attempt.providerId||link.id===attempt.providerId)&&
    link.amount===attempt.amount&&link.currency===attempt.currency,409,"The payment provider details do not match this invoice.");
}

async function storeState(clinicId:string,attempt:Checkout,link:ProviderLink|null,captured?:ProviderPayment){
  if(link)assertLink(attempt,link);
  return withScope({clinicId},async tx=>{
    const invoice=await invoiceBalance(tx,attempt.invoiceId);
    const [live]=await tx.$queryRaw<{status:string;providerId:string|null}[]>`SELECT status,provider_link_id AS "providerId"
      FROM online_checkouts WHERE clinic_id=app_clinic() AND id=${attempt.id}::uuid FOR UPDATE`;
    check(live,404,notFound);
    if(link)check(!live.providerId||live.providerId===link.id,409,"The payment link changed. Refresh the invoice.");
    if(live.status==="paid")return "paid" as const;
    if(captured){
      check(live.status==="open"&&link?.status==="paid"&&link.amount_paid===attempt.amount&&
        verifyCapturedAmount(attempt,captured)&&invoice.remaining===attempt.amount&&invoice.currency===attempt.currency,
        409,"The captured payment does not match the outstanding invoice. Contact the clinic.");
      const [payment]=await tx.$queryRaw<{id:string}[]>`INSERT INTO payments(clinic_id,invoice_id,amount_minor,currency,method,reference,request_id,provider_payment_id)
        VALUES(app_clinic(),${attempt.invoiceId}::uuid,${attempt.amount},${attempt.currency},'online',${captured.id},${attempt.id}::uuid,${captured.id}) RETURNING id`;
      await tx.$executeRaw`UPDATE invoices SET paid_minor=paid_minor+${attempt.amount} WHERE clinic_id=app_clinic() AND id=${attempt.invoiceId}::uuid`;
      await tx.$executeRaw`UPDATE online_checkouts SET status='paid',provider_link_id=${link.id} WHERE clinic_id=app_clinic() AND id=${attempt.id}::uuid`;
      await log(tx,clinicId,null,"payment.online_received","payment",payment.id);
      await event(tx,clinicId,"payment.received",{paymentId:payment.id,invoiceId:attempt.invoiceId});
      return "paid" as const;
    }
    if(live.status==="closed")return "closed" as const;
    const closed=link?.status==="cancelled"||link?.status==="expired"||(!link&&!live.providerId&&attempt.expiresAt.getTime()<=Date.now());
    if(closed){
      await tx.$executeRaw`UPDATE online_checkouts SET status='closed',provider_link_id=coalesce(${link?.id??null},provider_link_id)
        WHERE clinic_id=app_clinic() AND id=${attempt.id}::uuid`;
      await event(tx,clinicId,"payment.checkout_closed",{invoiceId:attempt.invoiceId});
      return "closed" as const;
    }
    if(link)await tx.$executeRaw`UPDATE online_checkouts SET provider_link_id=${link.id} WHERE clinic_id=app_clinic() AND id=${attempt.id}::uuid`;
    return "open" as const;
  });
}

async function reconcile(clinicId:string,attempt:Checkout,gateway:Gateway,link:ProviderLink|null){
  if(link)assertLink(attempt,link);
  let captured:ProviderPayment|undefined;
  if(link?.status==="paid"){
    const entry=link.payments?.find(payment=>payment.status==="captured"&&payment.amount===attempt.amount);
    check(entry,502,"The provider is still confirming payment. Check again shortly.");
    captured=await gateway.payment(entry.payment_id);
    check(captured.id===entry.payment_id,502,"The payment confirmation could not be matched.");
  }
  return storeState(clinicId,attempt,link,captured);
}

export async function patientCheckout(clinic:HostClinic,token:string|undefined,input:unknown,returnUrl:string){
  const data=z.object({invoiceId:z.uuid(),intent:z.enum(["start","check"])}).parse(input);
  const account=paymentAccount(clinic.slug);
  check(account,503,"Online payment is unavailable for this clinic.");
  const gateway=razorpay(account);
  const reserved=await portalAction(clinic,token,async(tx,session)=>{
    check(session.patientId,404,notFound);
    const bill=await invoiceBalance(tx,data.invoiceId,session.patientId);
    if(!bill.remaining)return {status:"paid"} as const;
    check(bill.currency==="INR",409,"This invoice cannot be paid through this checkout.");
    const current=await openCheckout(tx,data.invoiceId);
    if(current)return {attempt:current};
    if(data.intent==="check")return {status:"closed"} as const;
    const [attempt]=await tx.$queryRaw<Checkout[]>`INSERT INTO online_checkouts(clinic_id,invoice_id,amount_minor,currency,expires_at)
      VALUES(app_clinic(),${data.invoiceId}::uuid,${bill.remaining},${bill.currency},date_trunc('second',now())+interval '30 minutes')
      RETURNING id,invoice_id AS "invoiceId",amount_minor AS amount,trim(currency) AS currency,provider_link_id AS "providerId",status,expires_at AS "expiresAt"`;
    await event(tx,clinic.id,"payment.checkout_started",{invoiceId:data.invoiceId,checkoutId:attempt.id});
    return {attempt};
  });
  if(!reserved.attempt)return {status:reserved.status};
  const {attempt}=reserved;
  let remote=await gateway.find(attempt.id,attempt.providerId);
  if(!remote&&data.intent==="start"&&attempt.expiresAt.getTime()>Date.now()+60000){
    try{remote=await gateway.create({...attempt,returnUrl});}
    catch(error){
      remote=await gateway.find(attempt.id,attempt.providerId);
      if(!remote)throw error;
    }
  }
  const status=await reconcile(clinic.id,attempt,gateway,remote);
  if(status==="open"&&data.intent==="start"&&remote?.status==="created"&&attempt.expiresAt.getTime()>Date.now())return {status,url:gateway.url(remote)};
  return {status};
}

export async function closeClinicCheckout(actor:Actor,clinicId:string,input:unknown){
  const {invoiceId}=z.object({invoiceId:z.uuid()}).parse(input);
  const {attempt,slug}=await clinicAction(actor,clinicId,"billing.write",async(tx,member)=>{
    checkBranch(member,(await invoiceBalance(tx,invoiceId)).branchId);
    const [clinic]=await tx.$queryRaw<{slug:string}[]>`SELECT slug FROM clinics WHERE id=app_clinic()`;
    return {attempt:await openCheckout(tx,invoiceId),slug:clinic.slug};
  });
  if(!attempt)return {closed:true};
  const account=paymentAccount(slug);
  check(account,503,"Restore this clinic’s payment provider connection to clear the checkout.");
  const gateway=razorpay(account);
  let remote=await gateway.find(attempt.id,attempt.providerId);
  if(remote?.status==="created"){
    assertLink(attempt,remote);
    try{remote=await gateway.cancel(remote.id);}
    catch(error){
      remote=await gateway.find(attempt.id,remote.id);
      if(!remote||remote.status==="created")throw error;
    }
  }
  const status=await reconcile(clinicId,attempt,gateway,remote);
  check(status!=="open",409,"The provider is still processing this checkout. Wait and try again.");
  return {closed:true};
}

export async function processPaymentWebhook(clinic:HostClinic,raw:Buffer,signature:string|null){
  const account=paymentAccount(clinic.slug);
  check(account&&verifyWebhook(raw,signature,account.webhookSecret),403,"Webhook authentication failed.");
  const envelope=z.object({event:z.string(),payload:z.unknown()}).parse(JSON.parse(raw.toString("utf8")));
  if(!["payment_link.paid","payment_link.expired","payment_link.cancelled"].includes(envelope.event))return;
  const body=z.object({payment_link:z.object({entity:providerLink}),payment:z.object({entity:providerPayment}).optional()}).parse(envelope.payload);
  const link=body.payment_link.entity;
  if(!z.uuid().safeParse(link.reference_id).success)return;
  const attempt=await withScope({clinicId:clinic.id},async tx=>{
    const [row]=await tx.$queryRaw<Checkout[]>`SELECT id,invoice_id AS "invoiceId",amount_minor AS amount,trim(currency) AS currency,
      provider_link_id AS "providerId",status,expires_at AS "expiresAt" FROM online_checkouts WHERE clinic_id=app_clinic() AND id=${link.reference_id}::uuid`;
    return row;
  });
  if(!attempt)return;
  if(envelope.event==="payment_link.paid")check(body.payment,400,"A captured payment is required.");
  else check(envelope.event==="payment_link."+link.status,400,"The webhook status does not match its event.");
  await storeState(clinic.id,attempt,link,envelope.event==="payment_link.paid"?body.payment?.entity:undefined);
}
