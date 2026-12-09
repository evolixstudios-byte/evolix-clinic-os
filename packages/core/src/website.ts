import type {Transaction} from "@clinicos/db";
import {z} from "zod";
import {check,clinicAction,event,log,notFound,type Actor} from "./access";
import {readDomainSettings} from "./website-domains";
import {publicationSchema,sectionKinds,websiteSchema,type WebsiteContent} from "./website-schema";

type SiteRow={id:string;theme:WebsiteContent["theme"];headline:string;intro:string;hero:string|null;publishedAt:Date|null;
  draft:unknown;revision:number;published:unknown;version:number};
const revisionInput=z.object({revision:z.number().int().min(0),content:websiteSchema});

async function siteRow(tx:Transaction,lock=false){
  const query=lock?await tx.$queryRaw<SiteRow[]>`SELECT id,theme_key AS theme,headline,intro,hero_image AS hero,published_at AS "publishedAt",
    draft_content AS draft,draft_revision AS revision,published_content AS published,published_version AS version
    FROM sites WHERE clinic_id=app_clinic() FOR UPDATE`
    :await tx.$queryRaw<SiteRow[]>`SELECT id,theme_key AS theme,headline,intro,hero_image AS hero,published_at AS "publishedAt",
    draft_content AS draft,draft_revision AS revision,published_content AS published,published_version AS version FROM sites WHERE clinic_id=app_clinic()`;
  return query[0];
}

async function liveContent(tx:Transaction,row:SiteRow){
  if(row.published)return websiteSchema.parse(row.published);
  const old=await tx.$queryRaw<{type:string;visible:boolean;content:unknown}[]>`SELECT type,is_visible AS visible,content FROM site_sections
    WHERE clinic_id=app_clinic() AND site_id=${row.id}::uuid ORDER BY sort_order`;
  const types=new Set<string>(sectionKinds);
  const sections=old.filter(section=>types.has(section.type)).map(section=>({
    ...z.object({heading:z.string().max(120).optional(),text:z.string().max(1500).optional()}).catch({}).parse(section.content),
    type:section.type,visible:section.visible,
  }));
  return websiteSchema.parse({theme:row.theme,headline:row.headline,intro:row.intro,hero:row.hero??"",sections});
}

export async function siteContent(tx:Transaction){
  const row=await siteRow(tx);
  return row?.publishedAt?liveContent(tx,row):null;
}

async function readWebsiteSettings(tx:Transaction){
  const row=await siteRow(tx);
  check(row,404,notFound);
  const live=await liveContent(tx,row);
  const draft=row.draft?websiteSchema.parse(row.draft):live;
  const versions=await tx.$queryRaw<{version:number;publishedAt:Date}[]>`SELECT version,published_at AS "publishedAt" FROM site_versions
    WHERE clinic_id=app_clinic() AND site_id=${row.id}::uuid ORDER BY version DESC LIMIT 20`;
  if(!versions.length&&row.publishedAt)versions.push({version:row.version,publishedAt:row.publishedAt});
  return {draft,revision:row.revision,version:row.publishedAt?row.version:null,publishedAt:row.publishedAt,
    hasDraft:JSON.stringify(draft)!==JSON.stringify(live),versions};
}

export function websiteSettings(actor:Actor,clinicId:string){
  return clinicAction(actor,clinicId,"website.write",readWebsiteSettings);
}

export function websiteWorkspace(actor:Actor,clinicId:string){
  return clinicAction(actor,clinicId,"website.write",async (tx,member)=>[
    await readWebsiteSettings(tx), await readDomainSettings(tx,member),
  ] as const);
}

export async function draftWebsite(tx:Transaction){
  const row=await siteRow(tx);
  check(row,404,notFound);
  return row.draft?websiteSchema.parse(row.draft):liveContent(tx,row);
}

export function saveWebsiteDraft(actor:Actor,clinicId:string,input:unknown){
  const {revision,content}=revisionInput.parse(input);
  return clinicAction(actor,clinicId,"website.write",async tx=>{
    const row=await siteRow(tx,true);
    check(row,404,notFound);
    check(row.revision===revision,409,"Another editor saved changes. Reload the website editor before saving.");
    const [saved]=await tx.$queryRaw<{revision:number}[]>`UPDATE sites SET draft_content=${JSON.stringify(content)}::jsonb,
      draft_revision=draft_revision+1 WHERE clinic_id=app_clinic() RETURNING draft_revision AS revision`;
    await log(tx,clinicId,actor.id,"site.draft_saved","site",row.id);
    await event(tx,clinicId,"site.draft_saved",{siteId:row.id,revision:saved.revision});
    return saved;
  });
}

