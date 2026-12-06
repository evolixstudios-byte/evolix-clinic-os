import { createHash } from "node:crypto";
import { check } from "./access";

export const clinicalFileLimit=5*1024*1024;

export function validateClinicalFile(filename:string,type:string,input:Uint8Array) {
  check(input.byteLength>0,400,"Choose a file to attach.");
  check(input.byteLength<=clinicalFileLimit,413,"Clinical attachments are limited to 5 MB.");
  const bytes=Buffer.from(input);
  const mime = bytes.subarray(0,5).equals(Buffer.from("%PDF-")) ? "application/pdf"
    : bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])) ? "image/png"
    : bytes.subarray(0,3).equals(Buffer.from([255,216,255])) ? "image/jpeg" : null;
  check(mime && (!type || type==="application/octet-stream" || type===mime),400,"Attach a PDF, PNG or JPEG with a matching file type.");
  const normalized=filename.split(/[/\\]/).at(-1)??"";
  const printable=Array.from(normalized).filter(char=>{
    const code=char.codePointAt(0)!;
    return (code>=32&&code<127)||(code>=160&&(code<0xd800||code>0xdfff));
  }).join("").trim();
  const name=Array.from(printable).slice(0,160).join("");
  check(name && name!=="." && name!=="..",400,"The file needs a valid name.");
  const extension=name.split(".").at(-1)?.toLowerCase();
  const validExtension=mime==="image/jpeg"?extension==="jpg"||extension==="jpeg"
    : mime==="image/png"?extension==="png":extension==="pdf";
  check(name.includes(".")&&validExtension,400,"The file extension must match its content.");
  return {name,mime,bytes,sha256:createHash("sha256").update(bytes).digest("hex")};
}

