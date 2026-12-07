import { NextResponse } from "next/server";
import { acceptTreatmentPlan,bookTreatment,createTreatmentPlan,treatmentSlots } from "@clinicos/core";
import {changeRecallConsent,publishForm,saveRecallRule} from "@clinicos/core";
import {activatePlatformOwner} from "@clinicos/core";
import {closeClinicCheckout} from "@clinicos/core";
import {beginDomainClaim,changeDomain,publishWebsite,restoreWebsiteDraft,saveWebsiteDraft,verifyDomainClaim} from "@clinicos/core";
import {addInventoryItem,adjustStock,bookLead,captureLead,changeWhatsAppConsent,enableWhatsAppTemplate,receiveStock,saveWhatsAppTemplate,syncWhatsAppTemplate,updateLead} from "@clinicos/core";
import { ZodError,z } from "zod";
import { availableSlots, bookExistingPatient, bookStaff, bookWebsite, cancelFollowUp, ClinicError, completeConsultation, createInvestigation, provisionClinic, recordPayment, registerPatient, requestPhoneCode, rescheduleAppointment, resolveHost, saveConsultation, saveSettings, saveVitals, updateAppointment, updateInvestigation } from "@clinicos/core";
import { currentActor } from "../../../lib/session";
import { classifyHost, hostname } from "../../../lib/hosts";

