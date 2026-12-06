import {randomUUID} from "node:crypto";
import type {inventoryWorkspace} from "@clinicos/core";
import {ActionForm,Dialog} from "./actions";
import {Empty,Field,Money,dateTime,statusLabel} from "./ui";

type Inventory=Awaited<ReturnType<typeof inventoryWorkspace>>;
const groups=["medicine","consumable","equipment","other"];

export function InventoryWorkspace({clinicId,data}:{clinicId:string;data:Inventory}){
  if(!data.enabled)return <section className="panel"><h2>Inventory</h2><Empty>Inventory is included with Pro.</Empty></section>;
  return <div className="panel-stack">
    <div className="metrics" aria-label="Stock indicators">
      <div className="metric"><span>Active stock items</span><strong>{data.items.filter(item=>item.usable+item.expired>0).length}</strong></div>
      <div className="metric"><span>At or below reorder level</span><strong>{data.items.filter(item=>item.usable<=item.reorder).length}</strong></div>
      <div className="metric"><span>Items with batches expiring in 30 days</span><strong>{data.items.filter(item=>item.expiring>0).length}</strong></div>
      {data.canValue&&<div className="metric"><span>Usable stock value</span><strong><Money value={data.items.reduce((sum,item)=>sum+(item.value??0),0)} currency={data.currency}/></strong></div>}
    </div>
    <section className="panel" aria-label="Stock catalogue">
      <div className="panel-heading"><div><h2>Stock catalogue</h2><p>Usable quantities exclude expired batches.</p></div>
        <form className="filters" method="get"><Field label="Inventory location"><select name="branch" defaultValue={data.branch??""}><option value="">All accessible locations</option>
          {data.branches.map(branch=><option key={branch.id} value={branch.id}>{branch.name}</option>)}</select></Field><button className="button quiet">Apply</button></form></div>
      {data.canWrite&&<div className="row">
        <Dialog trigger="Add stock item" title="Add stock item"><ActionForm action="inventory.item" clinicId={clinicId} submit="Save stock item" reset>
          <Field label="Item name"><input name="name" required maxLength={120}/></Field>
          <Field label="SKU"><input name="sku" required maxLength={40}/></Field>
          <Field label="Category"><select name="category" defaultValue="consumable">{groups.map(group=><option value={group} key={group}>{statusLabel(group)}</option>)}</select></Field>
          <div className="form-grid"><Field label="Unit"><input name="unit" required maxLength={30} placeholder="Box, pack or piece"/></Field>
            <Field label="Reorder level"><input name="reorder" type="number" required min={0} max={100000}/></Field></div>
        </ActionForm></Dialog>
        {data.items.length>0&&data.branches.length>0&&<Dialog trigger="Receive stock" title="Receive stock"><ActionForm action="inventory.receive" clinicId={clinicId} submit="Save stock receipt" numbers={["cost"]}>
          <input type="hidden" name="requestId" value={randomUUID()}/>
          <Field label="Stock item"><select name="itemId" required>{data.items.map(item=><option value={item.id} key={item.id}>{item.name}</option>)}</select></Field>
          <Field label="Stock location"><select name="branchId" defaultValue={data.branch??data.branches[0].id} required>{data.branches.map(branch=><option value={branch.id} key={branch.id}>{branch.name}</option>)}</select></Field>
          <div className="form-grid"><Field label="Batch number"><input name="batch" required maxLength={50}/></Field><Field label="Quantity received"><input name="quantity" type="number" min={1} max={100000} required/></Field>
            <Field label="Expiry date (optional)"><input name="expiresOn" type="date" min={data.today}/></Field>
            <Field label={"Unit cost ("+data.currency+")"}><input name="cost" type="number" min="0" max="1000000" step="0.01" required/></Field></div>
          <Field label="Receipt reference or reason"><input name="reason" required maxLength={180}/></Field>
        </ActionForm></Dialog>}
      </div>}
      {data.items.length?<div className="table-scroll"><table><thead><tr><th>Item</th><th>Usable</th><th>Reorder at</th><th>Expiring soon</th><th>Expired</th>{data.canValue&&<th>Stock value</th>}</tr></thead>
      <tbody>{data.items.map(item=><tr key={item.id}><th scope="row">{item.name}<span className="subtext">{item.sku} · {statusLabel(item.category)}</span></th>
        <td>{item.usable} {item.unit}{item.usable<=item.reorder&&<span className="tag stock-low" data-status="ordered">Low stock</span>}</td><td>{item.reorder}</td>
        <td>{item.expiring}</td><td>{item.expired}</td>{data.canValue&&<td><Money value={item.value??0} currency={data.currency}/></td>}</tr>)}</tbody></table></div>:<Empty>Add an item to start recording batches.</Empty>}
    </section>
    <section className="panel" aria-label="Stock batches"><h2>Stock batches</h2>
      {data.batches.length?<div className="table-scroll"><table><thead><tr><th>Item and batch</th><th>Location</th><th>Expiry</th><th>On hand</th>{data.canWrite&&<th>Action</th>}</tr></thead>
      <tbody>{data.batches.map(batch=><tr key={batch.id}>
        <th scope="row">{batch.name}<span className="subtext">{batch.number}</span></th><td>{batch.branch}</td><td>{batch.expiry??"—"}
          {batch.expiry&&batch.expiry<data.today&&<span className="tag stock-low" data-status="failed">Expired</span>}</td><td>{batch.quantity} {batch.unit}</td>
        {data.canWrite&&<td><Dialog trigger="Record movement" title={"Stock movement · "+batch.number}>
          <ActionForm action="inventory.move" clinicId={clinicId} submit="Save stock movement">
            <input type="hidden" name="requestId" value={randomUUID()}/><input type="hidden" name="batchId" value={batch.id}/>
            <Field label="Movement type"><select name="kind"><option value="used">Used in clinic</option><option value="waste">Waste</option><option value="correction">Stock correction</option></select></Field>
            <Field label="Quantity change (negative to remove)"><input name="delta" type="number" required min={-100000} max={100000}/></Field>
            <Field label="Reason"><input name="reason" required maxLength={180}/></Field>
            <Field label="Completed visit (used stock only)"><select name="appointment"><option value="">No linked visit</option>
              {data.visits.filter(visit=>visit.branchId===batch.branchId).map(visit=><option value={visit.id} key={visit.id}>
                {visit.id.slice(0,8).toUpperCase()} · {visit.service} · {dateTime(visit.date,data.timezone)}</option>)}</select></Field>
          </ActionForm></Dialog></td>}</tr>)}</tbody></table></div>:<Empty>No batches with stock at this location.</Empty>}
    </section>
    <section className="panel" aria-label="Stock movement history"><h2>Recent stock movements</h2>
      {data.movements.length?<div className="table-scroll"><table><thead><tr><th>Item and batch</th><th>Location</th><th>Movement</th><th>Change</th><th>Reason</th><th>Recorded</th></tr></thead><tbody>
        {data.movements.map(move=><tr key={move.id}><th scope="row">{move.name}<span className="subtext">{move.number}</span></th><td>{move.branch}</td><td>{statusLabel(move.kind)}</td>
          <td>{move.delta>0?"+":""}{move.delta}</td><td>{move.reason}{move.appointment&&<span className="subtext">Visit {move.appointment.slice(0,8).toUpperCase()}</span>}</td><td>{dateTime(move.date,data.timezone)}</td></tr>)}</tbody></table></div>:<Empty>No stock movements have been recorded.</Empty>}
    </section>
  </div>;
}
