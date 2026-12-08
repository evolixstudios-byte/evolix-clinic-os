import pg from "pg";
import { z } from "zod";
import { hashPassword, platformOwnerPassword } from "../../core/src/password";

const credentials=z.object({email:z.email().transform((email)=>email.toLowerCase()),name:z.string().min(2).max(100),password:platformOwnerPassword}).parse({
 email:process.env.CLINICOS_BOOTSTRAP_EMAIL,name:process.env.CLINICOS_BOOTSTRAP_NAME,password:process.env.CLINICOS_BOOTSTRAP_PASSWORD,
});
const database=process.env.CLINICOS_MIGRATION_DATABASE_URL;
if(!database)throw new Error("Set CLINICOS_MIGRATION_DATABASE_URL to provision the platform owner.");
const client=new pg.Client({connectionString:database});
await client.connect();
try{
 await client.query("BEGIN");
 await client.query("SELECT pg_advisory_xact_lock(604019)");
 const existing=await client.query<{email:string}>("SELECT email FROM users WHERE platform_role='platform_owner'");
 if(existing.rowCount){
   if(!existing.rows.some((user)=>user.email===credentials.email))throw new Error("The platform owner has already been created.");
 }else{
   await client.query("INSERT INTO users(email,name,password_hash,platform_role) VALUES($1,$2,$3,'platform_owner')",[credentials.email,credentials.name,hashPassword(credentials.password)]);
 }
 await client.query("COMMIT");
 console.log("Platform owner account is ready.");
}catch(error){
 await client.query("ROLLBACK");
 throw error;
}finally{await client.end();}
