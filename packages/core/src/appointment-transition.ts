import type { Transaction } from "@clinicos/db";
import { event, log } from "./access";
import {queueWhatsApp} from "./whatsapp";

export async function transitionAppointment(tx: Transaction, clinicId: string, actorId: string, id: string, from: string, to: string) {
  await tx.$executeRaw`UPDATE appointments SET status=${to} WHERE clinic_id=app_clinic() AND id=${id}::uuid`;
  await tx.$executeRaw`INSERT INTO appointment_events(clinic_id,appointment_id,from_status,to_status,actor_id) VALUES(app_clinic(),${id}::uuid,${from},${to},${actorId}::uuid)`;
  await log(tx,clinicId,actorId,`appointment.${to}`,"appointment",id);
  await event(tx,clinicId,`appointment.${to}`,{appointmentId:id});
  if(to==="cancelled")await queueWhatsApp(tx,"appointment.cancelled",id,new Date());
}