const envelope=z.object({action:z.string().max(35),clinicId:z.uuid().optional(),data:z.unknown()});
export async function POST(request:Request) {
  const host=request.headers.get("host");
  const origin=request.headers.get("origin");
  if (!origin || URL.parse(origin)?.host!==host) return NextResponse.json({error:"Request origin is unavailable."},{status:403});
  if (!request.headers.get("content-type")?.startsWith("application/json")) return NextResponse.json({error:"Send JSON data."},{status:415});
  try {
    const raw=await request.text();
    if(raw.length>32000) throw new ClinicError(413,"This request is too large.");
    const {action,clinicId,data}=envelope.parse(JSON.parse(raw));
    const surface=classifyHost(host);
    if(surface==="platform"&&action==="owner.activate"){
      if(!await activatePlatformOwner(data)) throw new ClinicError(403,"This activation code is invalid, expired, or already used.");
      return NextResponse.json({activated:true},{status:201});
    }
    if(surface==="site"){
      const clinic=await resolveHost(hostname(host));
      if(!clinic) throw new ClinicError(404,"Clinic unavailable.");
      if(action==="slots") return NextResponse.json(await availableSlots(clinic,null,undefined,data));
      if(action==="otp") return NextResponse.json(await requestPhoneCode(clinic,data));
      if(action==="book") return NextResponse.json(await bookWebsite(clinic,data),{status:201});
      if(action==="lead.capture") return NextResponse.json(await captureLead(clinic,data),{status:201});
      throw new ClinicError(404,"Action unavailable.");
    }
    const actor=await currentActor();
    if(!actor) throw new ClinicError(401,"Sign in to continue.");
    if(surface==="platform"&&action==="provision") return NextResponse.json(await provisionClinic(actor,data),{status:201});
    if(surface!=="workspace"||!clinicId) throw new ClinicError(404,"Action unavailable.");
    switch(action){
      case "slots": return NextResponse.json(await availableSlots(null,actor,clinicId,data));
      case "book": return NextResponse.json(await bookStaff(actor,clinicId,data),{status:201});
      case "book.patient": return NextResponse.json(await bookExistingPatient(actor,clinicId,data),{status:201});
      case "lead.book": return NextResponse.json(await bookLead(actor,clinicId,data),{status:201});
      case "lead.update": return NextResponse.json(await updateLead(actor,clinicId,data));
      case "inventory.item": return NextResponse.json(await addInventoryItem(actor,clinicId,data),{status:201});
      case "inventory.receive": return NextResponse.json(await receiveStock(actor,clinicId,data),{status:201});
      case "inventory.move": return NextResponse.json(await adjustStock(actor,clinicId,data),{status:201});
      case "whatsapp.save": return NextResponse.json(await saveWhatsAppTemplate(actor,clinicId,data));
      case "whatsapp.sync": return NextResponse.json(await syncWhatsAppTemplate(actor,clinicId,data));
      case "whatsapp.enable": return NextResponse.json(await enableWhatsAppTemplate(actor,clinicId,data));
      case "whatsapp.consent": return NextResponse.json(await changeWhatsAppConsent(actor,clinicId,data));
      case "reschedule": return NextResponse.json(await rescheduleAppointment(actor,clinicId,data));
      case "patient": return NextResponse.json(await registerPatient(actor,clinicId,data),{status:201});
      case "settings": return NextResponse.json(await saveSettings(actor,clinicId,data));
      case "website.draft": return NextResponse.json(await saveWebsiteDraft(actor,clinicId,data));
      case "website.publish": return NextResponse.json(await publishWebsite(actor,clinicId,data));
      case "website.restore": return NextResponse.json(await restoreWebsiteDraft(actor,clinicId,data));
      case "website.domain.add": return NextResponse.json(await beginDomainClaim(actor,clinicId,data),{status:201});
      case "website.domain.verify": return NextResponse.json(await verifyDomainClaim(actor,clinicId,data));
      case "website.domain.change": return NextResponse.json(await changeDomain(actor,clinicId,data));
      case "form.publish": return NextResponse.json(await publishForm(actor,clinicId,data),{status:201});
      case "recall.rule": return NextResponse.json(await saveRecallRule(actor,clinicId,data));
      case "recall.consent": return NextResponse.json(await changeRecallConsent(actor,clinicId,data));
      case "status": return NextResponse.json(await updateAppointment(actor,clinicId,data));
      case "consultation.vitals": return NextResponse.json(await saveVitals(actor,clinicId,data));
      case "consultation.save": return NextResponse.json(await saveConsultation(actor,clinicId,data));
      case "consultation.complete": return NextResponse.json(await completeConsultation(actor,clinicId,data));
      case "consultation.order.create": return NextResponse.json(await createInvestigation(actor,clinicId,data),{status:201});
      case "consultation.order.update": return NextResponse.json(await updateInvestigation(actor,clinicId,data));
      case "consultation.reminder.cancel": return NextResponse.json(await cancelFollowUp(actor,clinicId,data));
      case "treatment.propose": return NextResponse.json(await createTreatmentPlan(actor,clinicId,data),{status:201});
      case "treatment.accept": return NextResponse.json(await acceptTreatmentPlan(actor,clinicId,data));
      case "treatment.slots": return NextResponse.json(await treatmentSlots(actor,clinicId,data));
      case "treatment.book": return NextResponse.json(await bookTreatment(actor,clinicId,data),{status:201});
      case "payment": return NextResponse.json(await recordPayment(actor,clinicId,data),{status:201});
      case "billing.checkout.close": return NextResponse.json(await closeClinicCheckout(actor,clinicId,data));
      default: throw new ClinicError(404,"Action unavailable.");
    }
  } catch(error) {
    if(error instanceof ClinicError) return NextResponse.json({error:error.message},{status:error.status});
    if(error instanceof ZodError) {
      const issue=error.issues[0];
      const field=String(issue.path.at(-1)??"");
      return NextResponse.json({error:(field?field.replace(/([A-Z])/g," $1")+": ":"")+issue.message},{status:400});
    }
    if(error instanceof SyntaxError) return NextResponse.json({error:"Check the request data."},{status:400});
    const dbCode=(error as {meta?:{code?:string}} | null)?.meta?.code;
    if(dbCode==="23P01") return NextResponse.json({error:"That time is unavailable. Select a new time."},{status:409});
    if(dbCode==="23505") return NextResponse.json({error:"A record with those details already exists."},{status:409});
    if(dbCode==="23503") return NextResponse.json({error:"A selected record is unavailable."},{status:400});
    console.error("Clinic request failed",error instanceof Error?error.name:"Unknown error",dbCode??"");
    return NextResponse.json({error:"The action could not be completed. Try again."},{status:500});
  }
}

