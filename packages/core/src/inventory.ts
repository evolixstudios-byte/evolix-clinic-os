import {DateTime} from "luxon";
import type {Transaction} from "@clinicos/db";
import {z} from "zod";
import {check,checkBranch,clinicAction,event,log,notFound,type Actor} from "./access";

export const stockCategories=["medicine","consumable","equipment","other"] as const;
const units=z.coerce.number().int().min(1).max(100000);
const optionalDate=z.union([z.iso.date(),z.literal("")]).default("");
const itemInput=z.object({sku:z.string().trim().toUpperCase().regex(/^[A-Z0-9][A-Z0-9._-]{0,39}$/, "Use up to 40 letters, numbers, dots, or dashes for the SKU."),
  name:z.string().trim().min(2).max(120),category:z.enum(stockCategories),unit:z.string().trim().min(1).max(30),reorder:z.coerce.number().int().min(0).max(100000)});
const receiveInput=z.object({itemId:z.uuid(),branchId:z.uuid(),requestId:z.uuid(),batch:z.string().trim().min(1).max(50),quantity:units,
  expiresOn:optionalDate,cost:z.coerce.number().int().min(0).max(100000000),reason:z.string().trim().min(2).max(180)});
const movementInput=z.object({batchId:z.uuid(),requestId:z.uuid(),kind:z.enum(["used","waste","correction"]),
  delta:z.coerce.number().int().min(-100000).max(100000),reason:z.string().trim().min(2).max(180),appointment:z.union([z.uuid(),z.literal("")]).default("")});

export function stockAfterMove(current:number,delta:number,kind:string,expired:boolean){
  check(Number.isInteger(delta)&&delta!==0,400,"Enter a non-zero number of whole units.");
  check(!["used","waste"].includes(kind)||delta<0,400,"Use or waste must remove units.");
  check(kind!=="used"||!expired,409,"Expired stock cannot be used.");
  const next=current+delta;
  check(next>=0&&next<=1000000,409,"The resulting batch quantity is outside the available range.");
  return next;
}

async function inventoryClinic(tx:Transaction){
  const [clinic]=await tx.$queryRaw<{timezone:string;currency:string;enabled:boolean}[]>`SELECT c.timezone,trim(c.currency) AS currency,(p.key='pro') AS enabled
    FROM clinics c JOIN plans p ON p.id=c.plan_id WHERE c.id=app_clinic()`;
  return clinic;
}

