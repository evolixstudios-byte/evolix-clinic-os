import {createHash,randomBytes} from "node:crypto";
import {withScope,type HostClinic,type Transaction} from "@clinicos/db";
import {check,event,log} from "./access";
import {phoneVerification,verifyPhoneCode} from "./phone-verification";

export const portalSessionSeconds=8*60*60;
type PatientSession={phone:string;patientId:string|null;name:string|null};
export function portalTokenHash(token:string|undefined){
  return token&&/^[A-Za-z0-9_-]{43}$/.test(token)?createHash("sha256").update(token).digest("hex"):null;
}

export async function signInPatient(clinic:HostClinic,input:unknown){
  const data=phoneVerification.parse(input);
  const token=randomBytes(32).toString("base64url");
  const authenticated=await withScope({clinicId:clinic.id},async tx=>{
    if(!await verifyPhoneCode(tx,clinic.id,data,"portal"))return false;
    const [patient]=await tx.$queryRaw<{id:string}[]>`SELECT id FROM patients WHERE clinic_id=app_clinic() AND phone=${data.phone}`;
    await tx.$executeRaw`INSERT INTO patient_sessions(clinic_id,digest,phone,patient_id,expires_at)
      VALUES(app_clinic(),${portalTokenHash(token)},${data.phone},${patient?.id??null}::uuid,now()+${portalSessionSeconds}*interval '1 second')`;
    await log(tx,clinic.id,null,"portal.signed_in","patient",patient?.id??null);
    return true;
  });
  check(authenticated,400,"The verification code is incorrect or expired.");
  return token;
}

export async function signOutPatient(clinic:HostClinic,token:string|undefined){
  const digest=portalTokenHash(token);
  if(!digest)return;
  await withScope({clinicId:clinic.id},tx=>tx.$executeRaw`UPDATE patient_sessions SET revoked_at=now()
    WHERE clinic_id=app_clinic() AND digest=${digest} AND revoked_at IS NULL`);
}

export async function portalAction<T>(clinic:HostClinic,token:string|undefined,work:(tx:Transaction,session:PatientSession)=>Promise<T>,lock=false){
  const digest=portalTokenHash(token);
  check(digest,401,"Verify your mobile number to open your patient portal.");
  return withScope({clinicId:clinic.id},async tx=>{
    if(lock)await tx.$queryRaw`SELECT digest FROM patient_sessions WHERE clinic_id=app_clinic() AND digest=${digest} FOR UPDATE`;
    const [session]=await tx.$queryRaw<PatientSession[]>`SELECT s.phone,s.patient_id AS "patientId",
      nullif(concat_ws(' ',p.first_name,nullif(p.last_name,'')),'') AS name
      FROM patient_sessions s LEFT JOIN patients p ON p.clinic_id=s.clinic_id AND p.id=s.patient_id AND p.phone=s.phone
      WHERE s.clinic_id=app_clinic() AND s.digest=${digest} AND s.revoked_at IS NULL AND s.expires_at>now()
        AND (s.patient_id IS NULL OR p.id IS NOT NULL)`;
    check(session,401,"Verify your mobile number to open your patient portal.");
    return work(tx,session);
  });
}

export async function linkPortalPatient(tx:Transaction,clinicId:string,token:string|undefined,patientId:string){
  await tx.$executeRaw`UPDATE patient_sessions SET patient_id=${patientId}::uuid
    WHERE clinic_id=app_clinic() AND digest=${portalTokenHash(token)} AND patient_id IS NULL`;
  await event(tx,clinicId,"portal.patient_linked",{patientId});
}
