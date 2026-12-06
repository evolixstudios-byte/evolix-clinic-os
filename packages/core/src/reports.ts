import {DateTime} from "luxon";
import {z} from "zod";
import {check,checkBranch,clinicAction,type Actor} from "./access";

export function reportingWindow(from:string|undefined,to:string|undefined,zone:string,now=new Date()){
  const today=DateTime.fromJSDate(now,{zone}).startOf("day");
  const parse=(date:string|undefined)=>z.iso.date().safeParse(date).success?DateTime.fromISO(date!,{zone}).startOf("day"):null;
  const start=parse(from)??today.minus({days:6});
  const end=parse(to)??today;
  check(!from||parse(from),400,"Enter a valid start date.");
  check(!to||parse(to),400,"Enter a valid end date.");
  check(end>=start&&end.diff(start,"days").days<=365,400,"Choose a date range of up to 366 days.");
  return {from:start.toISODate()!,to:end.toISODate()!,start:start.toJSDate(),until:end.plus({days:1}).toJSDate(),
    calendar:Array.from({length:Math.round(end.diff(start,"days").days)+1},(_,index)=>start.plus({days:index}).toISODate()!)};
}

type Series={day:string;billed:number;collected:number};
type Breakdown={kind:string;key:string;label:string;billed:number;collected:number;outstanding:number};
type Activity={visits:number;completed:number;noShow:number;newPatients:number;returning:number;packageSessions:number};

