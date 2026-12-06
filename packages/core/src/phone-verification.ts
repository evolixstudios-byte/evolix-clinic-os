import {createHmac,randomInt,randomUUID,timingSafeEqual} from "node:crypto";
import {withScope,type HostClinic,type Transaction} from "@clinicos/db";
import {z} from "zod";
import {check,event} from "./access";

export const phone=z.string().trim().regex(/^\+[1-9]\d{9,14}$/,"Enter a number with its country code.");
export const phoneVerification=z.object({phone,challengeId:z.uuid(),code:z.string().regex(/^\d{6}$/,"Enter the six-digit code.")});
type Purpose="booking"|"portal";

function codeHash(clinicId:string,challengeId:string,telephone:string,code:string){
  const secret=process.env.CLINICOS_PHONE_SECRET;
  check(secret&&secret.length>=32,503,"Phone verification is not configured.");
  return createHmac("sha256",secret).update([clinicId,challengeId,telephone,code].join(":")).digest();
}

export async function requestPhoneCode(host:HostClinic,input:unknown,purpose:Purpose="booking"){
  const {phone:telephone}=z.object({phone}).parse(input);
  check(process.env.CLINICOS_SMS_RELAY_URL,503,"Text verification is currently unavailable. Please contact the clinic.");
  const code=randomInt(0,1000000).toString().padStart(6,"0");
  const id=randomUUID();
  return withScope({clinicId:host.id},async tx=>{
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${host.id+":phone-codes"},0))::text`;
    const [count]=await tx.$queryRaw<{hourly:number;minute:number;clinicRate:number}[]>`SELECT
      count(*) FILTER(WHERE phone=${telephone})::int AS hourly,
      count(*) FILTER(WHERE phone=${telephone} AND purpose=${purpose} AND created_at>now()-interval '60 seconds')::int AS minute,
      count(*) FILTER(WHERE created_at>now()-interval '10 minutes')::int AS "clinicRate"
      FROM phone_challenges WHERE clinic_id=app_clinic() AND created_at>now()-interval '1 hour'`;
    check(!count.minute&&count.hourly<5&&count.clinicRate<120,429,"Please wait before requesting another code.");
    await tx.$executeRaw`UPDATE phone_challenges SET consumed_at=now() WHERE clinic_id=app_clinic() AND phone=${telephone} AND purpose=${purpose} AND consumed_at IS NULL`;
    await tx.$executeRaw`INSERT INTO phone_challenges(id,clinic_id,phone,purpose,digest,expires_at)
      VALUES(${id}::uuid,app_clinic(),${telephone},${purpose},${codeHash(host.id,id,telephone,code).toString("hex")},now()+interval '10 minutes')`;
    await event(tx,host.id,"otp.requested",{phone:telephone,code,challengeId:id,purpose});
    return {challengeId:id};
  });
}

export async function verifyPhoneCode(tx:Transaction,clinicId:string,data:z.infer<typeof phoneVerification>,purpose:Purpose){
  const [record]=await tx.$queryRaw<{digest:string}[]>`UPDATE phone_challenges SET attempts=attempts+1
    WHERE clinic_id=app_clinic() AND id=${data.challengeId}::uuid AND phone=${data.phone} AND purpose=${purpose}
      AND expires_at>now() AND consumed_at IS NULL AND attempts<5 RETURNING digest`;
  if(!record||!timingSafeEqual(Buffer.from(record.digest,"hex"),codeHash(clinicId,data.challengeId,data.phone,data.code)))return false;
  await tx.$executeRaw`UPDATE phone_challenges SET consumed_at=now() WHERE clinic_id=app_clinic() AND id=${data.challengeId}::uuid`;
  return true;
}
