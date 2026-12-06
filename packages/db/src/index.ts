import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/client";
import type { Prisma } from "../generated/client";

export type Transaction = Prisma.TransactionClient;
const holder = globalThis as typeof globalThis & { clinicOsClient?: PrismaClient };

export function database() {
  const connectionString = process.env.CLINICOS_DATABASE_URL;
  if (!connectionString) throw new Error("CLINICOS_DATABASE_URL is required.");
  return holder.clinicOsClient ??= new PrismaClient({
    adapter: new PrismaPg({ connectionString, max: 8, options: "-c timezone=UTC" }),
  });
}

export async function withScope<T>(
  scope: { clinicId?: string; userId?: string },
  work: (database: Transaction) => Promise<T>,
): Promise<T> {
  return database().$transaction(async (tx) => {
    await tx.$queryRaw`SELECT set_config('app.clinic_id', ${scope.clinicId ?? ""}, true), set_config('app.user_id', ${scope.userId ?? ""}, true)`;
    return work(tx);
  });
}

export type HostClinic = { id: string; slug: string; name: string; host: string };

export async function resolveHost(host: string) {
  const [clinic] = await database().$queryRaw<HostClinic[]>`SELECT * FROM resolve_public_host(${host})`;
  return clinic ?? null;
}

