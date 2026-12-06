import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./styles.css";
import "./stitch.css";

export const metadata:Metadata={title:{default:"ClinicOS",template:"%s | ClinicOS"},description:"Clinic operations and patient booking."};
export default function Root({children}:{children:ReactNode}) {return <html lang="en"><body><a className="skip" href="#main">Skip to content</a>{children}</body></html>;}

