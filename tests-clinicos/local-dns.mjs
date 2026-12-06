import {createSocket} from "node:dgram";
import {createServer} from "node:http";

const token=process.env.CLINICOS_TEST_DNS_TOKEN;
const address=process.env.CLINICOS_TEST_DNS_SERVER;
if(!token||!/^127\.0\.0\.1:\d+$/.test(address??""))throw new Error("Missing loopback DNS test settings.");
const custom="www.website-demo.example";
let ownership="",target="";

function readQuestion(buffer){
  const parts=[];
  let position=12;
  while(position<buffer.length){
    const size=buffer[position++];
    if(size===0)break;
    if(size>63||position+size>buffer.length)return null;
    parts.push(buffer.toString("ascii",position,position+size));
    position+=size;
  }
  if(position+4>buffer.length)return null;
  return {host:parts.join(".").toLowerCase(),type:buffer.readUInt16BE(position),end:position+4};
}

const dns=createSocket("udp4");
dns.on("message",(query,remote)=>{
  const question=readQuestion(query);
  if(!question)return;
  let answer;
  if(question.type===16&&question.host==="_clinicos."+custom&&ownership){
    answer=Buffer.concat([Buffer.from([Buffer.byteLength(ownership)]),Buffer.from(ownership)]);
  }
  if(question.type===5&&question.host===custom&&target){
    answer=Buffer.concat([...target.split(".").map(label=>Buffer.concat([Buffer.from([label.length]),Buffer.from(label)])),Buffer.from([0])]);
  }
  const header=Buffer.alloc(12);
  query.copy(header,0,0,2);
  header.writeUInt16BE(0x8180,2);
  header.writeUInt16BE(1,4);
  header.writeUInt16BE(answer?1:0,6);
  const response=[header,query.subarray(12,question.end)];
  if(answer){
    const record=Buffer.alloc(12);
    record.writeUInt16BE(0xc00c,0);
    record.writeUInt16BE(question.type,2);
    record.writeUInt16BE(1,4);
    record.writeUInt16BE(answer.length,10);
    response.push(record,answer);
  }
  dns.send(Buffer.concat(response),remote.port,remote.address);
});
dns.bind(Number(address.split(":")[1]),"127.0.0.1",()=>{
  createServer(async(request,response)=>{
    if(request.method==="GET")return response.writeHead(204).end();
    if(request.method!=="POST"||request.headers.authorization!=="Bearer "+token)return response.writeHead(403).end();
    try{
      const chunks=[];
      for await(const chunk of request)chunks.push(chunk);
      const data=JSON.parse(Buffer.concat(chunks).toString("utf8"));
      if(!/^clinicos-verification=[a-f0-9]{48}$/.test(data.ownership)||!/^sites\.localhost$|^wrong\.localhost$/.test(data.target))return response.writeHead(400).end();
      ownership=data.ownership;target=data.target;
      response.writeHead(204).end();
    }catch{response.writeHead(400).end();}
  }).listen(56384,"127.0.0.1");
});
