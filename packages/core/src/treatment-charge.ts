import {check} from "./access";

export function sessionCharge(item:{
  name:string;price:number;tax:number;offer:{name:string;price:number;sessions:number}|null;
  balance:{paid:boolean;active:boolean;used:number;total:number}|null;
}) {
  if(!item.offer)return {description:item.name,price:item.price,tax:item.tax};
  if(!item.balance)return {description:item.offer.name,price:item.offer.price,tax:item.tax};
  check(item.balance.paid,409,"Settle the package invoice before completing another covered session.");
  check(item.balance.active&&item.balance.used<item.balance.total,409,"This package has expired or has no sessions remaining.");
  return {description:item.name+" - covered by "+item.offer.name,price:0,tax:0};
}

