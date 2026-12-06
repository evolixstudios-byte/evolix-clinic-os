import { withScope, type Transaction } from "@clinicos/db";
import { z } from "zod";
import type { Permission, Role } from "./domain";

export class ClinicError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

export function check(condition: unknown, status: number, message: string): asserts condition {
  if (!condition) throw new ClinicError(status, message);
}

export type Actor = { id: string; name: string; email: string; platformRole: string | null };
export type Member = { clinicId: string; membershipId: string; role: Role; permissions: Permission[]; branchIds: string[] };
export const notFound = "The requested record is unavailable.";

export const log = (tx: Transaction, clinicId: string, userId: string | null, action: string, entity: string, entityId: string | null, diff: unknown = {}) =>
  tx.$executeRaw`INSERT INTO audit_logs(clinic_id,user_id,action,entity_type,entity_id,diff) VALUES (${clinicId}::uuid,${userId}::uuid,${action},${entity},${entityId}::uuid,${JSON.stringify(diff)}::jsonb)`;

export const event = (tx: Transaction, clinicId: string, type: string, payload: unknown, availableAt = new Date()) =>
  tx.$executeRaw`INSERT INTO outbox_events(clinic_id,type,payload,available_at) VALUES (${clinicId}::uuid,${type},${JSON.stringify(payload)}::jsonb,${availableAt})`;

export async function clinicAction<T>(actor: Actor, clinicId: string, permission: Permission | null, work: (tx: Transaction, member: Member) => Promise<T>) {
  z.uuid().parse(clinicId);
  return withScope({ clinicId, userId: actor.id }, async (tx) => {
    const [member] = await tx.$queryRaw<Member[]>`SELECT m.id AS "membershipId",m.clinic_id AS "clinicId",m.role_key AS role,r.permissions,m.branch_ids AS "branchIds"
      FROM memberships m JOIN roles r ON r.clinic_id=m.clinic_id AND r.key=m.role_key
      JOIN clinics c ON c.id=m.clinic_id WHERE m.clinic_id=${clinicId}::uuid AND m.user_id=${actor.id}::uuid AND m.active AND c.status<>'suspended'`;
    check(member && (!permission || member.permissions.includes(permission)), 403, "You do not have access to this workspace action.");
    return work(tx, member);
  });
}

export function checkBranch(member: Member, branchId: string) {
  check(member.branchIds.length===0 || member.branchIds.includes(branchId), 403, "You do not have access to this branch.");
}

