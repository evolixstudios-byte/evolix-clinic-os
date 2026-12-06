import {expect,test,type Page} from "@playwright/test";
import {readFile} from "node:fs/promises";
import {randomUUID} from "node:crypto";

const app="http://app.localhost:3041";
const site="http://city-care.localhost:3041";
const day=new Intl.DateTimeFormat("en-CA",{timeZone:process.env.CLINICOS_SEED_TIMEZONE??"Asia/Kolkata",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
const patientName="Mira Portal Fixture";
const proof="output/clinicos-patient-portal/";
const slug="city-care";

async function staffSignIn(page:Page,role:string){
  await page.goto(app+"/sign-in");
  await page.getByLabel("Email address").fill(role+"@city-care.clinicos.test");
  await page.getByLabel("Password",{exact:true}).fill(process.env.CLINICOS_TEST_PASSWORD!);
  await page.getByRole("button",{name:"Sign in",exact:true}).click();
  await expect(page.getByRole("button",{name:"Sign out",exact:true})).toBeVisible();
}

async function patientSignIn(page:Page,phone:string){
  await page.getByLabel("Mobile number with country code").fill(phone);
  await page.getByRole("button",{name:"Send sign-in code"}).click();
  await expect(page.getByRole("status")).toContainText("six-digit code");
  let code:string|undefined;
  await expect.poll(async()=>{
    const messages=(await readFile(process.env.CLINICOS_TEST_SMS_LOG!,"utf8").catch(()=>"")).split("\n").filter(Boolean);
    code=messages.map(line=>JSON.parse(line) as {phone:string;body:string}).find(item=>item.phone===phone&&item.body.includes("patient portal sign-in"))?.body.match(/\b\d{6}\b/)?.[0];
    return !!code;
  }).toBe(true);
  await page.getByLabel("Six-digit verification code").fill(code!);
  await page.getByRole("button",{name:"Verify and sign in"}).click();
  await expect(page.getByRole("heading",{name:"My appointments"})).toBeVisible();
}

function paymentRequest(page:Page,invoiceId:string,intent="start",tenant=slug){
  return page.evaluate(async({invoiceId,intent,tenant})=>{
    const response=await fetch("/api/portal/"+tenant,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({action:"payment",data:{invoiceId,intent}})});
    return {status:response.status,body:await response.json() as {status?:string;url?:string;error?:string}};
  },{invoiceId,intent,tenant});
}

test("patient verifies their number, books, views signed documents and pays through hosted checkout",async({browser,request})=>{
  const patient=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  const desk=await browser.newPage();
  const doctor=await browser.newPage();
  await patient.goto(site);
  const portal=patient.getByRole("banner").getByRole("link",{name:"Patient portal",exact:true});
  await expect(portal).toBeVisible();
  await portal.click();
  await expect(patient.getByRole("heading",{name:"Patient portal",exact:true})).toBeVisible();
  await patient.screenshot({path:proof+"01-mobile-sign-in.png",fullPage:true});
  await patientSignIn(patient,"+12025550162");
  expect(await patient.evaluate(()=>document.documentElement.scrollWidth)).toBe(390);
  const book=patient.getByRole("region",{name:"Book an appointment",exact:true});
  await book.getByRole("combobox",{name:"Service",exact:true}).selectOption({label:"Consultation"});
  await book.getByRole("combobox",{name:"Doctor",exact:true}).selectOption({label:"Dr. Riya Mehta"});
  await book.getByLabel("Date",{exact:true}).fill(day);
  await book.getByRole("button",{name:"Find times"}).click();
  await book.getByRole("radio").first().check();
  await book.getByLabel("First name",{exact:true}).fill("Mira Portal");
  await book.getByLabel("Last name",{exact:true}).fill("Fixture");
  await book.getByRole("checkbox",{name:/I agree to the clinic/}).check();
  await book.getByRole("button",{name:"Confirm booking"}).click();
  await expect(book.getByRole("heading",{name:"Appointment confirmed"})).toBeVisible();
  await expect(patient.getByRole("region",{name:"My appointments"}).getByText("Booked",{exact:true})).toBeVisible();
  await book.screenshot({path:proof+"02-booking-confirmed.png"});

  const core=await import("../packages/core/src/index");
  const ownerAuth=await core.signInAccount({email:"owner@city-care.clinicos.test",password:process.env.CLINICOS_TEST_PASSWORD!});
  const owner=(await core.accountForSession(ownerAuth?.sessionId))!;
  const [clinic]=await core.listMemberships(owner);
  await staffSignIn(desk,"reception");
  await staffSignIn(doctor,"doctor");
  const staffAppointments=app+"/"+clinic.id+"/appointments?date="+day+"&view=day";
  await desk.goto(staffAppointments);
  const visit=desk.getByRole("row").filter({hasText:patientName});
  await expect(visit.getByText("Patient portal",{exact:true})).toBeVisible();
  await visit.getByRole("button",{name:"Check in",exact:true}).click();
  await expect(visit.getByText("Arrived",{exact:true})).toBeVisible();
  await doctor.goto(staffAppointments);
  await doctor.getByRole("row").filter({hasText:patientName}).getByRole("link",{name:"Open consultation",exact:true}).click();
  await doctor.getByLabel("Chief complaint",{exact:true}).fill("Fictional portal walkthrough");
  await doctor.getByLabel("Primary diagnosis",{exact:true}).fill("Synthetic consultation note");
  await doctor.getByRole("button",{name:"Add medication"}).click();
  await doctor.getByLabel("Medicine",{exact:true}).fill("Training prescription item");
  await doctor.getByLabel("Dose",{exact:true}).fill("Test dose");
  await doctor.getByLabel("Frequency",{exact:true}).fill("Test schedule");
  await doctor.getByLabel("Duration",{exact:true}).fill("Test duration");
  await doctor.getByRole("button",{name:"Sign & send to billing"}).click();
  await expect(doctor.getByText("Signed",{exact:true})).toBeVisible();

  await patient.reload();
  await patient.getByRole("link",{name:"View prescription"}).click();
  await expect(patient).toHaveURL(/\/prescription\/[a-f\d-]+$/);
  const rxUrl=patient.url();
  await expect(patient.getByText("Training prescription item",{exact:true})).toBeVisible();
  await expect(patient.getByRole("button",{name:"Print prescription"})).toBeVisible();
  const cachePolicy=await patient.evaluate(async()=> (await fetch(location.href)).headers.get("cache-control"));
  expect(cachePolicy).toContain("no-store");
  await patient.screenshot({path:proof+"03-prescription.png",fullPage:true});
  await patient.getByRole("link",{name:"Back to patient portal"}).click();
  await patient.getByRole("link",{name:"View invoice",exact:true}).click();
  await expect(patient.getByRole("button",{name:"Pay online",exact:true})).toBeVisible();
  const invoiceUrl=patient.url();
  const invoiceId=new URL(invoiceUrl).pathname.split("/").at(-1)!;
  await expect(patient.getByText("₹600.00",{exact:true}).first()).toBeVisible();
  await patient.screenshot({path:proof+"04-invoice-balance-due.png",fullPage:true});

  const stranger=await browser.newPage();
  await stranger.goto(rxUrl);
  await expect(stranger.getByRole("heading",{name:"Patient portal",exact:true})).toBeVisible();
  await patientSignIn(stranger,"+12025550163");
  await stranger.goto(rxUrl);
  await expect(stranger.getByText("Training prescription item",{exact:true})).toHaveCount(0);
  const denied=await paymentRequest(stranger,invoiceId);
  expect(denied.status).toBe(404);
  expect((await paymentRequest(patient,invoiceId,"start","lakeview")).status).toBe(401);
  const badSignature=await request.post("http://127.0.0.1:3041/api/payments/razorpay/city-care",{data:{event:"payment_link.paid"},headers:{host:"app.localhost:3041","x-razorpay-signature":"0".repeat(64)}});
  expect(badSignature.status()).toBe(403);

  const attempts=await Promise.all([paymentRequest(patient,invoiceId),paymentRequest(patient,invoiceId)]);
  expect(attempts[0].body.url).toContain(process.env.CLINICOS_TEST_PAYMENTS_ORIGIN!);
  expect(attempts[1].body.url).toBe(attempts[0].body.url);
  await patient.goto(invoiceUrl+"?returned=1&status=paid");
  await expect(patient.getByRole("status")).toContainText("confirmation is pending");
  await expect(core.recordPayment(owner,clinic.id,{invoiceId,requestId:randomUUID(),amount:60000,method:"cash",reference:""})).rejects.toMatchObject({status:409});
  await desk.goto(app+"/"+clinic.id+"/receipt/"+invoiceId);
  await desk.getByRole("button",{name:"Close online checkout"}).click();
  await expect(desk.getByRole("button",{name:"Close online checkout"})).toHaveCount(0);
  await expect(desk.getByRole("heading",{name:"Collect payment",exact:true})).toBeVisible();
  await expect.poll(async()=> (await request.get(attempts[0].body.url!)).status()).toBe(404);

  await patient.goto(invoiceUrl);
  await patient.getByRole("button",{name:"Pay online",exact:true}).click();
  await expect(patient.getByRole("heading",{name:"Test checkout",exact:true})).toBeVisible();
  await patient.screenshot({path:proof+"05-hosted-test-checkout.png",fullPage:true});
  await patient.getByRole("button",{name:"Confirm test payment"}).click();
  await expect(patient.getByRole("status")).toContainText("invoice is settled");
  await expect(patient.getByRole("row").filter({hasText:"Online"})).toHaveCount(1);
  await expect(patient.locator("dt").filter({hasText:/^Balance due$/}).locator("+ dd")).toHaveText("₹0.00");
  await patient.screenshot({path:proof+"06-paid-invoice.png",fullPage:true});
  const ledger=await core.invoiceReceipt(owner,clinic.id,invoiceId);
  expect(ledger.invoice.paid).toBe(60000);
  expect(ledger.payments).toHaveLength(1);
  expect(ledger.payments[0]).toMatchObject({method:"online",amount:60000});
  await patient.getByRole("link",{name:"Back to my invoices"}).click();
  await expect(patient.getByRole("region",{name:"My invoices"}).getByText("Settled",{exact:true})).toBeVisible();
  await patient.getByRole("button",{name:"Sign out",exact:true}).click();
  await expect(patient.getByRole("heading",{name:"Patient portal",exact:true})).toBeVisible();
  await patient.goto(invoiceUrl);
  await expect(patient.getByRole("button",{name:"Send sign-in code"})).toBeVisible();
});
