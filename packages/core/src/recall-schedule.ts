import {DateTime} from "luxon";
import {followUpSchedule} from "./follow-up-schedule";

export function recallSchedule(rule:{interval:number;unit:"days"|"months"},timezone:string,now=new Date()){
  const date=DateTime.fromJSDate(now,{zone:timezone}).plus({[rule.unit]:rule.interval}).toISODate()!;
  return {date,...followUpSchedule(date,timezone,now)};
}
