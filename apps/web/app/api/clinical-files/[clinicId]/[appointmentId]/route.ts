import {z} from "zod";
import {attachClinicalFile,clinicalFileLimit,ClinicError,readClinicalFile} from "@clinicos/core";
import {currentActor} from "../../../../../lib/session";
import {classifyHost} from "../../../../../lib/hosts";

type Context={params:Promise<{clinicId:string;appointmentId:string}>};
const ids=z.object({clinicId:z.uuid(),appointmentId:z.uuid()});
const requestLimit=clinicalFileLimit+16384;

function problem(error:unknown) {
  const status=error instanceof ClinicError?error.status:error instanceof z.ZodError?400:500;
  const message=error instanceof ClinicError?error.message:status===400?"Check the attachment details.":"The attachment could not be processed.";
  return Response.json({error:message},{status,headers:{"cache-control":"private, no-store"}});
}

async function boundedFormData(request:Request) {
  const type=request.headers.get("content-type");
  if(!type?.toLowerCase().startsWith("multipart/form-data;")) throw new ClinicError(415,"Send a multipart file upload.");
  const length=request.headers.get("content-length");
  if(length!==null&&Number(length)>requestLimit) throw new ClinicError(413,"Clinical attachments are limited to 5 MB.");
  const reader=request.body?.getReader();
  if(!reader) throw new ClinicError(400,"Choose a file to attach.");
  const chunks:Uint8Array[]=[];
  let total=0;
  try{
    while(true){
      const chunk=await reader.read();
      if(chunk.done)break;
      total+=chunk.value.byteLength;
      if(total>requestLimit){
        await reader.cancel();
        throw new ClinicError(413,"Clinical attachments are limited to 5 MB.");
      }
      chunks.push(chunk.value);
    }
  }finally{reader.releaseLock();}
  const body=new Uint8Array(total);
  let offset=0;
  for(const chunk of chunks){body.set(chunk,offset);offset+=chunk.byteLength;}
  try{return await new Response(body,{headers:{"content-type":type}}).formData();}
  catch{throw new ClinicError(400,"The file upload is malformed.");}
}

async function workspaceActor(request:Request) {
  if(classifyHost(request.headers.get("host"))!=="workspace")throw new ClinicError(404,"Attachment unavailable.");
  const actor=await currentActor();
  if(!actor)throw new ClinicError(401,"Sign in to continue.");
  return actor;
}

export async function POST(request:Request,{params}:Context) {
  try{
    const origin=request.headers.get("origin");
    let originHost:string|null=null;
    try{if(origin)originHost=new URL(origin).host;}catch{throw new ClinicError(403,"Request origin is unavailable.");}
    if(!originHost||originHost!==request.headers.get("host"))throw new ClinicError(403,"Request origin is unavailable.");
    const actor=await workspaceActor(request);
    const {clinicId,appointmentId}=ids.parse(await params);
    const form=await boundedFormData(request);
    const file=form.get("file");
    if(!(file instanceof File))throw new ClinicError(400,"Choose a file to attach.");
    const saved=await attachClinicalFile(actor,clinicId,{
      appointmentId,attachmentId:form.get("attachmentId"),label:form.get("label")??"",investigationId:form.get("investigationId")??"",
    },{name:file.name,type:file.type,bytes:new Uint8Array(await file.arrayBuffer())});
    return Response.json(saved,{status:201,headers:{"cache-control":"private, no-store"}});
  }catch(error){return problem(error);}
}

export async function GET(request:Request,{params}:Context) {
  try{
    const actor=await workspaceActor(request);
    const {clinicId,appointmentId}=ids.parse(await params);
    const id=z.uuid().parse(new URL(request.url).searchParams.get("attachment"));
    const file=await readClinicalFile(actor,clinicId,appointmentId,id);
    const fallback=file.name.replace(/[^a-zA-Z0-9._ -]/g,"_");
    const name=encodeURIComponent(file.name).replace(/['()*]/g,char=>"%"+char.charCodeAt(0).toString(16).toUpperCase());
    return new Response(new Uint8Array(file.bytes),{headers:{
      "content-type":file.mime,"content-length":String(file.bytes.length),"x-content-type-options":"nosniff",
      "content-disposition":`attachment; filename="${fallback}"; filename*=UTF-8''${name}`,
      "cache-control":"private, no-store","cross-origin-resource-policy":"same-origin",
    }});
  }catch(error){return problem(error);}
}

