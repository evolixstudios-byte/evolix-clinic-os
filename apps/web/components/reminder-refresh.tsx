"use client";

import {useEffect} from "react";
import {useRouter} from "next/navigation";

export function RefreshReminder({scheduledAt}:{scheduledAt:number}){
  const router=useRouter();
  useEffect(()=>{
    const remaining=scheduledAt-Date.now();
    if(remaining>60000)return;
    const timer=setInterval(()=>router.refresh(),Math.max(5000,remaining+1000));
    return ()=>clearInterval(timer);
  },[router,scheduledAt]);
  return null;
}

