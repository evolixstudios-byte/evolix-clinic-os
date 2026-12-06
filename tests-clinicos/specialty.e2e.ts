import {expect,test,type Browser,type Page} from "@playwright/test";
import {readFile} from "node:fs/promises";

const origin="http://app.localhost:3041";
const password=process.env.CLINICOS_TEST_PASSWORD!;
const zone=process.env.CLINICOS_SEED_TIMEZONE??"Asia/Kolkata";
const day=new Intl.DateTimeFormat("en-CA",{timeZone:zone,year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
const proof="output/clinicos-specialty/";
const phase3="output/clinicos-phase3/";

async function login(page:Page,email:string){
  await page.goto(origin+"/sign-in");
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password",{exact:true}).fill(password);
  await page.getByRole("button",{name:"Sign in",exact:true}).click();
  await expect(page.getByRole("button",{name:"Sign out",exact:true})).toBeVisible();
}

async function fixture(browser:Browser,slug:string,patient:string,phone:string){
  const core=await import("../packages/core/src/index");
  const session=await core.signInAccount({email:"owner@"+slug+".clinicos.test",password});
  const owner=await core.accountForSession(session?.sessionId);
  expect(owner).toBeTruthy();
  const [clinic]=await core.listMemberships(owner!);
  const {settings}=await core.workspace(owner!,clinic.id,{view:"week"});
  const initial=settings!.services.find(service=>service.slug==="consultation")!;
  const selection={branchId:settings!.branches[0].id,staffId:settings!.clinicians[0].id,serviceId:initial.id,date:day};
  const times=await core.availableSlots(null,owner!,clinic.id,selection);
  expect(times.length).toBeGreaterThan(0);
  const appointment=await core.bookStaff(owner!,clinic.id,{...selection,startsAt:times[0].startsAt.toISOString(),firstName:patient,lastName:"Fixture",phone});
  const doctor=await browser.newPage({viewport:{width:1440,height:1000}});
  const desk=await browser.newPage({viewport:{width:1440,height:1000}});
  await login(doctor,"doctor@"+slug+".clinicos.test");
  await login(desk,"reception@"+slug+".clinicos.test");
  return {doctor,desk,owner,patient:patient+" Fixture",phone,clinicId:clinic.id,base:origin+"/"+clinic.id,appointment:appointment.id};
}
type Fixture=Awaited<ReturnType<typeof fixture>>;

async function checkIn(flow:Fixture,service:string){
  await flow.desk.goto(flow.base+"/appointments?date="+day+"&view=day");
  const row=flow.desk.getByRole("row").filter({hasText:flow.patient}).filter({hasText:service}).filter({has:flow.desk.getByRole("button",{name:"Check in",exact:true})});
  await expect(row).toHaveCount(1);
  await row.getByRole("button",{name:"Check in",exact:true}).click();
  await expect(flow.desk.getByRole("row").filter({hasText:flow.patient}).filter({hasText:service}).getByText("Arrived",{exact:true})).toBeVisible();
  await flow.doctor.goto(flow.base+"/appointments?date="+day+"&view=day");
  const visit=flow.doctor.getByRole("row").filter({hasText:flow.patient}).filter({hasText:service}).filter({has:flow.doctor.getByRole("link",{name:"Open consultation",exact:true})});
  await visit.getByRole("link",{name:"Open consultation",exact:true}).click();
  await expect(flow.doctor.getByRole("button",{name:"Sign & send to billing"})).toBeVisible();
}

async function sign(page:Page,reason:string){
  await page.getByLabel("Chief complaint",{exact:true}).fill(reason);
  await page.getByLabel("Primary diagnosis",{exact:true}).fill("Synthetic assessment for workflow verification");
  await page.getByRole("button",{name:"Sign & send to billing"}).click();
  await expect(page.getByText("Signed",{exact:true})).toBeVisible();
}

async function acceptPlan(page:Page,title:string){
  const plan=page.getByRole("article",{name:title});
  await expect(plan.getByText("Proposed",{exact:true})).toBeVisible();
  await plan.getByText("Record patient acceptance",{exact:true}).click();
  await plan.getByLabel("Patient or guardian name").fill("Training participant");
  await plan.getByRole("checkbox",{name:"The patient or guardian agreed to this plan and its charges."}).check();
  await plan.getByRole("button",{name:"Confirm acceptance",exact:true}).click();
  await expect(plan.getByText("Accepted",{exact:true})).toBeVisible();
  return plan;
}

async function schedule(page:Page,title:string,label:"Sitting"|"Session"){
  const plan=page.getByRole("article",{name:title});
  const toggle=plan.getByText("Schedule "+label.toLowerCase(),{exact:true});
  const date=plan.getByLabel(label+" date",{exact:true});
  if(!await date.isVisible())await toggle.click();
  await date.fill(day);
  await plan.getByRole("button",{name:"Find available times",exact:true}).click();
  await plan.getByRole("combobox",{name:"Available time"}).selectOption({index:1});
  const booked=plan.getByText("Booked",{exact:true});
  const previousBookings=await booked.count();
  await plan.getByRole("button",{name:"Book "+label.toLowerCase(),exact:true}).click();
  await expect(booked).toHaveCount(previousBookings+1);
}

async function payment(flow:Fixture,description:string,amount:string){
  await flow.desk.goto(flow.base+"/billing");
  const bill=flow.desk.getByRole("row").filter({hasText:flow.patient}).filter({hasText:description});
  await expect(bill).toContainText(amount);
  await bill.getByRole("button",{name:"Record payment",exact:true}).click();
  await flow.desk.getByRole("dialog").getByRole("button",{name:"Save payment",exact:true}).click();
  await expect(bill.getByText("Paid",{exact:true})).toBeVisible();
  await bill.getByRole("link",{name:"View invoice",exact:true}).click();
  await expect(flow.desk.getByText("Balance due",{exact:true})).toBeVisible();
}

async function openSettings(browser:Browser,flow:Fixture,slug:string){
  const page=await browser.newPage({viewport:{width:1440,height:1000}});
  await login(page,"owner@"+slug+".clinicos.test");
  await page.goto(flow.base+"/settings");
  return page;
}

async function addQuestion(page:Page,label:string,{choices,required=false}:{choices?:string;required?:boolean}={}){
  const editor=page.getByRole("region",{name:"Consultation form template"});
  await editor.getByRole("button",{name:"Add question"}).click();
  await editor.getByLabel("Question label",{exact:true}).fill(label);
  if(choices){
    await editor.getByRole("combobox",{name:"Answer type"}).selectOption("select");
    await editor.getByLabel("Choices (one per line)").fill(choices);
  }
  if(required)await editor.getByRole("checkbox",{name:"Required before signing"}).check();
  await editor.getByRole("button",{name:"Publish template"}).click();
  await expect(editor.getByRole("status",{name:"Template update"})).toContainText("Version 2 published");
  return editor;
}

function recallPanel(page:Page,title:string){
  return page.getByRole("article",{name:title}).getByRole("group",{name:"Automatic recall",exact:true});
}

async function consentRecall(page:Page,title:string){
  const recall=recallPanel(page,title);
  await recall.getByText("Record recall consent",{exact:true}).click();
  await recall.getByRole("checkbox",{name:"Patient or guardian agreed to receive a recall SMS for this plan."}).check();
  await recall.getByRole("button",{name:"Save recall consent"}).click();
  await expect(recall.getByText("Awaiting completion",{exact:true})).toBeVisible();
}

async function proveDelivery(flow:Fixture,title:string,clinic:string,shot:string){
  const {doctor}=flow;
  const plan=doctor.getByRole("article",{name:title});
  const panel=recallPanel(doctor,title);
  await expect(panel.getByText("Scheduled",{exact:true})).toBeVisible();
  await plan.screenshot({path:phase3+shot+"-scheduled.png"});
  const fixtureLog=process.env.CLINICOS_TEST_SMS_LOG!;
  expect(new URL(process.env.CLINICOS_DATABASE_URL!).pathname).toMatch(/^\/clinicos_e2e_[a-f0-9]+$/);
  expect(fixtureLog).toBeTruthy();
  const {withScope}=await import("../packages/db/src/index");
  const id=await withScope({clinicId:flow.clinicId},async tx=>{
    const [row]=await tx.$queryRaw<{id:string;available:Date}[]>`SELECT o.id,o.available_at AS available FROM outbox_events o
      JOIN treatment_recalls r ON r.clinic_id=o.clinic_id AND r.outbox_id=o.id
      JOIN treatment_plans p ON p.clinic_id=r.clinic_id AND p.id=r.plan_id
      WHERE o.clinic_id=app_clinic() AND p.title=${title} AND o.type='treatment.recall'`;
    expect(row.available.getTime()).toBeGreaterThan(Date.now());
    await tx.$executeRaw`UPDATE outbox_events SET available_at=now() WHERE clinic_id=app_clinic() AND id=${row.id}::uuid`;
    return row.id;
  });
  await expect.poll(async()=>{
    const lines=(await readFile(fixtureLog,"utf8").catch(()=>"")).trim().split("\n").filter(Boolean);
    return lines.map(line=>JSON.parse(line) as {id:string;phone:string;body:string}).filter(message=>message.id===id);
  }).toEqual([{id,phone:flow.phone,body:"A reminder from "+clinic+". Please contact the clinic to arrange your next visit."}]);
  await expect.poll(async()=>withScope({clinicId:flow.clinicId},async tx=>{
    const [delivery]=await tx.$queryRaw<{status:string}[]>`SELECT status FROM messages WHERE clinic_id=app_clinic() AND event_id=${id}::uuid`;
    return delivery?.status;
  })).toBe("sent");
  await doctor.reload();
  await expect(panel.getByText("Sent",{exact:true})).toBeVisible();
  await panel.screenshot({path:phase3+shot+"-sent.png"});
}

test("Dental charts a tooth, accepts a treatment plan, schedules a sitting and bills it",async({browser})=>{
  const flow=await fixture(browser,"brightsmile","Dental Test","+12025550124");
  const {doctor}=flow;
  const owner=await openSettings(browser,flow,"brightsmile");
  const template=await addQuestion(owner,"Bite review notes");
  await template.screenshot({path:phase3+"01-dental-template.png"});
  await checkIn(flow,"Dental consultation");
  await expect(doctor.getByRole("heading",{name:"Dental consultation",exact:true})).toBeVisible();
  const chart=doctor.getByRole("group",{name:"Tooth chart (FDI)"});
  for(const width of [1440,390]){
    await doctor.setViewportSize({width,height:1000});
    await expect(chart.getByRole("button")).toHaveCount(52);
    const overflowing=await chart.locator(".tooth-arches").evaluate(arches=>{
      const {left,right}=arches.getBoundingClientRect();
      return [...arches.querySelectorAll("button")].filter(button=>{
        const bounds=button.getBoundingClientRect();
        return bounds.left<left-1||bounds.right>right+1;
      }).map(button=>button.textContent);
    });
    expect(overflowing,`Teeth outside the chart at ${width}px`).toEqual([]);
  }
  await doctor.setViewportSize({width:1440,height:1000});
  await chart.getByRole("button",{name:"Tooth 36",exact:true}).click();
  await chart.getByRole("combobox",{name:"Finding for tooth 36"}).selectOption("Filling");
  await expect(chart.getByText("Tooth 36 · Filling",{exact:true})).toBeVisible();
  await chart.screenshot({path:proof+"01-dental-tooth-chart.png"});
  await doctor.getByLabel("Bite review notes",{exact:true}).fill("Fictional assessment note.");
  await doctor.getByRole("button",{name:"Save draft"}).click();
  await expect(doctor.getByRole("status",{name:"Consultation update"})).toHaveText("Draft saved.");
  await template.getByLabel("Question label",{exact:true}).fill("Bite review at this visit");
  await template.getByRole("button",{name:"Publish template"}).click();
  await expect(template.getByRole("status",{name:"Template update"})).toContainText("Version 3 published");
  await doctor.reload();
  await expect(doctor.getByLabel("Bite review notes",{exact:true})).toHaveValue("Fictional assessment note.");
  await sign(doctor,"Training dental consultation.");
  await expect(doctor.getByText("Tooth 36 · Filling",{exact:true})).toBeVisible();
  await expect(doctor.getByText("Fictional assessment note.",{exact:true})).toBeVisible();

  const panel=doctor.getByRole("region",{name:"Treatment plans"});
  await panel.getByText("New treatment plan",{exact:true}).click();
  await panel.getByLabel("Plan title").fill("Dental restoration plan");
  await panel.getByRole("combobox",{name:"Treatment service"}).selectOption({label:"Restoration sitting"});
  await panel.getByRole("combobox",{name:"Tooth (FDI)"}).selectOption("36");
  await panel.getByRole("checkbox",{name:"Occlusal"}).check();
  await panel.getByLabel("Sittings planned").fill("2");
  await panel.getByRole("button",{name:"Propose plan",exact:true}).click();
  const plan=await acceptPlan(doctor,"Dental restoration plan");
  await consentRecall(doctor,"Dental restoration plan");
  await expect(plan.getByText("Tooth 36 · Occlusal",{exact:true})).toBeVisible();
  await schedule(doctor,"Dental restoration plan","Sitting");
  await checkIn(flow,"Restoration sitting");
  await expect(doctor.getByLabel("Bite review at this visit",{exact:true})).toBeVisible();
  const priorChart=doctor.getByRole("complementary",{name:"Previous visits"});
  await priorChart.getByText("Recorded findings",{exact:true}).click({timeout:5000});
  await expect(priorChart.getByText("Tooth 36 · Filling",{exact:true})).toBeVisible();
  await doctor.screenshot({path:proof+"08-dental-previous-chart.png",fullPage:true});
  await doctor.getByRole("button",{name:"Tooth 36",exact:true}).click();
  await expect(doctor.getByRole("combobox",{name:"Finding for tooth 36"})).toHaveValue("");
  await sign(doctor,"Training restoration sitting.");
  const treatment=doctor.getByRole("article",{name:"Dental restoration plan"});
  await expect(treatment.getByText("1 of 2 completed",{exact:true})).toBeVisible();
  await expect(recallPanel(doctor,"Dental restoration plan").getByText("Awaiting completion",{exact:true})).toBeVisible();
  await treatment.screenshot({path:proof+"02-dental-sitting-progress.png"});
  await payment(flow,"Restoration sitting","₹1,200.00");
  await flow.desk.screenshot({path:proof+"03-dental-paid-invoice.png",fullPage:true});
  await schedule(doctor,"Dental restoration plan","Sitting");
  await checkIn(flow,"Restoration sitting");
  await sign(doctor,"Training final restoration sitting.");
  await proveDelivery(flow,"Dental restoration plan","BrightSmile Dental","02-dental-recall");
});

test("Physio records progress, bills a package once and draws down each covered session",async({browser})=>{
  const flow=await fixture(browser,"activelife","Physio Test","+12025550126");
  const {doctor,desk}=flow;
  const owner=await openSettings(browser,flow,"activelife");
  const template=await addQuestion(owner,"Exercise confidence",{choices:"Confident\nNeeds a review"});
  await template.screenshot({path:phase3+"03-physio-template.png"});
  const rule=owner.getByRole("region",{name:"Automatic recall reminders"});
  await rule.getByLabel("Interval after completion").fill("21");
  await rule.getByRole("button",{name:"Save recall rule"}).click();
  await expect(rule.getByRole("status",{name:"Recall rule update"})).toHaveText("Recall rule saved.");
  await rule.screenshot({path:phase3+"04-physio-recall-rule.png"});
  await checkIn(flow,"Physiotherapy assessment");
  await expect(doctor.getByRole("heading",{name:"Physiotherapy assessment",exact:true})).toBeVisible();
  await doctor.getByRole("combobox",{name:"Body region",exact:true}).selectOption("knee");
  await doctor.getByLabel("Pain score (0–10)",{exact:true}).fill("6");
  await doctor.getByLabel("Range of motion and strength").fill("Synthetic initial measurements.");
  await doctor.getByLabel("Functional goals").fill("Training goal for follow-up sessions.");
  await doctor.getByRole("combobox",{name:"Exercise confidence",exact:true}).selectOption("Needs a review");
  await doctor.screenshot({path:"output/clinicos-stitch/13-physio-assessment-desktop.png"});
  await doctor.getByRole("region",{name:"Clinical notes and diagnosis"}).screenshot({path:proof+"04-physio-assessment.png"});
  await sign(doctor,"Training physiotherapy assessment.");
  await expect(doctor.getByText("Needs a review",{exact:true})).toBeVisible();

  const panel=doctor.getByRole("region",{name:"Rehab plans"});
  await panel.getByText("New rehab plan",{exact:true}).click();
  await panel.getByLabel("Plan title").fill("Knee rehabilitation plan");
  await panel.getByRole("combobox",{name:"Treatment service"}).selectOption({label:"Rehabilitation session"});
  await panel.getByRole("combobox",{name:"Body region"}).selectOption("knee");
  await panel.getByRole("combobox",{name:"Side"}).selectOption("left");
  await panel.getByRole("checkbox",{name:"Ten-session rehab package (10 sessions)"}).check();
  await panel.getByLabel("Agreed package price (INR)").fill("6500");
  await panel.getByRole("button",{name:"Propose plan",exact:true}).click();
  await acceptPlan(doctor,"Knee rehabilitation plan");
  await consentRecall(doctor,"Knee rehabilitation plan");
  await schedule(doctor,"Knee rehabilitation plan","Session");

  await checkIn(flow,"Rehabilitation session");
  const priorAssessment=doctor.getByRole("complementary",{name:"Previous visits"});
  await priorAssessment.getByText("Recorded findings",{exact:true}).click({timeout:5000});
  await expect(priorAssessment.getByText("Synthetic initial measurements.",{exact:true})).toBeVisible();
  await expect(priorAssessment.getByText("Training goal for follow-up sessions.",{exact:true})).toBeVisible();
  await expect(doctor.getByLabel("Pain score (0–10)",{exact:true})).toHaveValue("");
  await doctor.getByLabel("Pain score (0–10)",{exact:true}).fill("5");
  await doctor.screenshot({path:proof+"09-physio-assessment-comparison.png",fullPage:true});
  await doctor.getByLabel("Session and home exercise notes").fill("Synthetic notes for the first session.");
  await sign(doctor,"Training rehab session one.");
  const balance=doctor.getByRole("article",{name:"Knee rehabilitation plan"});
  await expect(balance.getByText("9 of 10 sessions remaining",{exact:true})).toBeVisible();
  await expect(balance.getByText("Payment pending",{exact:true})).toBeVisible();
  await schedule(doctor,"Knee rehabilitation plan","Session");
  await checkIn(flow,"Rehabilitation session");
  await doctor.getByLabel("Pain score (0–10)",{exact:true}).fill("3");
  await doctor.getByLabel("Session and home exercise notes").fill("Synthetic notes for the second session.");
  await doctor.getByLabel("Chief complaint",{exact:true}).fill("Training rehab session two.");
  await doctor.getByLabel("Primary diagnosis",{exact:true}).fill("Synthetic assessment for workflow verification");
  await doctor.getByRole("button",{name:"Sign & send to billing"}).click();
  await expect(doctor.getByRole("alert",{name:"Consultation update"})).toContainText("Settle the package invoice");
  await expect(balance.getByText("9 of 10 sessions remaining",{exact:true})).toBeVisible();
  await payment(flow,"Ten-session rehab package","₹6,500.00");
  await desk.screenshot({path:proof+"05-physio-package-paid.png",fullPage:true});
  await doctor.getByRole("button",{name:"Sign & send to billing"}).click();
  await expect(doctor.getByText("Signed",{exact:true})).toBeVisible();
  await expect(balance.getByText("Package paid",{exact:true})).toBeVisible();
  await expect(balance.getByText("8 of 10 sessions remaining",{exact:true})).toBeVisible();
  await expect(balance.getByText("2 of 10 completed",{exact:true})).toBeVisible();
  await expect(recallPanel(doctor,"Knee rehabilitation plan").getByText("Awaiting completion",{exact:true})).toBeVisible();
  await balance.screenshot({path:proof+"06-physio-session-balance.png"});

  await desk.goto(flow.base+"/billing");
  const covered=desk.getByRole("row").filter({hasText:flow.patient}).filter({hasText:"Rehabilitation session - covered by Ten-session rehab package"});
  await expect(covered.getByText("Covered by package",{exact:true})).toBeVisible();
  const purchase=desk.getByRole("row").filter({hasText:flow.patient}).filter({hasText:"Ten-session rehab package"}).filter({has:desk.getByText("Paid",{exact:true})});
  await expect(purchase).toHaveCount(1);
  await covered.getByRole("link",{name:"View invoice",exact:true}).click();
  await expect(desk.getByText("Balance due",{exact:true})).toBeVisible();
  await desk.screenshot({path:proof+"07-physio-covered-invoice.png",fullPage:true});

  const sameVisit=new URL(doctor.url()).pathname.split("/").at(-1)!;
  const doc=await import("../packages/core/src/index");
  const auth=await doc.signInAccount({email:"doctor@activelife.clinicos.test",password});
  const actor=(await doc.accountForSession(auth?.sessionId))!;
  await Promise.all([doc.completeConsultation(actor,flow.clinicId,{appointmentId:sameVisit}),doc.completeConsultation(actor,flow.clinicId,{appointmentId:sameVisit})]);
  const saved=await doc.getConsultation(actor,flow.clinicId,sameVisit);
  expect(saved.treatment?.plans[0].items[0].used).toBe(2);
  const otherAuth=await doc.signInAccount({email:"doctor@brightsmile.clinicos.test",password});
  const other=(await doc.accountForSession(otherAuth?.sessionId))!;
  await expect(doc.getConsultation(other,flow.clinicId,sameVisit)).rejects.toMatchObject({status:403});
  await expect(doc.publishForm(actor,flow.clinicId,{version:2,schema:{hidden:[],custom:[]}})).rejects.toMatchObject({status:403});
  await expect(doc.formSettings(flow.owner!, (await doc.listMemberships(other))[0].id)).rejects.toMatchObject({status:403});

  const packageRecall=recallPanel(doctor,"Knee rehabilitation plan");
  await packageRecall.getByRole("button",{name:"Stop recall"}).click();
  await expect(packageRecall.getByText("Cancelled",{exact:true})).toBeVisible();
  await panel.getByText("New rehab plan",{exact:true}).click();
  await panel.getByLabel("Plan title").fill("Shoulder review plan");
  await panel.getByRole("combobox",{name:"Treatment service"}).selectOption({label:"Manual therapy session"});
  await panel.getByRole("combobox",{name:"Body region"}).selectOption("shoulder");
  await panel.getByRole("combobox",{name:"Side"}).selectOption("right");
  await panel.getByRole("button",{name:"Propose plan",exact:true}).click();
  await acceptPlan(doctor,"Shoulder review plan");
  await consentRecall(doctor,"Shoulder review plan");
  await schedule(doctor,"Shoulder review plan","Session");
  await checkIn(flow,"Manual therapy session");
  await sign(doctor,"Training completed shoulder plan.");
  await proveDelivery(flow,"Shoulder review plan","ActiveLife Physio","05-physio-recall");
});

