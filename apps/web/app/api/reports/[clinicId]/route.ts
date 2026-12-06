import {ClinicError,clinicReports,reportCsv} from "@clinicos/core";
import {currentActor} from "../../../../lib/session";
import {classifyHost} from "../../../../lib/hosts";

export async function GET(request:Request,{params}:{params:Promise<{clinicId:string}>}){
  if(classifyHost(request.headers.get("host"))!=="workspace")return new Response(null,{status:404});
  const actor=await currentActor();
  if(!actor)return new Response(null,{status:401});
  const {clinicId}=await params;
  if(!/^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(clinicId))return new Response(null,{status:404});
  const query=Object.fromEntries(new URL(request.url).searchParams);
  try{
    const report=await clinicReports(actor,clinicId,query);
    if(report.warning)return new Response(report.warning,{status:400});
    return new Response(reportCsv(report),{headers:{"Content-Type":"text/csv; charset=utf-8","Cache-Control":"private, no-store",
      "Content-Disposition":`attachment; filename="clinic-report-${report.from}-to-${report.to}.csv"`}});
  }catch(error){if(error instanceof ClinicError)return new Response(null,{status:error.status});throw error;}
}
