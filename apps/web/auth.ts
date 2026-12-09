import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { revokeSession,signInAccount } from "@clinicos/core";

declare module "next-auth" { interface Session { sessionId?:string } }

export const {handlers,auth,signIn,signOut}=NextAuth({
  trustHost:process.env.CLINICOS_EDGE_KEY||process.env.AUTH_TRUST_HOST==="true"?true:undefined,
  ...(process.env.CLINICOS_EDGE_KEY?{useSecureCookies:true}:{}),
  session:{strategy:"jwt",maxAge:8*3600},
  providers:[Credentials({
    credentials:{email:{label:"Email",type:"email"},password:{label:"Password",type:"password"}},
    authorize:signInAccount,
  })],
  callbacks:{
    jwt({token,user}) {
      if (user&&"sessionId" in user) token.sid=user.sessionId;
      return token;
    },
    session({session,token}) {
      if (typeof token.sid==="string") session.sessionId=token.sid;
      return session;
    },
  },
  events:{ async signOut(message) {
    if ("token" in message&&typeof message.token?.sid==="string") await revokeSession(message.token.sid);
  }},
  pages:{signIn:"/sign-in"},
});
