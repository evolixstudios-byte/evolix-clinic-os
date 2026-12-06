import {describe,expect,it} from "vitest";
import {clinicalFileLimit,validateClinicalFile} from "../packages/core/src/clinical-file-input";
import {followUpSchedule} from "../packages/core/src/follow-up-schedule";
import {signingDocument} from "../packages/core/src/clinical-schema";

describe("private clinical attachments",()=>{
  it("identifies supported file signatures and strips directory and control characters",()=>{
    const pdf=Buffer.from("%PDF-1.7\n% Synthetic");
    expect(validateClinicalFile("C:\\test\\note\r.pdf","application/pdf",pdf)).toMatchObject({name:"note.pdf",mime:"application/pdf"});
    expect(()=>validateClinicalFile("unsafe.pdf","application/pdf",Buffer.from("<html>"))).toThrow();
    expect(()=>validateClinicalFile("note.pdf","image/png",pdf)).toThrow();
    expect(()=>validateClinicalFile("note.html","application/pdf",pdf)).toThrow();
    expect(()=>validateClinicalFile("large.pdf","application/pdf",Buffer.alloc(clinicalFileLimit+1))).toThrow();
  });
});

describe("follow-up scheduling",()=>{
  it("uses the clinic's local date and the correct daylight-saving offset",()=>{
    const schedule=followUpSchedule("2027-03-14","America/New_York",new Date("2027-03-12T19:00:00Z"));
    expect(schedule.sendAt.toISOString()).toBe("2027-03-14T13:00:00.000Z");
    expect(schedule.expiresAt.toISOString()).toBe("2027-03-15T04:00:00.000Z");
  });
  it("sends a same-day reminder immediately when its scheduled time passed",()=>{
    const now=new Date("2026-12-04T12:00:00Z");
    expect(followUpSchedule("2026-12-04","Asia/Kolkata",now).sendAt).toEqual(now);
  });
  it("requires a date for an opted-in reminder",()=>{
    expect(signingDocument.safeParse({chiefComplaint:"Training complaint",primaryDiagnosis:"Training diagnosis",followUpSms:true}).success).toBe(false);
  });
});

