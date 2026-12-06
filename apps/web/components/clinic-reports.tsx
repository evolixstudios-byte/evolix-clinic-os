import {CalendarCheck,ChartNoAxesCombined,Receipt,Wallet} from "lucide-react";
import type {clinicReports} from "@clinicos/core";
import {Empty,Field,Money,statusLabel} from "./ui";

type Report=Awaited<ReturnType<typeof clinicReports>>;
function Breakdown({title,rows,currency}:{title:string;rows:Report["services"];currency:string}){
  return <section className="panel" aria-label={title}><h2>{title}</h2>{rows.length?<div className="table-scroll"><table>
    <thead><tr><th>Name</th><th>Billed</th><th>Collected</th><th>Outstanding</th></tr></thead><tbody>{rows.map(row=><tr key={row.key}><th scope="row">{row.label}</th>
    <td><Money value={row.billed} currency={currency}/></td><td><Money value={row.collected} currency={currency}/></td>
    <td><Money value={row.outstanding} currency={currency}/></td></tr>)}</tbody></table></div>:<Empty>No billing activity in this period.</Empty>}</section>;
}

export function ClinicReports({clinicId,report}:{clinicId:string;report:Report}){
  const activity=report.activity;
  const currency=report.currency;
  const points=report.series.length<=14?report.series:report.series.filter((_,index)=>index%Math.ceil(report.series.length/14)===0).map(row=>{
    const width=Math.ceil(report.series.length/14);
    const index=report.series.indexOf(row);
    const block=report.series.slice(index,index+width);
    return {day:row.day,billed:block.reduce((sum,entry)=>sum+entry.billed,0),collected:block.reduce((sum,entry)=>sum+entry.collected,0)};
  });
  const max=Math.max(1,...points.map(row=>Math.max(row.billed,row.collected)));
  const percent=new Intl.NumberFormat("en-IN",{style:"percent",maximumFractionDigits:1});
  const decidedVisits=activity.completed+activity.noShow;
  const money=(value:number)=><Money value={value} currency={currency}/>;
  const simpleDate=(day:string)=>new Intl.DateTimeFormat("en-IN",{day:"numeric",month:"short",timeZone:"UTC"}).format(new Date(day+"T00:00:00Z"));
  const query=new URLSearchParams({from:report.from,to:report.to,...(report.branch?{branch:report.branch}:{})});
  return <div className="panel-stack">
    <section className="panel"><div className="panel-heading"><h2>Report period</h2><a className="button quiet" href={"/api/reports/"+clinicId+"?"+query.toString()}>Download CSV</a></div>
      <form className="report-filters" method="get"><Field label="From date"><input name="from" type="date" defaultValue={report.from} required/></Field>
        <Field label="To date"><input name="to" type="date" defaultValue={report.to} required/></Field>
        <Field label="Report location"><select name="branch" defaultValue={report.branch??""}><option value="">All accessible locations</option>
          {report.branches.map(branch=><option value={branch.id} key={branch.id}>{branch.name}</option>)}</select></Field>
        <button className="button primary">Apply filters</button></form>{report.warning&&<p role="alert" className="notice error">{report.warning}</p>}</section>
    {report.financial&&<><div className="metrics" aria-label="Revenue totals">
      <div className="metric"><Receipt size={18}/><span>Billed in period</span><strong>{money(report.totals.billed)}</strong></div>
      <div className="metric"><Wallet size={18}/><span>Collected in period</span><strong>{money(report.totals.collected)}</strong></div>
      <div className="metric"><ChartNoAxesCombined size={18}/><span>Outstanding on period invoices</span><strong>{money(report.totals.outstanding)}</strong></div>
    </div>
    <section className="panel" aria-label="Revenue chart"><h2>Billed and collected</h2><p>{points.length===report.series.length?"By day":"Grouped into consecutive periods"} · invoice date for billed amounts, payment date for collections</p>
      {!report.totals.billed&&!report.totals.collected?<Empty>No revenue activity in this period.</Empty>:<>
        <div className="revenue-key"><span>Billed</span><span>Collected</span></div>
        <ol className="revenue-chart" style={{gridTemplateColumns:`repeat(${points.length},minmax(0,1fr))`}}>{points.map(row=><li key={row.day}
          aria-label={simpleDate(row.day)+", billed "+row.billed/100+", collected "+row.collected/100+" "+currency}>
          <div className="revenue-bars" aria-hidden><span style={{height:row.billed/max*100+"%"}}/><span style={{height:row.collected/max*100+"%"}}/></div>
          <small>{simpleDate(row.day)}</small></li>)}</ol></>}
    </section>
    <div className="portal-columns"><Breakdown title="Revenue by doctor" rows={report.doctors} currency={currency}/><Breakdown title="Revenue by service" rows={report.services} currency={currency}/></div>
    <section className="panel"><h2>Collections by payment method</h2>{report.methods.length?<ul className="operational-metrics">{report.methods.map(method=><li key={method.key}>{statusLabel(method.label)} <strong>{money(method.collected)}</strong></li>)}</ul>:<Empty>No payments were recorded in this period.</Empty>}</section></>}
    <section className="panel" aria-label="Appointment activity"><div className="panel-heading"><h2>Appointment activity</h2><CalendarCheck size={20}/></div>
      <ul className="operational-metrics"><li>Appointments <strong>{activity.visits}</strong></li><li>Completed <strong>{activity.completed}</strong></li><li>No-shows <strong>{activity.noShow}</strong></li>
        <li>No-show rate <strong>{decidedVisits?percent.format(activity.noShow/decidedVisits):"—"}</strong></li>
        <li>First-time patients <strong>{activity.newPatients}</strong></li><li>Returning patients <strong>{activity.returning}</strong></li><li>Package sessions <strong>{activity.packageSessions}</strong></li>
        {report.lead&&<><li>Website inquiries <strong>{report.lead.inquiries}</strong></li><li>Bookings from inquiries <strong>{report.lead.booked}</strong></li>
          <li>Inquiry conversion rate <strong>{report.lead.inquiries?percent.format(report.lead.booked/report.lead.inquiries):"—"}</strong></li></>}</ul>
    </section>
  </div>;
}
