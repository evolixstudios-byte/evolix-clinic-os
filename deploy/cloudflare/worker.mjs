const startupPage=`<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Opening ClinicOS</title>
<style>
  :root{color-scheme:light;font:16px/1.5 system-ui,sans-serif;color:#0f172a;background:#f8fafc}
  body{margin:0;min-height:100vh;min-height:100dvh;display:grid;place-items:center;padding:1rem;box-sizing:border-box}
  main{box-sizing:border-box;width:min(100%,26rem);padding:clamp(1.5rem,6vw,2.5rem);border:1px solid #e2e8f0;border-radius:1rem;background:#fff;box-shadow:0 14px 42px #0f172a12}
  .brand{display:flex;align-items:center;gap:.65rem;font-weight:700}
  .mark{display:grid;place-items:center;width:2rem;height:2rem;border-radius:.5rem;background:#2563eb;color:#fff;font-size:1.3rem}
  h1{margin:1.5rem 0 .5rem;font-size:clamp(1.5rem,6vw,2rem);line-height:1.15;letter-spacing:-.035em}
  p{margin:.5rem 0;color:#526278}
  .spinner{width:1.25rem;height:1.25rem;margin-top:1.25rem;border:3px solid #dbeafe;border-top-color:#2563eb;border-radius:50%;animation:spin .9s linear infinite}
  @keyframes spin{to{transform:rotate(1turn)}}
  @media(prefers-reduced-motion:reduce){.spinner{animation:none}}
  button,a{color:#1d4ed8;font:inherit}
  button{margin-top:1rem;padding:.55rem .9rem;border:1px solid #bfdbfe;border-radius:.5rem;background:#eff6ff;cursor:pointer}
  :focus-visible{outline:2px solid #2563eb;outline-offset:3px}
</style>
<main>
  <div class="brand"><span class="mark" aria-hidden="true">+</span>ClinicOS</div>
  <h1>Opening ClinicOS</h1>
  <p id="status" role="status">Your page will open automatically when ClinicOS is ready.</p>
  <div class="spinner" id="spinner" aria-hidden="true"></div>
  <button id="retry" type="button" hidden>Try again</button>
  <noscript><p><a href="">Refresh this page</a> once ClinicOS is ready.</p></noscript>
</main>
<script>
  const deadline=Date.now()+120000;
  const retry=document.getElementById("retry");
  retry.addEventListener("click",()=>location.reload());
  async function check(){
    if(Date.now()>=deadline){
      document.getElementById("status").textContent="ClinicOS is taking longer than expected. Try again in a moment.";
      document.getElementById("spinner").hidden=true;
      retry.hidden=false;
      return;
    }
    try{
      const response=await fetch("/api/healthz",{
        cache:"no-store",headers:{accept:"application/json"},signal:AbortSignal.timeout(8000),
      });
      if(response.ok&&(await response.json()).status==="ready"){
        location.reload();
        return;
      }
    }catch{}
    setTimeout(check,3000);
  }
  check();
</script>
</html>`;

function startupResponse(request,url){
  const mode=request.headers.get("sec-fetch-mode");
  const page=request.method==="GET"&& !/^\/(?:api|_next|media)(?:\/|$)/.test(url.pathname)&&
    (mode==="navigate"||(!mode&&request.headers.get("accept")?.includes("text/html")));
  const headers={"Cache-Control":"private, no-store","Retry-After":"5"};
  if(page)return new Response(startupPage,{status:503,headers:{...headers,
    "Content-Type":"text/html; charset=utf-8","Referrer-Policy":"no-referrer",
    "Content-Security-Policy":"default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'",
  }});
  const body=request.method==="HEAD"?null:JSON.stringify({error:"ClinicOS is temporarily unavailable. Try again shortly."});
  return new Response(body,{status:503,headers:{...headers,"Content-Type":"application/json"}});
}

async function isRenderStartup(response){
  if(/^hibernate(?:-|$)/i.test(response.headers.get("x-render-routing")??""))return true;
  if(!response.headers.get("content-type")?.toLowerCase().includes("text/html"))return false;
  if([502,503,504].includes(response.status))return true;
  if(!response.body)return false;

  // Read only the head so warm responses can still stream.
  const reader=response.clone().body.getReader();
  const decoder=new TextDecoder();
  let remaining=8192;
  let head="";
  try{
    while(remaining>0){
      const {done,value}=await reader.read();
      if(done)break;
      head+=decoder.decode(value.subarray(0,remaining),{stream:true});
      remaining-=value.length;
      if(/<\/(?:title|head)\s*>/i.test(head))break;
    }
  }finally{
    void reader.cancel().catch(()=>{});
  }
  return /<title\b[^>]*>\s*Render\s*[-–]\s*Application loading\s*<\/title\s*>/i.test(head);
}

export default {
  async fetch(request,env){
    const publicUrl=new URL(request.url);
    if(publicUrl.hostname!==env.CLINICOS_PUBLIC_HOST)return new Response("Page unavailable",{status:404});
    const origin=URL.parse(env.CLINICOS_RENDER_ORIGIN??"");
    if(!origin||origin.protocol!=="https:"||!origin.hostname.endsWith(".onrender.com")||
      origin.port||origin.username||origin.password||origin.pathname!=="/"||origin.search||origin.hash||
      !env.CLINICOS_EDGE_KEY||env.CLINICOS_EDGE_KEY.length<32){
      return new Response("Service unavailable",{status:503,headers:{"Cache-Control":"no-store"}});
    }

    const target=new URL(origin.origin);
    target.pathname=publicUrl.pathname;
    target.search=publicUrl.search;
    const headers=new Headers(request.headers);
    headers.delete("host");
    headers.set("x-clinicos-edge-host",publicUrl.hostname);
    headers.set("x-clinicos-edge-key",env.CLINICOS_EDGE_KEY);
    let upstream;
    try{
      upstream=await fetch(target,{
        headers,method:request.method,body:request.body,redirect:"manual",cache:"no-store",
      });
    }catch{
      return startupResponse(request,publicUrl);
    }
    if(await isRenderStartup(upstream)){
      void upstream.body?.cancel().catch(()=>{});
      return startupResponse(request,publicUrl);
    }
    const responseHeaders=new Headers(upstream.headers);
    if(!publicUrl.pathname.startsWith("/_next/static/"))responseHeaders.set("Cache-Control","private, no-store");
    const location=upstream.headers.get("location");
    const redirect=location?URL.parse(location,origin):null;
    if(redirect?.origin===origin.origin){
      publicUrl.pathname=redirect.pathname;
      publicUrl.search=redirect.search;
      publicUrl.hash=redirect.hash;
      responseHeaders.set("location",publicUrl.href);
    }
    return new Response(upstream.body,{status:upstream.status,headers:responseHeaders});
  },
};
