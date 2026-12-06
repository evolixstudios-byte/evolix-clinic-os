import { GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { check, ClinicError } from "./access";

let client:S3Client|undefined;
function storage() {
  const bucket=process.env.CLINICOS_S3_BUCKET?.trim();
  check(bucket,503,"Clinical attachment storage is unavailable.");
  const endpoint=process.env.CLINICOS_S3_ENDPOINT?.trim()||undefined;
  if(endpoint) {
    const url=new URL(endpoint);
    check(url.protocol==="https:" || (url.protocol==="http:" && ["localhost","127.0.0.1","[::1]"].includes(url.hostname)),503,"Clinical storage requires a secure endpoint.");
  }
  const accessKeyId=process.env.CLINICOS_S3_ACCESS_KEY_ID?.trim();
  const secretAccessKey=process.env.CLINICOS_S3_SECRET_ACCESS_KEY?.trim();
  check(Boolean(accessKeyId)===Boolean(secretAccessKey),503,"Clinical attachment storage credentials are incomplete.");
  client??=new S3Client({
    region:process.env.CLINICOS_S3_REGION||"us-east-1",
    endpoint,
    forcePathStyle:!!endpoint,
    credentials:accessKeyId&&secretAccessKey?{accessKeyId,secretAccessKey,sessionToken:process.env.CLINICOS_S3_SESSION_TOKEN||undefined}:undefined,
    requestChecksumCalculation:"WHEN_REQUIRED",
    responseChecksumValidation:"WHEN_REQUIRED",
    maxAttempts:2,
  });
  return {client,bucket};
}

export function usesS3() {
  return !!process.env.CLINICOS_S3_BUCKET?.trim();
}

export async function putClinicalObject(key:string,bytes:Buffer,mime:string) {
  const {client,bucket}=storage();
  try{
    await client.send(new PutObjectCommand({Bucket:bucket,Key:key,Body:bytes,ContentType:mime}),{abortSignal:AbortSignal.timeout(8000)});
  }catch{
    throw new ClinicError(503,"Clinical attachment storage is unavailable. Retry the upload.");
  }
}

export async function getClinicalObject(key:string,length:number) {
  const {client,bucket}=storage();
  try{
    const response=await client.send(new GetObjectCommand({Bucket:bucket,Key:key}),{abortSignal:AbortSignal.timeout(8000)});
    if(!response.Body || response.ContentLength!==length) {
      (response.Body as NodeJS.ReadableStream & {destroy?:()=>void}|undefined)?.destroy?.();
      throw new Error("Unexpected object length");
    }
    return await response.Body.transformToByteArray();
  }catch{
    throw new ClinicError(503,"Clinical attachment storage is unavailable. Try again.");
  }
}

