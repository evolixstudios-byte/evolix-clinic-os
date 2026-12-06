import type {GetServerSideProps,PageConfig} from "next";
import Head from "next/head";
import {WebsiteFrame,WebsiteHome} from "../../components/website-page";
import {publicOrigin} from "../../lib/hosts";
import type {loadPublishedSite} from "../../lib/published-site";

type Properties={data:NonNullable<Awaited<ReturnType<typeof loadPublishedSite>>>;canonical:string};

// The landing page is server-rendered. Interactive booking and account routes still use the App Router.
export const config:PageConfig={unstable_runtimeJS:false};

export const getServerSideProps:GetServerSideProps<Properties>=async({req})=>{
  const loader=await import("../../lib/published-site");
  const data=await loader.loadPublishedSite(req.headers.host??null);
  if(!data)return {notFound:true};
  const primaryHost=data.primaryHost??data.host;
  return {props:{data:{...data,primaryHost},canonical:publicOrigin(primaryHost)+"/"}};
};

export default function Home({data,canonical}:Properties){
  const {clinic,site}=data;
  return <>
    <Head>
      <title>{site.seoTitle||clinic.name}</title>
      <meta name="description" content={site.seoDescription||site.intro}/>
      <link rel="canonical" href={canonical}/>
      {process.env.NODE_ENV==="production"&&<script src="/media/site-navigation.js" defer/>}
    </Head>
    <WebsiteFrame data={data}><WebsiteHome data={data}/></WebsiteFrame>
  </>;
}
