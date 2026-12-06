import {database} from "@clinicos/db";

export async function GET(){
  const headers={"Cache-Control":"no-store"};
  try{
    await database().$queryRaw`SELECT 1`;
    return Response.json({status:"ready"},{headers});
  }catch{
    return Response.json({status:"unavailable"},{status:503,headers});
  }
}
