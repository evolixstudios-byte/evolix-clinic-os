import {createServer,request as send} from "node:http";
import {createHmac,randomBytes} from "node:crypto";

const origin=process.env.CLINICOS_TEST_PAYMENTS_ORIGIN;
const accounts=JSON.parse(process.env.CLINICOS_RAZORPAY_ACCOUNTS??"{}");
if(!/^http:\/\/127\.0\.0\.1:\d+$/.test(origin??"")||Object.keys(accounts).length===0)throw new Error("Missing local payment fixture settings.");
const links=new Map();
const payments=new Map();

const json=(response,status,value)=>response.writeHead(status,{"content-type":"application/json"}).end(JSON.stringify(value));
function postWebhook(slug,body,signature){
  return new Promise((resolve,reject)=>{
    const request=send({hostname:"127.0.0.1",port:3041,path:"/api/payments/razorpay/"+slug,method:"POST",headers:{
      Host:"app.localhost:3041","Content-Type":"application/json","Content-Length":Buffer.byteLength(body),"X-Razorpay-Signature":signature,
    }},response=>{response.resume();response.on("end",()=>resolve(response.statusCode));});
    request.setTimeout(8000,()=>request.destroy(new Error("Payment webhook timed out")));
    request.on("error",reject);
    request.end(body);
  });
}
const layout=(title,form)=>`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title}</title><style>body{font:16px system-ui;background:#edf2f7;color:#1c2941;margin:0;padding:24px}main{max-width:420px;margin:48px auto;background:white;padding:24px;border-radius:12px}button{font:inherit;background:#184c86;color:white;border:0;border-radius:8px;padding:14px;cursor:pointer}</style>
<main><h1>${title}</h1>${form}</main></html>`;

createServer(async(request,response)=>{
  try{
    const url=new URL(request.url,origin);
    const path=url.pathname;
    const checkout=path.match(/^\/checkout\/(plink_[a-z0-9]+)$/);
    if(checkout){
      const entry=links.get(checkout[1]);
      if(!entry||entry.link.status!=="created")return json(response,404,{error:"Checkout unavailable"});
      const {link,returnUrl,slug}=entry;
      if(request.method==="GET"){
        const amount=new Intl.NumberFormat("en-IN",{style:"currency",currency:link.currency}).format(link.amount/100);
        return response.writeHead(200,{"content-type":"text/html; charset=utf-8"}).end(layout("Test checkout",
          `<p>Test payment for a clinic invoice</p><h2>${amount}</h2><form method="post"><button>Confirm test payment</button></form><p>No money will move.</p>`));
      }
      if(request.method!=="POST")return json(response,405,{error:"Method unavailable"});
      const id="pay_"+randomBytes(10).toString("hex");
      const payment={id,amount:link.amount,currency:link.currency,status:"captured"};
      payments.set(id,{slug,payment});
      link.status="paid";
      link.amount_paid=link.amount;
      link.payments=[{payment_id:id,amount:link.amount,status:"captured"}];
      const body=JSON.stringify({event:"payment_link.paid",payload:{payment_link:{entity:link},payment:{entity:payment}}});
      const signature=createHmac("sha256",accounts[slug].webhookSecret).update(body).digest("hex");
      for(let delivery=0;delivery<2;delivery++){
        const status=await postWebhook(slug,body,signature);
        if(status!==204)throw new Error("Webhook returned "+status);
      }
      return response.writeHead(303,{location:returnUrl}).end();
    }
    const slug=Object.keys(accounts).find(key=>request.headers.authorization==="Basic "+Buffer.from(accounts[key].keyId+":"+accounts[key].keySecret).toString("base64"));
    if(!slug)return json(response,401,{error:"Fixture authentication failed"});
    if(path==="/v1/payment_links"&&request.method==="GET"){
      const reference=url.searchParams.get("reference_id");
      return json(response,200,{payment_links:[...links.values()].filter(entry=>entry.slug===slug&&entry.link.reference_id===reference).map(entry=>entry.link)});
    }
    if(path==="/v1/payment_links"&&request.method==="POST"){
      const chunks=[];
      for await(const chunk of request)chunks.push(chunk);
      const data=JSON.parse(Buffer.concat(chunks).toString("utf8"));
      if(!data.callback_url?.startsWith("http://app.localhost:3041/portal/"+slug+"/invoice/")||data.accept_partial!==false||data.currency!=="INR"||!Number.isInteger(data.amount)||data.amount<=0){
        return json(response,400,{error:"Invalid test checkout"});
      }
      if([...links.values()].some(entry=>entry.slug===slug&&entry.link.reference_id===data.reference_id))return json(response,400,{error:"Duplicate reference"});
      const id="plink_"+randomBytes(10).toString("hex");
      const link={id,reference_id:data.reference_id,amount:data.amount,currency:data.currency,amount_paid:0,status:"created",short_url:origin+"/checkout/"+id,payments:null};
      links.set(id,{link,slug,returnUrl:data.callback_url});
      return json(response,200,link);
    }
    const byId=path.match(/^\/v1\/payment_links\/(plink_[a-z0-9]+)(\/cancel)?$/);
    if(byId){
      const entry=links.get(byId[1]);
      if(entry?.slug!==slug)return json(response,404,{error:"Link unavailable"});
      if(byId[2]&&request.method==="POST"&&entry.link.status==="created")entry.link.status="cancelled";
      return json(response,200,entry.link);
    }
    if(path.startsWith("/v1/payments/")){
      const entry=payments.get(path.split("/").at(-1));
      if(entry?.slug===slug)return json(response,200,entry.payment);
    }
    return json(response,404,{error:"Fixture route unavailable"});
  }catch(error){console.error(error.message);return json(response,500,{error:"Local payment test failed"});}
}).listen(Number(new URL(origin).port),"127.0.0.1");
