import {createServer} from "node:http";
import {appendFile} from "node:fs/promises";

const accounts=JSON.parse(process.env.CLINICOS_WHATSAPP_ACCOUNTS??"{}");
const relayToken=process.env.CLINICOS_WHATSAPP_RELAY_TOKEN;
const filename=process.env.CLINICOS_TEST_WHATSAPP_LOG;
if(!accounts["city-care"]||!relayToken||!filename)throw new Error("Missing WhatsApp test fixture settings.");
const templates=new Map();
const deliveries=new Set();
const json=(response,status,body)=>response.writeHead(status,{"content-type":"application/json"}).end(JSON.stringify(body));
async function read(request){
  const chunks=[];
  for await(const chunk of request)chunks.push(chunk);
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

createServer(async(request,response)=>{
  try{
    const url=new URL(request.url,"http://127.0.0.1:56385");
    const account=Object.values(accounts).find(value=>request.headers.authorization==="Bearer "+value.token);
    if(account&&/^\/v\d+\.\d+\/[0-9]+\/message_templates$/.test(url.pathname)&&url.pathname.split("/")[2]===account.accountId){
      if(request.method==="GET"){
        const found=[...templates.values()].filter(item=>item.account===account.accountId&&item.name===url.searchParams.get("name"));
        return json(response,200,{data:found.map(item=>({id:item.id,name:item.name,language:item.language,status:"APPROVED",components:item.components}))});
      }
      if(request.method==="POST"){
        const body=await read(request);
        if(body.category!=="UTILITY"||body.components?.length!==1||body.components[0].type!=="BODY")return json(response,400,{});
        const id=String(57000+templates.size);
        templates.set(id,{...body,id,account:account.accountId});
        return json(response,200,{id,status:"PENDING"});
      }
    }
    if(url.pathname==="/whatsapp"&&request.method==="POST"&&request.headers.authorization==="Bearer "+relayToken){
      const body=await read(request);
      const id=request.headers["idempotency-key"];
      if(!id||typeof body.phone!=="string"||!body.clinicId||!body.template?.name||!body.template.language||!Array.isArray(body.template?.parameters))return json(response,400,{});
      if(!deliveries.has(id)){
        deliveries.add(id);
        await appendFile(filename,JSON.stringify(body)+"\n");
      }
      return json(response,200,{id:"meta-fixture-"+id});
    }
    return json(response,404,{});
  }catch{return json(response,400,{});}
}).listen(56385,"127.0.0.1");
