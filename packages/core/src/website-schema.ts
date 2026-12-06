import {themeKeys} from "@clinicos/packs";
import {z} from "zod";

export const sectionKinds=["hero","department_grid","doctor_directory","service_list","timings_card","appointment_cta",
  "announcement","rich_text","image_text_split","faq_accordion","gallery_grid"] as const;
export const websiteImage=z.string().trim().max(400).refine(value=>{
  if(!value||/^\/media\/[a-zA-Z0-9_-]+\.(webp|jpg|jpeg|png|avif)$/.test(value))return true;
  const url=URL.parse(value);
  return !!url&&url.protocol==="https:"&&!url.username&&!url.password;
},"Use a clinic media path or an HTTPS image URL.");

const text=(max:number)=>z.string().trim().max(max);
const image=z.object({url:websiteImage,alt:text(160)});
const sectionSchema=z.object({
  type:z.enum(sectionKinds),visible:z.boolean(),variant:z.enum(["default","plain","image-left"]).default("default"),
  heading:text(120).default(""),text:text(1500).default(""),image:image.optional(),
  questions:z.array(z.object({question:text(160),answer:text(550)})).max(6).default([]),
  images:z.array(image).max(6).default([]),
});

export const websiteSchema=z.object({
  theme:z.enum(themeKeys),headline:text(120).min(2),intro:text(1800),hero:websiteImage,heroAlt:text(160).default(""),
  seoTitle:text(70).default(""),seoDescription:text(170).default(""),
  sections:z.array(sectionSchema).max(sectionKinds.length).refine(sections=>new Set(sections.map(section=>section.type)).size===sections.length,"Use each section once."),
});
export type WebsiteContent=z.infer<typeof websiteSchema>;
export type WebsiteSection=WebsiteContent["sections"][number];

export const publicationSchema=websiteSchema.superRefine((site,context)=>{
  if(!site.sections.some(section=>section.visible))context.addIssue({code:"custom",message:"Show at least one section before publishing."});
  if(site.sections.some(section=>section.visible&&section.type==="hero"&&section.variant!=="plain")&&site.hero&&!site.heroAlt){
    context.addIssue({code:"custom",message:"Describe the hero image before publishing."});
  }
  for(const section of site.sections.filter(item=>item.visible)){
    if(["announcement","rich_text","image_text_split","faq_accordion","gallery_grid"].includes(section.type)&&!section.heading){
      context.addIssue({code:"custom",message:"Enter a heading for each visible custom section."});
    }
    if(section.type==="image_text_split"&&(!section.image?.url||!section.image.alt)){
      context.addIssue({code:"custom",message:"Add an image and alternative text to the image and text section."});
    }
    if(section.type==="faq_accordion"&&(!section.questions.length||section.questions.some(item=>!item.question||!item.answer))){
      context.addIssue({code:"custom",message:"Add a question and answer for every FAQ entry."});
    }
    if(section.type==="gallery_grid"&&(!section.images.length||section.images.some(item=>!item.url||!item.alt))){
      context.addIssue({code:"custom",message:"Add a URL and alternative text for every gallery image."});
    }
  }
});
