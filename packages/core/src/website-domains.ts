import {randomBytes} from "node:crypto";
import {Resolver} from "node:dns/promises";
import {isIP} from "node:net";
import {domainToASCII} from "node:url";
import type {Transaction} from "@clinicos/db";
import {z} from "zod";
import {check,clinicAction,event,log,notFound,type Actor,type Member} from "./access";

const platformDomain=()=>process.env.CLINICOS_DOMAIN??"localhost";
export const normalizeDomain=(value:string)=>domainToASCII(value.trim().replace(/\.$/,"")).toLowerCase();
const dnsName=/^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])$/;

export function customDomain(value:string,base=platformDomain()){
  const clean=value.trim();
  const host=normalizeDomain(clean);
  check(!/[\s:@/\\?#%]/.test(clean)&&dnsName.test(host)&&!isIP(host)&&!host.endsWith(".localhost")&&!host.endsWith(".local")&&
    host!==base&&!host.endsWith("."+base),400,"Enter your clinic’s domain without a protocol, port or path.");
  return host;
}

export const ownershipName=(host:string)=>"_clinicos."+host;
export const ownershipValue=(token:string)=>"clinicos-verification="+token;
export const hasOwnership=(records:string[][],token:string)=>records.some(chunks=>chunks.join("")===ownershipValue(token));

function canonicalAddress(address:string){
  const value=address.trim();
  return isIP(value)===6?new URL("http://["+value+"]").hostname.slice(1,-1):value;
}

export function hasRouting(cnames:string[],addresses:string[],target:string,expected:string[]){
  if(cnames.length)return cnames.length===1&&!!target&&normalizeDomain(cnames[0])===normalizeDomain(target);
  return addresses.length>0&&expected.length>0&&addresses.every(address=>expected.includes(canonicalAddress(address)));
}

const ingress=()=>({target:normalizeDomain(process.env.CLINICOS_CUSTOM_DOMAIN_TARGET||"sites."+platformDomain()),
  addresses:(process.env.CLINICOS_CUSTOM_DOMAIN_IPS??"").split(",").map(address=>address.trim()).filter(address=>isIP(address)).map(canonicalAddress)});
const domainInput=z.object({host:z.string().trim().min(1).max(253)});
type Claim={host:string;token:string;expiresAt:Date};
type Domain={host:string;type:"subdomain"|"custom";primary:boolean};

async function planAllows(tx:Transaction){
  const [plan]=await tx.$queryRaw<{key:string}[]>`SELECT p.key FROM clinics c JOIN plans p ON p.id=c.plan_id WHERE c.id=app_clinic()`;
  return plan?.key==="pro";
}
function canManage(member:Member){
  return member.permissions.includes("settings.write")&&member.branchIds.length===0;
}

export async function readDomainSettings(tx:Transaction,member:Member){
  const domains=await tx.$queryRaw<Domain[]>`SELECT host,type,is_primary AS "primary" FROM clinic_domains
    WHERE clinic_id=app_clinic() AND verified_at IS NOT NULL ORDER BY is_primary DESC,type DESC,host`;
  const allowed=await planAllows(tx);
  const editable=canManage(member);
  const claims=editable&&allowed?await tx.$queryRaw<Claim[]>`SELECT host,token,expires_at AS "expiresAt" FROM clinic_domain_claims
    WHERE clinic_id=app_clinic() AND expires_at>now() ORDER BY host`:[];
  return {domains,claims:claims.map(claim=>({host:claim.host,expiresAt:claim.expiresAt,name:ownershipName(claim.host),value:ownershipValue(claim.token)})),
    editable,allowed,...ingress()};
}

export function domainSettings(actor:Actor,clinicId:string){
  return clinicAction(actor,clinicId,"website.write",readDomainSettings);
}

export function beginDomainClaim(actor:Actor,clinicId:string,input:unknown){
  const host=customDomain(domainInput.parse(input).host);
  return clinicAction(actor,clinicId,"settings.write",async(tx,member)=>{
    check(canManage(member),403,"Only clinic-wide administrators can manage domains.");
    await tx.$queryRaw`SELECT id FROM clinics WHERE id=app_clinic() FOR UPDATE`;
    check(await planAllows(tx),403,"Custom domains are available on the Pro plan.");
    const [existing]=await tx.$queryRaw<{id:string}[]>`SELECT id FROM clinic_domains WHERE clinic_id=app_clinic() AND host=${host} AND verified_at IS NOT NULL`;
    check(!existing,409,"This domain is already connected to your clinic.");
    const [count]=await tx.$queryRaw<{total:number}[]>`SELECT (SELECT count(*) FROM clinic_domains WHERE clinic_id=app_clinic() AND type='custom' AND verified_at IS NOT NULL)
      +(SELECT count(*) FROM clinic_domain_claims WHERE clinic_id=app_clinic() AND expires_at>now() AND host<>${host}) AS total`;
    check(Number(count.total)<5,409,"Disconnect an unused domain or cancel a pending setup before adding another.");
    const token=randomBytes(24).toString("hex");
    await tx.$executeRaw`INSERT INTO clinic_domain_claims(clinic_id,host,token,expires_at)
      VALUES(app_clinic(),${host},${token},now()+interval '7 days') ON CONFLICT(clinic_id,host) DO UPDATE SET
        token=CASE WHEN clinic_domain_claims.expires_at>now() THEN clinic_domain_claims.token ELSE excluded.token END,
        expires_at=CASE WHEN clinic_domain_claims.expires_at>now() THEN clinic_domain_claims.expires_at ELSE excluded.expires_at END`;
    await log(tx,clinicId,actor.id,"site.domain_requested","clinic_domain",null,{host});
    await event(tx,clinicId,"site.domain_requested",{host});
    return {host};
  });
}

function domainResolver(){
  const resolver=new Resolver({timeout:2500,tries:2});
  const fixture=process.env.CLINICOS_TEST_DNS_SERVER;
  if(fixture){
    check(/^127\.0\.0\.1:\d+$/.test(fixture)&&/^\/clinicos_e2e_[a-f0-9]+$/.test(new URL(process.env.CLINICOS_DATABASE_URL??"postgresql://localhost/").pathname),
      503,"The local DNS fixture requires a disposable browser-test database.");
    resolver.setServers([fixture]);
  }
  return resolver;
}

export async function verifyDomainClaim(actor:Actor,clinicId:string,input:unknown){
  const host=customDomain(domainInput.parse(input).host);
  const claim=await clinicAction(actor,clinicId,"settings.write",async(tx,member)=>{
    check(canManage(member)&&await planAllows(tx),403,"A clinic-wide Pro administrator is required.");
    const [row]=await tx.$queryRaw<Claim[]>`SELECT token FROM clinic_domain_claims WHERE clinic_id=app_clinic() AND host=${host} AND expires_at>now()`;
    check(row,404,"Add the domain or renew its DNS instructions first.");
    return row;
  });
  const resolver=domainResolver();
  const [txt,cnames,v4,v6]=await Promise.all([resolver.resolveTxt(ownershipName(host)).catch(()=>[]),resolver.resolveCname(host).catch(()=>[]),
    resolver.resolve4(host).catch(()=>[]),resolver.resolve6(host).catch(()=>[])]);
  const guide=ingress();
  const ownership=hasOwnership(txt,claim.token);
  const routing=hasRouting(cnames,[...v4,...v6],guide.target,guide.addresses);
  if(!ownership||!routing)return {verified:false,ownership,routing};
  return clinicAction(actor,clinicId,"settings.write",async(tx,member)=>{
    check(canManage(member),403,"Only clinic-wide administrators can manage domains.");
    await tx.$queryRaw`SELECT id FROM clinics WHERE id=app_clinic() FOR UPDATE`;
    check(await planAllows(tx),403,"Custom domains are available on the Pro plan.");
    const [current]=await tx.$queryRaw<{token:string}[]>`SELECT token FROM clinic_domain_claims WHERE clinic_id=app_clinic() AND host=${host} AND expires_at>now() FOR UPDATE`;
    check(current?.token===claim.token,409,"The DNS instructions changed. Use the latest verification record.");
    const [domain]=await tx.$queryRaw<{id:string}[]>`INSERT INTO clinic_domains(clinic_id,host,type,verified_at)
      VALUES(app_clinic(),${host},'custom',now()) ON CONFLICT(host) DO NOTHING RETURNING id`;
    check(domain,409,"This domain is already connected to a clinic.");
    await tx.$executeRaw`DELETE FROM clinic_domain_claims WHERE clinic_id=app_clinic() AND host=${host}`;
    await log(tx,clinicId,actor.id,"site.domain_verified","clinic_domain",domain.id,{host});
    await event(tx,clinicId,"site.domain_verified",{host});
    return {verified:true,ownership,routing};
  });
}

export function changeDomain(actor:Actor,clinicId:string,input:unknown){
  const {host:raw,operation}=domainInput.extend({operation:z.enum(["primary","disconnect","cancel"])}).parse(input);
  const host=operation==="primary"?normalizeDomain(raw):customDomain(raw);
  return clinicAction(actor,clinicId,"settings.write",async(tx,member)=>{
    check(canManage(member),403,"Only clinic-wide administrators can manage domains.");
    await tx.$queryRaw`SELECT id FROM clinics WHERE id=app_clinic() FOR UPDATE`;
    if(operation==="cancel"){
      const deleted=await tx.$executeRaw`DELETE FROM clinic_domain_claims WHERE clinic_id=app_clinic() AND host=${host}`;
      check(deleted,404,notFound);
    }else{
      const [domain]=await tx.$queryRaw<{id:string;primary:boolean;type:Domain["type"]}[]>`SELECT id,is_primary AS "primary",type FROM clinic_domains
        WHERE clinic_id=app_clinic() AND host=${host} AND verified_at IS NOT NULL`;
      check(domain,404,notFound);
      if(operation==="primary"){
        check(domain.type==="subdomain"||await planAllows(tx),403,"Custom domains are available on the Pro plan.");
        await tx.$executeRaw`UPDATE clinic_domains SET is_primary=false WHERE clinic_id=app_clinic() AND is_primary`;
        await tx.$executeRaw`UPDATE clinic_domains SET is_primary=true WHERE clinic_id=app_clinic() AND id=${domain.id}::uuid`;
      }else{
        check(domain.type==="custom",400,"The assigned subdomain stays available.");
        await tx.$executeRaw`DELETE FROM clinic_domains WHERE clinic_id=app_clinic() AND id=${domain.id}::uuid`;
        if(domain.primary)await tx.$executeRaw`UPDATE clinic_domains SET is_primary=true WHERE clinic_id=app_clinic() AND id=(
          SELECT id FROM clinic_domains WHERE clinic_id=app_clinic() AND type='subdomain' AND verified_at IS NOT NULL ORDER BY host LIMIT 1)`;
      }
    }
    await log(tx,clinicId,actor.id,"site.domain_"+operation,"clinic_domain",null,{host});
    await event(tx,clinicId,"site.domain_"+operation,{host});
    return {host};
  });
}