export function clinicReports(actor:Actor,clinicId:string,filter:{from?:string;to?:string;branch?:string}){
  return clinicAction(actor,clinicId,"reports.read",async(tx,member)=>{
    const [clinic]=await tx.$queryRaw<{timezone:string;currency:string}[]>`SELECT timezone,trim(currency) AS currency FROM clinics WHERE id=app_clinic()`;
    let period;
    let warning:string|undefined;
    try{period=reportingWindow(filter.from,filter.to,clinic.timezone);}
    catch(error){period=reportingWindow(undefined,undefined,clinic.timezone);warning=error instanceof Error?error.message:"The date range was unavailable.";}
    const site=z.uuid().safeParse(filter.branch);
    const branch=site.success?site.data:null;
    if(branch)checkBranch(member,branch);
    const branches=await tx.$queryRaw<{id:string;name:string}[]>`SELECT id,name FROM branches WHERE clinic_id=app_clinic()
      AND (cardinality(${member.branchIds}::uuid[])=0 OR id=ANY(${member.branchIds}::uuid[])) ORDER BY name`;
    check(!branch||branches.some(item=>item.id===branch),404,"This location is unavailable.");
    const provider=member.role==="doctor"?member.membershipId:null;
    const financial=["clinic_owner","clinic_admin","accountant","doctor"].includes(member.role);
    const {start,until}=period;
    const [activity]=await tx.$queryRaw<Activity[]>`WITH visits AS (
      SELECT a.id,a.patient_id,a.starts_at,a.status FROM appointments a JOIN staff_profiles s ON s.clinic_id=a.clinic_id AND s.id=a.staff_id
      WHERE a.clinic_id=app_clinic() AND a.starts_at>=${start} AND a.starts_at<${until}
        AND (cardinality(${member.branchIds}::uuid[])=0 OR a.branch_id=ANY(${member.branchIds}::uuid[])) AND (${branch}::uuid IS NULL OR a.branch_id=${branch}::uuid)
        AND (${provider}::uuid IS NULL OR s.membership_id=${provider}::uuid)
    ), patients_in_range AS (SELECT DISTINCT patient_id FROM visits WHERE status='completed'), previous AS (
      SELECT DISTINCT a.patient_id FROM appointments a JOIN patients_in_range v ON v.patient_id=a.patient_id
        JOIN staff_profiles s ON s.clinic_id=a.clinic_id AND s.id=a.staff_id
      WHERE a.clinic_id=app_clinic() AND a.starts_at<${start} AND a.status='completed'
        AND (cardinality(${member.branchIds}::uuid[])=0 OR a.branch_id=ANY(${member.branchIds}::uuid[])) AND (${branch}::uuid IS NULL OR a.branch_id=${branch}::uuid)
        AND (${provider}::uuid IS NULL OR s.membership_id=${provider}::uuid)
    ) SELECT count(*) FILTER(WHERE status<>'cancelled')::int AS visits,count(*) FILTER(WHERE status='completed')::int AS completed,
      count(*) FILTER(WHERE status='no_show')::int AS "noShow",(SELECT count(*) FROM previous)::int AS returning,
      ((SELECT count(*) FROM patients_in_range)-(SELECT count(*) FROM previous))::int AS "newPatients",
      (SELECT count(*) FROM visits v JOIN treatment_sessions t ON t.clinic_id=app_clinic() AND t.appointment_id=v.id
        JOIN package_balances b ON b.clinic_id=t.clinic_id AND b.plan_id=t.plan_id AND b.item_id=t.item_id WHERE v.status='completed')::int AS "packageSessions"
    FROM visits`;
    const [lead]=!provider&&!['accountant'].includes(member.role)?await tx.$queryRaw<{inquiries:number;booked:number}[]>`SELECT count(*)::int AS inquiries,
      count(*) FILTER(WHERE status='booked')::int AS booked FROM leads WHERE clinic_id=app_clinic() AND created_at>=${start} AND created_at<${until}
      AND (cardinality(${member.branchIds}::uuid[])=0 OR branch_id=ANY(${member.branchIds}::uuid[])) AND (${branch}::uuid IS NULL OR branch_id=${branch}::uuid)`:[];
    const revenue=financial?await tx.$queryRaw<Breakdown[]>`WITH scoped AS (
      SELECT i.id,i.issued_at,i.subtotal_minor+i.tax_minor AS amount,i.paid_minor,a.staff_id,a.service_id,s.display_name AS doctor,v.name AS service
      FROM invoices i JOIN appointments a ON a.clinic_id=i.clinic_id AND a.id=i.appointment_id
      JOIN staff_profiles s ON s.clinic_id=a.clinic_id AND s.id=a.staff_id JOIN services v ON v.clinic_id=a.clinic_id AND v.id=a.service_id
      WHERE i.clinic_id=app_clinic() AND (cardinality(${member.branchIds}::uuid[])=0 OR a.branch_id=ANY(${member.branchIds}::uuid[]))
        AND (${branch}::uuid IS NULL OR a.branch_id=${branch}::uuid) AND (${provider}::uuid IS NULL OR s.membership_id=${provider}::uuid)
    ), ledger AS (
      SELECT issued_at AS at,staff_id,service_id,doctor,service,amount AS billed,0 AS collected,amount-paid_minor AS outstanding,'' AS method FROM scoped
        WHERE issued_at>=${start} AND issued_at<${until}
      UNION ALL SELECT p.paid_at,s.staff_id,s.service_id,s.doctor,s.service,0,p.amount_minor,0,p.method FROM payments p
        JOIN scoped s ON s.id=p.invoice_id WHERE p.clinic_id=app_clinic() AND p.paid_at>=${start} AND p.paid_at<${until}
    ), breakdown AS (
      SELECT dimensions.kind,dimensions.key,dimensions.label,l.billed,l.collected,l.outstanding FROM ledger l
      CROSS JOIN LATERAL (VALUES ('day',(l.at AT TIME ZONE ${clinic.timezone})::date::text,''),('doctor',l.staff_id::text,l.doctor),
        ('service',l.service_id::text,l.service),('method',l.method,l.method),('total','total','Total')) dimensions(kind,key,label)
      WHERE dimensions.kind<>'method' OR l.method<>''
    ) SELECT kind,key,label,sum(billed)::float8 AS billed,sum(collected)::float8 AS collected,sum(outstanding)::float8 AS outstanding
      FROM breakdown GROUP BY kind,key,label ORDER BY kind,sum(collected) DESC,label`:[];
    const series:Series[]=period.calendar.map(day=>{
      const row=revenue.find(entry=>entry.kind==="day"&&entry.key===day);
      return {day,billed:row?.billed??0,collected:row?.collected??0};
    });
    const totals=revenue.find(row=>row.kind==="total")??{billed:0,collected:0,outstanding:0};
    return {from:period.from,to:period.to,branch,branches,warning,currency:clinic.currency,financial,activity,lead,series,totals,
      doctors:revenue.filter(row=>row.kind==="doctor"),services:revenue.filter(row=>row.kind==="service"),methods:revenue.filter(row=>row.kind==="method")};
  });
}

export function csvCell(value:string|number){
  const text=String(value);
  return '"'+(typeof value==="string"&&/^[\s\uFEFF]*[=+\-@]/.test(text)?"'"+text:text).replaceAll('"','""')+'"';
}

export function reportCsv(report:Awaited<ReturnType<typeof clinicReports>>){
  const rows:(string|number)[][]=[["From","To","Currency"],[report.from,report.to,report.currency],["Metric","Count"],
    ["Appointments",report.activity.visits],["Completed visits",report.activity.completed],["No-shows",report.activity.noShow],
    ["First-time patients",report.activity.newPatients],["Returning patients",report.activity.returning],["Package sessions",report.activity.packageSessions]];
  if(report.lead)rows.push(["Website inquiries",report.lead.inquiries],["Booked inquiries",report.lead.booked]);
  if(report.financial)rows.push(["Breakdown","Name","Billed","Collected","Outstanding for billed period"],
    ["Total","All",report.totals.billed/100,report.totals.collected/100,report.totals.outstanding/100],
    ...report.series.map(row=>["Day",row.day,row.billed/100,row.collected/100,""]),
    ...[...report.doctors,...report.services,...report.methods].map(row=>[row.kind,row.label,row.billed/100,row.collected/100,row.outstanding/100]));
  return rows.map(row=>row.map(csvCell).join(",")).join("\r\n")+"\r\n";
}
