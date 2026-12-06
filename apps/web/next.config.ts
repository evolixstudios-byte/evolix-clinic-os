import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseEnv } from "node:util";
import type { NextConfig } from "next";

try {
  const local=parseEnv(readFileSync(resolve(process.cwd(),"../../.env.clinicos"),"utf8"));
  const runtimeKeys=["CLINICOS_DATABASE_URL","CLINICOS_DOMAIN","CLINICOS_APP_ORIGIN","CLINICOS_ADMIN_ORIGIN","CLINICOS_INTERNAL_ORIGIN","CLINICOS_PHONE_SECRET","CLINICOS_SMS_RELAY_URL","CLINICOS_S3_BUCKET","CLINICOS_S3_REGION","CLINICOS_S3_ENDPOINT","CLINICOS_S3_ACCESS_KEY_ID","CLINICOS_S3_SECRET_ACCESS_KEY","CLINICOS_S3_SESSION_TOKEN","AUTH_SECRET","AUTH_TRUST_HOST","AUTH_URL"];
  for(const key of runtimeKeys) if(process.env[key]===undefined&&local[key]!==undefined)process.env[key]=local[key];
  for(const key of ["CLINICOS_EDGE_KEY","CLINICOS_GATEWAY_ORIGIN"])if(process.env[key]===undefined&&local[key]!==undefined)process.env[key]=local[key];
  for(const key of ["CLINICOS_CUSTOM_DOMAIN_TARGET","CLINICOS_CUSTOM_DOMAIN_IPS"])if(process.env[key]===undefined&&local[key]!==undefined)process.env[key]=local[key];
  for(const key of ["CLINICOS_WHATSAPP_ACCOUNTS","CLINICOS_WHATSAPP_GRAPH_VERSION","CLINICOS_WHATSAPP_RELAY_URL"])if(process.env[key]===undefined&&local[key]!==undefined)process.env[key]=local[key];
  if(process.env.CLINICOS_RAZORPAY_ACCOUNTS===undefined&&local.CLINICOS_RAZORPAY_ACCOUNTS!==undefined)process.env.CLINICOS_RAZORPAY_ACCOUNTS=local.CLINICOS_RAZORPAY_ACCOUNTS;
}catch(error){if((error as NodeJS.ErrnoException).code!=="ENOENT")throw error;}

const config:NextConfig={
  transpilePackages:["@clinicos/db","@clinicos/core","@clinicos/packs"],
  poweredByHeader:false,
  devIndicators:false,
  skipProxyUrlNormalize:true,
  agentRules:false,
  experimental:{agentUpgrade:false},
  distDir:process.env.CLINICOS_NEXT_DIST_DIR??".next",
  allowedDevOrigins:["admin.localhost","app.localhost","*.localhost"],
};
export default config;
