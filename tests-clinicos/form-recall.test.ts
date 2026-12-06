import {describe,expect,it} from "vitest";
import {customFields,questionFields,validateObservations} from "../packages/core/src/form-schema";
import {recallSchedule} from "../packages/core/src/recall-schedule";

describe("clinic form versions",()=>{
  const field={key:"custom_readiness",kind:"select",label:"Readiness",required:true,options:["Ready","Discuss"]};
  it("checks answers against the published choices and requires them only at sign-off",()=>{
    const fields=questionFields(customFields.parse([field]));
    expect(()=>validateObservations(fields,{},false)).not.toThrow();
    expect(()=>validateObservations(fields,{},true)).toThrow("Readiness is required");
    expect(()=>validateObservations(fields,{[field.key]:"Other"},true)).toThrow("Readiness");
    expect(()=>validateObservations(fields,{[field.key]:"Ready"},true)).not.toThrow();
  });
  it("rejects duplicate field keys and invalid select options",()=>{
    expect(customFields.safeParse([field,field]).success).toBe(false);
    expect(customFields.safeParse([{...field,options:["Ready","ready"]}]).success).toBe(false);
  });
});

it("schedules calendar-month recalls at 9 AM in the clinic time zone",()=>{
  const schedule=recallSchedule({interval:6,unit:"months"},"Asia/Kolkata",new Date("2026-08-31T08:00:00Z"));
  expect(schedule.date).toBe("2027-02-28");
  expect(schedule.sendAt.toISOString()).toBe("2027-02-28T03:30:00.000Z");
  expect(schedule.expiresAt.toISOString()).toBe("2027-02-28T18:30:00.000Z");
});
