export function hostname(host: string | null) {
  return (host ?? "").trim().toLowerCase().replace(/:\d+$/,"").replace(/\.$/,"");
}
export function classifyHost(host: string | null) {
  const name=hostname(host);
  const base=process.env.CLINICOS_DOMAIN ?? "localhost";
  if (name==="admin."+base) return "platform";
  if (name==="app."+base) return "workspace";
  if (["localhost","127.0.0.1",base].includes(name)||name===URL.parse(process.env.CLINICOS_GATEWAY_ORIGIN??"")?.hostname) return "gateway";
  return "site";
}
export const dashboardOrigin=()=>process.env.CLINICOS_APP_ORIGIN ?? "http://app.localhost:3040";
export const portalUrl=(slug:string)=>dashboardOrigin()+"/portal/"+slug;
export const platformOrigin=()=>process.env.CLINICOS_ADMIN_ORIGIN ?? "http://admin.localhost:3040";
export function publicOrigin(host:string) {
  const link=new URL(dashboardOrigin());
  link.hostname=host;
  return link.origin;
}
