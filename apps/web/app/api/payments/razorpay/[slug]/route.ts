import {ClinicError,processPaymentWebhook} from "@clinicos/core";
import {ZodError} from "zod";
import {classifyHost} from "../../../../../lib/hosts";
import {resolvePortalClinic} from "../../../../../lib/portal";

export async function POST(request:Request,{params}:{params:Promise<{slug:string}>}){
  if(classifyHost(request.headers.get("host"))!=="workspace")return new Response(null,{status:404});
  const signature=request.headers.get("x-razorpay-signature");
  if(!signature||!/^[a-f0-9]{64}$/i.test(signature))return new Response(null,{status:403});
  const clinic=await resolvePortalClinic((await params).slug);
  if(!clinic)return new Response(null,{status:404});
  const reader=request.body?.getReader();
  if(!reader)return new Response(null,{status:400});
  try{
    const chunks:Uint8Array[]=[];
    let bytes=0;
    for(;;){
      const {done,value}=await reader.read();
      if(done)break;
      bytes+=value.length;
      if(bytes>128000){await reader.cancel();return new Response(null,{status:413});}
      chunks.push(value);
    }
    await processPaymentWebhook(clinic,Buffer.concat(chunks,bytes),signature);
    return new Response(null,{status:204});
  }catch(error){
    if(error instanceof ClinicError)return new Response(null,{status:error.status});
    if(error instanceof SyntaxError||error instanceof ZodError)return new Response(null,{status:400});
    console.error("Payment webhook processing failed",error instanceof Error?error.name:"Unknown error");
    return new Response(null,{status:500});
  }
}