async function publish(tx:Transaction,actor:Actor,clinicId:string,row:SiteRow,content:WebsiteContent,draft:WebsiteContent){
  if(!row.published&&row.publishedAt){
    const baseline=await liveContent(tx,row);
    await tx.$executeRaw`INSERT INTO site_versions(clinic_id,site_id,version,content,published_at)
      VALUES(app_clinic(),${row.id}::uuid,${row.version},${JSON.stringify(baseline)}::jsonb,${row.publishedAt}) ON CONFLICT DO NOTHING`;
  }
  const version=row.publishedAt?row.version+1:1;
  const [published]=await tx.$queryRaw<{id:string;revision:number;version:number;publishedAt:Date}[]>`UPDATE sites SET
    theme_key=${content.theme},headline=${content.headline},intro=${content.intro},hero_image=${content.hero||null},published_at=now(),
    published_content=${JSON.stringify(content)}::jsonb,draft_content=${JSON.stringify(draft)}::jsonb,
    published_version=${version},draft_revision=draft_revision+1 WHERE clinic_id=app_clinic()
    RETURNING id,draft_revision AS revision,published_version AS version,published_at AS "publishedAt"`;
  await tx.$executeRaw`INSERT INTO site_versions(clinic_id,site_id,version,content,published_by,published_at)
    VALUES(app_clinic(),${row.id}::uuid,${version},${JSON.stringify(content)}::jsonb,${actor.id}::uuid,${published.publishedAt})`;
  await log(tx,clinicId,actor.id,"site.published","site",row.id,{version});
  await event(tx,clinicId,"site.published",{siteId:row.id,version});
  return published;
}

export function publishWebsite(actor:Actor,clinicId:string,input:unknown){
  const {revision,content}=revisionInput.extend({content:publicationSchema}).parse(input);
  return clinicAction(actor,clinicId,"website.write",async tx=>{
    const row=await siteRow(tx,true);
    check(row,404,notFound);
    check(row.revision===revision,409,"Another editor saved changes. Reload the website editor before publishing.");
    return publish(tx,actor,clinicId,row,content,content);
  });
}

export function restoreWebsiteDraft(actor:Actor,clinicId:string,input:unknown){
  const {revision,version}=z.object({revision:z.number().int().min(0),version:z.number().int().positive()}).parse(input);
  return clinicAction(actor,clinicId,"website.write",async tx=>{
    const row=await siteRow(tx,true);
    check(row,404,notFound);
    check(row.revision===revision,409,"Another editor saved changes. Reload the website editor before restoring.");
    const [saved]=await tx.$queryRaw<{content:unknown}[]>`SELECT content FROM site_versions
      WHERE clinic_id=app_clinic() AND site_id=${row.id}::uuid AND version=${version}`;
    check(saved||(row.publishedAt&&version===row.version),404,notFound);
    const content=saved?websiteSchema.parse(saved.content):await liveContent(tx,row);
    const [updated]=await tx.$queryRaw<{revision:number}[]>`UPDATE sites SET draft_content=${JSON.stringify(content)}::jsonb,
      draft_revision=draft_revision+1 WHERE clinic_id=app_clinic() RETURNING draft_revision AS revision`;
    await log(tx,clinicId,actor.id,"site.version_loaded","site",row.id,{version});
    await event(tx,clinicId,"site.version_loaded",{siteId:row.id,version,revision:updated.revision});
    return {content,revision:updated.revision};
  });
}

export async function publishLegacySite(tx:Transaction,actor:Actor,clinicId:string,change:Pick<WebsiteContent,"theme"|"headline"|"intro"|"hero">){
  const row=await siteRow(tx,true);
  check(row,404,notFound);
  const live=await liveContent(tx,row);
  const draft=row.draft?websiteSchema.parse(row.draft):live;
  const heroAlt=change.hero===live.hero?live.heroAlt:"";
  return publish(tx,actor,clinicId,row,{...live,...change,heroAlt},{...draft,...change,heroAlt});
}
