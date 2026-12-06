import type {ReactNode} from "react";
import {WebsiteFrame} from "../../components/website-page";
import {loadSite} from "../../lib/site";

export async function generateMetadata(){
  const {clinic,site}=await loadSite();
  return {title:{absolute:site.seoTitle||clinic.name},description:site.seoDescription||site.intro};
}
export default async function Layout({children}:{children:ReactNode}){
  return <WebsiteFrame data={await loadSite()}>{children}</WebsiteFrame>;
}
