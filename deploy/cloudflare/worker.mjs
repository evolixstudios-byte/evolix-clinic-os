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
    const upstream=await fetch(target,{
      headers,method:request.method,body:request.body,redirect:"manual",cache:"no-store",
    });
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
