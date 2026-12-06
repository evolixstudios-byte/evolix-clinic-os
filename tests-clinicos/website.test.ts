import {describe,expect,it} from "vitest";
import {customDomain,hasOwnership,hasRouting,ownershipValue} from "../packages/core/src/website-domains";
import {publicationSchema,websiteSchema} from "../packages/core/src/website-schema";

describe("website drafts and publishing",()=>{
  const draft={theme:"modern-care",headline:"Clinic headline",intro:"Visit the clinic",hero:"/media/clinic-photo.webp",
    sections:[{type:"hero",visible:true}]};
  it("allows draft images while requiring a description for publication",()=>{
    expect(websiteSchema.safeParse(draft).success).toBe(true);
    expect(publicationSchema.safeParse(draft).success).toBe(false);
    expect(publicationSchema.safeParse({...draft,heroAlt:"Reception desk"}).success).toBe(true);
  });
  it("rejects executable and protocol-relative image URLs and repeated sections",()=>{
    expect(websiteSchema.safeParse({...draft,hero:"javascript:alert(1)"}).success).toBe(false);
    expect(websiteSchema.safeParse({...draft,hero:"//example.com/photo.png"}).success).toBe(false);
    expect(websiteSchema.safeParse({...draft,sections:[...draft.sections,...draft.sections]}).success).toBe(false);
  });
});

describe("custom domain proof",()=>{
  it("normalizes clinic hostnames and excludes URLs, IPs and platform names",()=>{
    expect(customDomain("WWW.Clinic-Medical.example.","evolix.example")).toBe("www.clinic-medical.example");
    for(const input of ["https://clinic.example","clinic.example/","127.0.0.1","www.evolix.example","clinic.localhost","clinic.example:443"]){
      expect(()=>customDomain(input,"evolix.example")).toThrow();
    }
  });
  it("rejoins TXT fragments and matches only the exact verification token",()=>{
    expect(hasOwnership([["unrelated"],["clinicos-verification=","ownership"]],"ownership")).toBe(true);
    expect(hasOwnership([[ownershipValue("ownership")+"extra"]],"ownership")).toBe(false);
  });
  it("checks the configured CNAME or each apex address",()=>{
    expect(hasRouting(["Sites.Evolix.example."],[],"sites.evolix.example",[])).toBe(true);
    expect(hasRouting(["sites.evolix.example.other.example"],[],"sites.evolix.example",[])).toBe(false);
    expect(hasRouting([], ["192.0.2.1","2001:0db8:0::1"],"sites.evolix.example",["192.0.2.1","2001:db8::1"])).toBe(true);
    expect(hasRouting([], ["192.0.2.1","192.0.2.2"],"sites.evolix.example",["192.0.2.1"])).toBe(false);
  });
});
