import {describe,expect,it} from "vitest";
import {stockAfterMove} from "../packages/core/src/inventory";
import {csvCell,reportingWindow} from "../packages/core/src/reports";
import {checkWhatsAppVariables} from "../packages/core/src/whatsapp";

describe("clinic operation rules",()=>{
  it("keeps batch stock non-negative and prevents expired clinical use",()=>{
    expect(stockAfterMove(24,-20,"used",false)).toBe(4);
    expect(()=>stockAfterMove(4,-5,"used",false)).toThrow();
    expect(()=>stockAfterMove(4,-1,"used",true)).toThrow();
    expect(stockAfterMove(4,-1,"waste",true)).toBe(3);
    expect(()=>stockAfterMove(4,1,"waste",false)).toThrow();
  });
  it("uses local day boundaries across daylight saving changes",()=>{
    const window=reportingWindow("2026-03-08","2026-03-08","America/New_York");
    expect((window.until.getTime()-window.start.getTime())/3600000).toBe(23);
    expect(window.calendar).toEqual(["2026-03-08"]);
    expect(()=>reportingWindow("2023-01-01","2026-01-01","Asia/Kolkata")).toThrow();
  });
  it("neutralizes formula-like report text",()=>{
    expect(csvCell(" =example")).toBe('"\' =example"');
    expect(csvCell('Clinic "East"')).toBe('"Clinic ""East"""');
    expect(csvCell(-7)).toBe('"-7"');
  });
  it("requires valid numbered WhatsApp placeholders in order",()=>{
    expect(()=>checkWhatsAppVariables("Visit {{1}} at {{2}}",["clinic","date"])).not.toThrow();
    expect(()=>checkWhatsAppVariables("Visit {{2}} at {{1}}",["clinic","date"])).toThrow();
    expect(()=>checkWhatsAppVariables("Visit {{1}} at {{3}}",["clinic","date"])).toThrow();
    expect(()=>checkWhatsAppVariables("Visit {{patient}}",[])).toThrow();
  });
});
