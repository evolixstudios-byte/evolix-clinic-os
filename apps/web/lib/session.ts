import { auth } from "../auth";
import { accountForSession } from "@clinicos/core";
import { redirect } from "next/navigation";

export async function currentActor() { return accountForSession((await auth())?.sessionId); }
export async function requireActor() {
  const actor=await currentActor();
  if(!actor) redirect("/sign-in");
  return actor;
}
