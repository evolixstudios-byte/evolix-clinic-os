import { createServer } from "node:http";
import { appendFile, readFile } from "node:fs/promises";

const secret=process.env.CLINICOS_SMS_RELAY_TOKEN;
const path=process.env.CLINICOS_TEST_SMS_LOG;
if(!secret||!path)throw new Error("Set the fixture SMS token and log path.");
const ids=new Set();
createServer(async(request,response)=>{
 if(process.env.CLINICOS_TEST_SMS_INBOX==="1"&&request.method==="GET"&&request.url==="/inbox"){
   const messages=await readFile(path,"utf8").catch(error=>error.code==="ENOENT"?null:undefined);
   response.writeHead(messages===undefined?500:200,{"content-type":"text/plain; charset=utf-8","cache-control":"no-store"});
   response.end(messages??(messages===null?"No test messages yet.":"The test inbox is unavailable."));
   return;
 }
 if(request.method!=="POST"||request.url!=="/sms"||request.headers.authorization!=="Bearer "+secret){
   response.writeHead(404).end();return;
 }
 try{
  const chunks=[];
  for await(const chunk of request)chunks.push(chunk);
  const message=JSON.parse(Buffer.concat(chunks).toString("utf8"));
  const id=request.headers["idempotency-key"];
  if(!id||typeof message.body!=="string"||typeof message.phone!=="string"){response.writeHead(400).end();return;}
  if(!ids.has(id)){await appendFile(path,JSON.stringify({id,...message})+"\n",{mode:0o600});ids.add(id);}
  response.writeHead(200,{"content-type":"application/json"}).end(JSON.stringify({id}));
 }catch{response.writeHead(400).end();}
}).listen(Number(process.env.CLINICOS_TEST_SMS_PORT??56380),"127.0.0.1");