export function inventoryWorkspace(actor:Actor,clinicId:string,filter?:string){
  return clinicAction(actor,clinicId,"inventory.read",async(tx,member)=>{
    const clinic=await inventoryClinic(tx);
    const selected=z.uuid().safeParse(filter);
    const branch=selected.success?selected.data:null;
    if(branch)checkBranch(member,branch);
    const branches=await tx.$queryRaw<{id:string;name:string}[]>`SELECT id,name FROM branches WHERE clinic_id=app_clinic()
      AND (cardinality(${member.branchIds}::uuid[])=0 OR id=ANY(${member.branchIds}::uuid[])) ORDER BY is_main DESC,name`;
    check(!branch||branches.some(row=>row.id===branch),404,"This location is unavailable.");
    const today=DateTime.now().setZone(clinic.timezone).toISODate()!;
    const canWrite=clinic.enabled&&member.permissions.includes("inventory.write");
    const canValue=["clinic_owner","clinic_admin","accountant"].includes(member.role);
    const items=clinic.enabled?await tx.$queryRaw<{id:string;name:string;sku:string;category:string;unit:string;reorder:number;
      usable:number;expired:number;expiring:number;value:number|null}[]>`SELECT i.id,i.name,i.sku,i.category,i.unit,i.reorder_level AS reorder,
      COALESCE(sum(b.quantity) FILTER(WHERE b.expires_on IS NULL OR b.expires_on>=${today}::date),0)::float8 AS usable,
      COALESCE(sum(b.quantity) FILTER(WHERE b.expires_on<${today}::date),0)::float8 AS expired,
      COALESCE(sum(b.quantity) FILTER(WHERE b.expires_on BETWEEN ${today}::date AND ${today}::date+30),0)::float8 AS expiring,
      CASE WHEN ${canValue} THEN COALESCE(sum(b.quantity::bigint*b.cost_minor) FILTER(WHERE b.expires_on IS NULL OR b.expires_on>=${today}::date),0)::float8 END AS value
      FROM inventory_items i LEFT JOIN stock_batches b ON b.clinic_id=i.clinic_id AND b.item_id=i.id
      AND (cardinality(${member.branchIds}::uuid[])=0 OR b.branch_id=ANY(${member.branchIds}::uuid[]))
      AND (${branch}::uuid IS NULL OR b.branch_id=${branch}::uuid)
      WHERE i.clinic_id=app_clinic() GROUP BY i.clinic_id,i.id ORDER BY i.name`:[];
    const batches=clinic.enabled?await tx.$queryRaw<{id:string;name:string;unit:string;branch:string;branchId:string;number:string;quantity:number;expiry:string|null}[]>`
      SELECT b.id,i.name,i.unit,l.name AS branch,b.branch_id AS "branchId",b.batch_number AS number,b.quantity,b.expires_on::text AS expiry FROM stock_batches b
      JOIN inventory_items i ON i.clinic_id=b.clinic_id AND i.id=b.item_id JOIN branches l ON l.clinic_id=b.clinic_id AND l.id=b.branch_id
      WHERE b.clinic_id=app_clinic() AND b.quantity>0 AND (cardinality(${member.branchIds}::uuid[])=0 OR b.branch_id=ANY(${member.branchIds}::uuid[]))
      AND (${branch}::uuid IS NULL OR b.branch_id=${branch}::uuid) ORDER BY i.name,b.expires_on NULLS LAST,b.batch_number`:[];
    const movements=clinic.enabled?await tx.$queryRaw<{id:string;name:string;number:string;branch:string;kind:string;delta:number;reason:string;date:Date;appointment:string|null}[]>`
      SELECT m.id,i.name,b.batch_number AS number,l.name AS branch,m.kind,m.delta,m.reason,m.recorded_at AS date,m.appointment_id AS appointment
      FROM stock_movements m JOIN stock_batches b ON b.clinic_id=m.clinic_id AND b.id=m.batch_id
      JOIN inventory_items i ON i.clinic_id=b.clinic_id AND i.id=b.item_id JOIN branches l ON l.clinic_id=m.clinic_id AND l.id=m.branch_id
      WHERE m.clinic_id=app_clinic() AND (cardinality(${member.branchIds}::uuid[])=0 OR m.branch_id=ANY(${member.branchIds}::uuid[]))
        AND (${branch}::uuid IS NULL OR m.branch_id=${branch}::uuid) ORDER BY m.recorded_at DESC LIMIT 50`:[];
    const visits=canWrite?await tx.$queryRaw<{id:string;branchId:string;date:Date;service:string}[]>`SELECT a.id,a.branch_id AS "branchId",a.starts_at AS date,s.name AS service
      FROM appointments a JOIN services s ON s.clinic_id=a.clinic_id AND s.id=a.service_id WHERE a.clinic_id=app_clinic() AND a.status='completed'
      AND (cardinality(${member.branchIds}::uuid[])=0 OR a.branch_id=ANY(${member.branchIds}::uuid[]))
      AND (${branch}::uuid IS NULL OR a.branch_id=${branch}::uuid) ORDER BY a.starts_at DESC LIMIT 100`:[];
    return {...clinic,branch,branches,canWrite,canValue,items,batches,movements,today,visits};
  });
}

export function addInventoryItem(actor:Actor,clinicId:string,input:unknown){
  const data=itemInput.parse(input);
  return clinicAction(actor,clinicId,"inventory.write",async tx=>{
    check((await inventoryClinic(tx)).enabled,403,"Inventory is available on the Pro plan.");
    const [item]=await tx.$queryRaw<{id:string}[]>`INSERT INTO inventory_items(clinic_id,sku,name,category,unit,reorder_level)
      VALUES(app_clinic(),${data.sku},${data.name},${data.category},${data.unit},${data.reorder}) RETURNING id`;
    await log(tx,clinicId,actor.id,"stock.item_created","inventory_item",item.id);
    await event(tx,clinicId,"stock.item_created",{itemId:item.id});
    return item;
  });
}

async function lockItem(tx:Transaction,itemId:string){
  const [item]=await tx.$queryRaw<{reorder:number}[]>`SELECT reorder_level AS reorder FROM inventory_items
    WHERE clinic_id=app_clinic() AND id=${itemId}::uuid FOR UPDATE`;
  check(item,404,notFound);
  return item.reorder;
}

