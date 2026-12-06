import { DateTime } from "luxon";

export function followUpSchedule(date:string,timezone:string,now=new Date()) {
  const day=DateTime.fromISO(date,{zone:timezone}).startOf("day");
  const scheduled=day.set({hour:9}).toJSDate();
  return {
    sendAt:scheduled>now?scheduled:now,
    expiresAt:day.plus({days:1}).toJSDate(),
  };
}

