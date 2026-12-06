import {describe,expect,it} from "vitest";
import {sessionCharge} from "../packages/core/src/treatment-charge";
import {packs} from "../packages/packs/src/index";

describe("treatment billing",()=>{
  it("bills a dental sitting at the accepted rate",()=>{
    expect(sessionCharge({name:"Restoration",price:125000,tax:0,offer:null,balance:null})).toEqual({description:"Restoration",price:125000,tax:0});
  });
  it("charges a package once and covers subsequent sessions after payment",()=>{
    const item={name:"Rehab session",price:80000,tax:0,offer:{name:"Ten-session rehab",price:650000,sessions:10}};
    expect(sessionCharge({...item,balance:null})).toEqual({description:"Ten-session rehab",price:650000,tax:0});
    expect(()=>sessionCharge({...item,balance:{paid:false,active:true,used:1,total:10}})).toThrow();
    expect(sessionCharge({...item,balance:{paid:true,active:true,used:1,total:10}})).toEqual({description:"Rehab session - covered by Ten-session rehab",price:0,tax:0});
    expect(()=>sessionCharge({...item,balance:{paid:true,active:false,used:1,total:10}})).toThrow();
    expect(()=>sessionCharge({...item,balance:{paid:true,active:true,used:10,total:10}})).toThrow();
  });
});

describe("specialty configuration",()=>{
  it("offers dental tooth and physio region targets without General treatment planning",()=>{
    expect(packs.dental.treatment?.targets.some(target=>target.value==="36")).toBe(true);
    expect(packs.physio.treatment?.targets.some(target=>target.value==="knee")).toBe(true);
    expect(packs.general.treatment).toBeNull();
  });
  it("limits previous-visit findings to defined comparison fields for each pack",()=>{
    expect(packs.dental.treatment.referenceFields).toEqual(["odontogram"]);
    expect(packs.physio.treatment.referenceFields).toEqual(["pain","rom","goals"]);
    for(const pack of [packs.dental,packs.physio]){
      expect(pack.consultation.fields.map(field=>field.key)).toEqual(expect.arrayContaining([...pack.treatment.referenceFields]));
    }
  });
});