async function recordMove(tx:Transaction,actor:Actor,clinicId:string,move:{batchId:string;itemId:string;branchId:string;requestId:string;
  kind:string;delta:number;reason:string;appointment?:string;quantity:number;expiry:string|null;today:string;reorder:number}){
  const [prior]=await tx.$queryRaw<{id:string;batchId:string;kind:string;delta:number;reason:string;appointment:string|null}[]>`SELECT id,batch_id AS "batchId",kind,delta,reason,appointment_id AS appointment FROM stock_movements
    WHERE clinic_id=app_clinic() AND request_id=${move.requestId}::uuid`;
  if(prior){
    check(prior.batchId===move.batchId&&prior.kind===move.kind&&prior.delta===move.delta&&prior.reason===move.reason&&prior.appointment===(move.appointment||null),409,"This stock request was already used.");
    return {id:prior.id};
  }
  const next=stockAfterMove(move.quantity,move.delta,move.kind,!!move.expiry&&move.expiry<move.today);
  await tx.$executeRaw`UPDATE stock_batches SET quantity=${next} WHERE clinic_id=app_clinic() AND id=${move.batchId}::uuid`;
  const [entry]=await tx.$queryRaw<{id:string}[]>`INSERT INTO stock_movements(clinic_id,batch_id,branch_id,request_id,kind,delta,reason,appointment_id,recorded_by)
    VALUES(app_clinic(),${move.batchId}::uuid,${move.branchId}::uuid,${move.requestId}::uuid,${move.kind},${move.delta},${move.reason},${move.appointment||null}::uuid,${actor.id}::uuid) RETURNING id`;
  await log(tx,clinicId,actor.id,"stock.moved","stock_movement",entry.id,{kind:move.kind,delta:move.delta});
  await event(tx,clinicId,"stock.moved",{movementId:entry.id,itemId:move.itemId,branchId:move.branchId});
  if(move.delta<0&&(!move.expiry||move.expiry>=move.today)){
    const [stock]=await tx.$queryRaw<{quantity:number}[]>`SELECT COALESCE(sum(quantity),0)::float8 AS quantity FROM stock_batches
      WHERE clinic_id=app_clinic() AND item_id=${move.itemId}::uuid AND branch_id=${move.branchId}::uuid AND (expires_on IS NULL OR expires_on>=${move.today}::date)`;
    if(stock.quantity<=move.reorder&&stock.quantity-move.delta>move.reorder)await event(tx,clinicId,"stock.low",{itemId:move.itemId,branchId:move.branchId,quantity:stock.quantity});
  }
  return entry;
}

export function receiveStock(actor:Actor,clinicId:string,input:unknown){
  const data=receiveInput.parse(input);
  return clinicAction(actor,clinicId,"inventory.write",async(tx,member)=>{
    const clinic=await inventoryClinic(tx);
    check(clinic.enabled,403,"Inventory is available on the Pro plan.");
    checkBranch(member,data.branchId);
    const today=DateTime.now().setZone(clinic.timezone).toISODate()!;
    check(!data.expiresOn||data.expiresOn>=today,400,"A received batch must not be expired.");
    const reorder=await lockItem(tx,data.itemId);
    const [created]=await tx.$queryRaw<{id:string}[]>`INSERT INTO stock_batches(clinic_id,item_id,branch_id,batch_number,expires_on,quantity,cost_minor)
      VALUES(app_clinic(),${data.itemId}::uuid,${data.branchId}::uuid,${data.batch},${data.expiresOn||null}::date,0,${data.cost})
      ON CONFLICT(clinic_id,item_id,branch_id,batch_number) DO NOTHING RETURNING id`;
    const [batch]=await tx.$queryRaw<{id:string;quantity:number;expiry:string|null;cost:number}[]>`SELECT id,quantity,expires_on::text AS expiry,cost_minor AS cost FROM stock_batches
      WHERE clinic_id=app_clinic() AND item_id=${data.itemId}::uuid AND branch_id=${data.branchId}::uuid AND batch_number=${data.batch}`;
    check(created||(batch.expiry===(data.expiresOn||null)&&batch.cost===data.cost),409,"Use the original expiry and unit cost for this batch, or enter a new batch number.");
    return recordMove(tx,actor,clinicId,{...data,batchId:batch.id,quantity:batch.quantity,expiry:batch.expiry,delta:data.quantity,kind:"received",today,reorder});
  });
}

export function adjustStock(actor:Actor,clinicId:string,input:unknown){
  const data=movementInput.parse(input);
  return clinicAction(actor,clinicId,"inventory.write",async(tx,member)=>{
    const clinic=await inventoryClinic(tx);
    check(clinic.enabled,403,"Inventory is available on the Pro plan.");
    const [identity]=await tx.$queryRaw<{itemId:string;branchId:string}[]>`SELECT item_id AS "itemId",branch_id AS "branchId" FROM stock_batches
      WHERE clinic_id=app_clinic() AND id=${data.batchId}::uuid`;
    check(identity,404,notFound);
    checkBranch(member,identity.branchId);
    const reorder=await lockItem(tx,identity.itemId);
    const [batch]=await tx.$queryRaw<{quantity:number;expiry:string|null}[]>`SELECT quantity,expires_on::text AS expiry FROM stock_batches
      WHERE clinic_id=app_clinic() AND id=${data.batchId}::uuid`;
    if(data.appointment){
      const [visit]=await tx.$queryRaw<{id:string}[]>`SELECT id FROM appointments WHERE clinic_id=app_clinic() AND id=${data.appointment}::uuid
        AND branch_id=${identity.branchId}::uuid AND status='completed'`;
      check(data.kind==="used"&&visit,400,"Link used stock to a completed visit at this location.");
    }
    return recordMove(tx,actor,clinicId,{...data,...identity,...batch,today:DateTime.now().setZone(clinic.timezone).toISODate()!,reorder});
  });
}
