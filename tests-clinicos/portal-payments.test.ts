import {createHmac} from "node:crypto";
import {describe,expect,it} from "vitest";
import {verifyWebhook,checkoutUrl,verifyCapturedAmount} from "../packages/core/src/payment-provider";
import {portalTokenHash} from "../packages/core/src/portal-access";

describe("portal security",()=>{
  it("accepts only well-formed session tokens and hashes the stored token",()=>{
    const token="a".repeat(43);
    expect(portalTokenHash(token)).toMatch(/^[\da-f]{64}$/);
    expect(portalTokenHash(token)).not.toBe(token);
    expect(portalTokenHash("not-a-session")).toBeNull();
  });
  it("checks the HMAC over the unmodified webhook bytes",()=>{
    const secret="sample-signing-secret";
    const raw=Buffer.from('{"event":"payment_link.paid"}');
    const signature=createHmac("sha256",secret).update(raw).digest("hex");
    expect(verifyWebhook(raw,signature,secret)).toBe(true);
    expect(verifyWebhook(Buffer.concat([raw,Buffer.from(" ")]),signature,secret)).toBe(false);
    expect(verifyWebhook(raw,"ab",secret)).toBe(false);
  });
  it("validates the captured amount and currency independently from redirects",()=>{
    expect(verifyCapturedAmount({amount:60000,currency:"INR"},{amount:60000,currency:"INR",status:"captured"})).toBe(true);
    expect(verifyCapturedAmount({amount:60000,currency:"INR"},{amount:60001,currency:"INR",status:"captured"})).toBe(false);
    expect(verifyCapturedAmount({amount:60000,currency:"INR"},{amount:60000,currency:"INR",status:"authorized"})).toBe(false);
    expect(checkoutUrl("https://rzp.io/rzp/checkout",false)).toBe("https://rzp.io/rzp/checkout");
    expect(()=>checkoutUrl("https://rzp.io.invalid/checkout",false)).toThrow();
  });
});
