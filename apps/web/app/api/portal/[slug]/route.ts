import {NextRequest,NextResponse} from "next/server";
import {ZodError,z} from "zod";
import {availableSlots,bookPatientPortal,ClinicError,patientCheckout,portalSessionSeconds,requestPhoneCode,signInPatient,signOutPatient} from "@clinicos/core";
import {classifyHost,dashboardOrigin} from "../../../../lib/hosts";
import {portalCookie,resolvePortalClinic} from "../../../../lib/portal";
import {portalUrl} from "../../../../lib/hosts";

const response=(data:unknown,status=200)=>NextResponse.json(data,{status,headers:{"Cache-Control":"private, no-store","Referrer-Policy":"no-referrer"}});
const input=z.object({action:z.enum(["otp","verify","signout","slots","book","payment"]),data:z.unknown()});

export async function POST(request:NextRequest,{params}:{params:Promise<{slug:string}>}){
  const origin=new URL(dashboardOrigin());
  if(classifyHost(request.headers.get("host"))!=="workspace"||request.headers.get("origin")!==origin.origin)return response({error:"Request origin is unavailable."},403);
  const secure=origin.protocol==="https:";
  if(!secure&&!origin.hostname.endsWith(".localhost"))return response({error:"The patient portal requires HTTPS."},503);
  if(!request.headers.get("content-type")?.startsWith("application/json"))return response({error:"Send JSON data."},415);
  try{
    const {slug}=await params;
    const clinic=await resolvePortalClinic(slug);
    if(!clinic)return response({error:"Clinic unavailable."},404);
    const raw=await request.text();
    if(raw.length>8000)return response({error:"This request is too large."},413);
    const {action,data}=input.parse(JSON.parse(raw));
    const cookie=portalCookie(slug);
    const token=request.cookies.get(cookie)?.value;
    const cookieOptions={httpOnly:true,secure,sameSite:"lax" as const,path:"/"};
    switch(action){
      case "otp":return response(await requestPhoneCode(clinic,data,"portal"));
      case "verify":{
        const session=await signInPatient(clinic,data);
        const result=response({verified:true});
        result.cookies.set(cookie,session,{...cookieOptions,maxAge:portalSessionSeconds});
        return result;
      }
      case "signout":{
        await signOutPatient(clinic,token);
        const result=response({signedOut:true});
        result.cookies.set(cookie,"",{...cookieOptions,maxAge:0});
        return result;
      }
      case "slots":return response(await availableSlots(clinic,null,undefined,data));
      case "book":return response(await bookPatientPortal(clinic,token,data),201);
      case "payment":{
        const {invoiceId}=z.object({invoiceId:z.uuid()}).parse(data);
        const returnUrl=portalUrl(slug)+"/invoice/"+invoiceId+"?returned=1";
        return response(await patientCheckout(clinic,token,data,returnUrl));
      }
    }
  }catch(error){
    if(error instanceof ClinicError)return response({error:error.message},error.status);
    if(error instanceof ZodError)return response({error:error.issues[0].message},400);
    if(error instanceof SyntaxError)return response({error:"Check the request data."},400);
    if((error as {meta?:{code?:string}}|null)?.meta?.code==="23P01")return response({error:"That time is unavailable. Select a new time."},409);
    console.error("Patient portal action failed",error instanceof Error?error.name:"Unknown error",(error as {meta?:{code?:string}}|null)?.meta?.code??"");
    return response({error:"The action could not be completed. Try again."},500);
  }
}
