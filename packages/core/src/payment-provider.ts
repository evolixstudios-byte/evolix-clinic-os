import {createHmac,timingSafeEqual} from "node:crypto";
import {z} from "zod";
import {check,ClinicError} from "./access";

const accountSchema=z.object({keyId:z.string().min(1),keySecret:z.string().min(1),webhookSecret:z.string().min(16)});
type Account=z.infer<typeof accountSchema>;
export const providerLink=z.object({id:z.string().regex(/^plink_[a-zA-Z0-9]+$/),reference_id:z.string(),amount:z.number().int().positive(),
  amount_paid:z.number().int().nonnegative().optional(),currency:z.string(),status:z.enum(["created","paid","cancelled","expired","partially_paid"]),
  short_url:z.string().optional(),payments:z.array(z.object({payment_id:z.string(),amount:z.number().int(),status:z.string()})).nullish()});
export const providerPayment=z.object({id:z.string().regex(/^pay_[a-zA-Z0-9]+$/),amount:z.number().int().positive(),currency:z.string(),status:z.string()});
export type ProviderLink=z.infer<typeof providerLink>;
export type ProviderPayment=z.infer<typeof providerPayment>;

export function verifyWebhook(raw:Buffer,signature:string|null,secret:string){
  if(!signature||!/^[a-f0-9]{64}$/i.test(signature))return false;
  return timingSafeEqual(createHmac("sha256",secret).update(raw).digest(),Buffer.from(signature,"hex"));
}

export function verifyCapturedAmount(expected:{amount:number;currency:string},payment:{amount:number;currency:string;status:string}){
  return payment.status==="captured"&&payment.amount===expected.amount&&payment.currency===expected.currency;
}

function fixtureOrigin(){
  const value=process.env.CLINICOS_TEST_PAYMENTS_ORIGIN;
  if(!value)return null;
  const allowed=/^http:\/\/127\.0\.0\.1:\d+$/.test(value)&&
    /^\/clinicos_e2e_[a-f0-9]+$/.test(new URL(process.env.CLINICOS_DATABASE_URL??"postgresql://localhost/").pathname);
  check(allowed,503,"The payment fixture requires a disposable browser-test database.");
  return value;
}

export function checkoutUrl(value:string,fixture:boolean){
  const url=URL.parse(value);
  const known=url?.protocol==="https:"&&!url.port&&["rzp.io","razorpay.com","www.razorpay.com"].includes(url.hostname);
  check(url&&!url.username&&!url.password&&(known||(fixture&&url.origin===fixtureOrigin())),502,"The checkout address is unavailable.");
  return url.href;
}

export function paymentAccount(slug:string):Account|null{
  const raw=process.env.CLINICOS_RAZORPAY_ACCOUNTS;
  if(!raw)return null;
  try{
    const settings:unknown=JSON.parse(raw);
    if(!settings||typeof settings!=="object"||!Object.hasOwn(settings,slug))return null;
    const entry=accountSchema.safeParse((settings as Record<string,unknown>)[slug]);
    return entry.success?entry.data:null;
  }catch{return null;}
}

export function razorpay(account:Account){
  const fixture=fixtureOrigin();
  const base=fixture??"https://api.razorpay.com";
  async function request(path:string,payload?:Record<string,unknown>){
    try{
      const response=await fetch(base+"/v1/"+path,{method:payload?"POST":"GET",headers:{
        authorization:"Basic "+Buffer.from(account.keyId+":"+account.keySecret).toString("base64"),"content-type":"application/json",
      },body:payload?JSON.stringify(payload):undefined,cache:"no-store",redirect:"error",signal:AbortSignal.timeout(8000)});
      if(!response.ok)throw new ClinicError(502,"The payment provider could not complete the request. Try again shortly.");
      return await response.json() as unknown;
    }catch(error){
      if(error instanceof ClinicError)throw error;
      throw new ClinicError(502,"The payment provider could not complete the request. Try again shortly.");
    }
  }
  const read=(data:unknown)=>{
    const parsed=providerLink.safeParse(data);
    check(parsed.success,502,"The payment provider returned an incomplete checkout.");
    return parsed.data;
  };
  return {
    async find(reference:string,id:string|null){
      if(id)return read(await request("payment_links/"+encodeURIComponent(id)));
      const data=z.object({payment_links:z.array(z.unknown())}).safeParse(await request("payment_links?reference_id="+encodeURIComponent(reference)));
      check(data.success,502,"The payment provider returned an incomplete checkout.");
      return data.data.payment_links.map(read).find(link=>link.reference_id===reference)??null;
    },
    async create(input:{id:string;amount:number;currency:string;expiresAt:Date;returnUrl:string}){
      return read(await request("payment_links",{amount:input.amount,currency:input.currency,reference_id:input.id,
        expire_by:Math.floor(input.expiresAt.getTime()/1000),description:"Clinic invoice payment",accept_partial:false,
        notify:{sms:false,email:false},reminder_enable:false,callback_url:input.returnUrl,callback_method:"get"}));
    },
    async cancel(id:string){return read(await request("payment_links/"+encodeURIComponent(id)+"/cancel",{}));},
    async payment(id:string){
      const parsed=providerPayment.safeParse(await request("payments/"+encodeURIComponent(id)));
      check(parsed.success,502,"The payment provider returned an incomplete payment.");
      return parsed.data;
    },
    url:(link:ProviderLink)=>checkoutUrl(link.short_url??"",Boolean(fixture)),
  };
}
