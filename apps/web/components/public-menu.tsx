"use client";

import {Menu} from "lucide-react";
import type {ReactNode} from "react";

export function PublicMenu({children}:{children:ReactNode}){
  return <details className="public-menu" onClick={event=>{
    if(event.target instanceof Element&&event.target.closest("a"))event.currentTarget.open=false;
  }}><summary aria-label="Open navigation"><Menu size={22} aria-hidden/></summary>
    <nav aria-label="Mobile patient website">{children}</nav>
  </details>;
}
