import { spawn } from "node:child_process";
import { mkdir, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

const address="http://city-care.localhost:3041/";

export async function auditWebsite(next:string,env:NodeJS.ProcessEnv,run:(args:string[],env:NodeJS.ProcessEnv)=>Promise<void>){
  const lighthouse=process.env.CLINICOS_LIGHTHOUSE_CLI;
  if(!lighthouse)throw new Error("Set CLINICOS_LIGHTHOUSE_CLI to the installed Lighthouse cli/index.js path.");
  const directory=resolve("output/clinicos-performance");
  await mkdir(directory,{recursive:true});
  const server=spawn(process.execPath,[next,"start","--hostname","127.0.0.1","--port","3041"],{cwd:"apps/web",env,stdio:"inherit"});
  try{
    for(let attempt=0;;attempt++){
      if(server.exitCode!==null||attempt===40)throw new Error("The local production build did not start on port 3041.");
      const response=await fetch("http://127.0.0.1:3041/",{headers:{host:new URL(address).host},signal:AbortSignal.timeout(2000)}).catch(()=>null);
      if(response?.ok){await response.arrayBuffer();break;}
      await delay(500);
    }
    const runs=env.CLINICOS_LIGHTHOUSE_RUNS==="3"?3:1;
    for(const device of ["mobile","desktop"]){
      for(let attempt=1;attempt<=(device==="mobile"?runs:1);attempt++){
        const output=resolve(directory,device+"-"+attempt);
        await run([resolve(lighthouse),address,"--quiet","--chrome-flags=--headless --no-first-run","--only-categories=performance,accessibility",
          "--output=json","--output=html","--output-path="+output,...(device==="desktop"?["--preset=desktop"]:[])],env);
        const report=JSON.parse(await readFile(output+".report.json","utf8"));
        const value=(key:string)=>Math.round(report.categories[key].score*100);
        console.log(`${device} ${attempt}: performance ${value("performance")}, accessibility ${value("accessibility")}, `+
          `LCP ${report.audits["largest-contentful-paint"].displayValue}, TBT ${report.audits["total-blocking-time"].displayValue}`);
      }
    }
  }finally{
    if(server.exitCode===null){
      server.kill();
      await new Promise<void>(resolveExit=>server.once("exit",()=>resolveExit()));
    }
  }
}
