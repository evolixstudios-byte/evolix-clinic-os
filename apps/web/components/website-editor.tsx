"use client";

import {useEffect,useRef,useState,type FormEvent} from "react";
import {ArrowDown,ArrowUp,ExternalLink,GripVertical,Monitor,Smartphone,Tablet} from "lucide-react";
import {themeKeys,websiteThemes} from "@clinicos/packs";
import type {WebsiteContent,WebsiteSection,websiteSettings} from "@clinicos/core";
import {callClinic} from "./actions";
import {Field} from "./ui";

const sectionLabels:Record<WebsiteSection["type"],string>={hero:"Hero",department_grid:"Departments",doctor_directory:"Doctor directory",
  service_list:"Services",timings_card:"Locations and hours",appointment_cta:"Booking call to action",announcement:"Announcement",
  rich_text:"Text section",image_text_split:"Image and text",faq_accordion:"Questions and answers",gallery_grid:"Photo gallery"};
const viewports=[{label:"Desktop",width:1160,icon:Monitor},{label:"Tablet",width:768,icon:Tablet},{label:"Phone",width:390,icon:Smartphone}] as const;
type Studio=Awaited<ReturnType<typeof websiteSettings>>;
type Feedback={error:boolean;message:string};

function SitePreview({src}:{src:string}){
  const [viewport,setViewport]=useState<(typeof viewports)[number]>(viewports[0]);
  const [width,setWidth]=useState(620);
  const element=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    const target=element.current;
    if(!target)return;
    const resize=new ResizeObserver(records=>setWidth(records[0].contentRect.width));
    resize.observe(target);
    return()=>resize.disconnect();
  },[]);
  const scale=Math.min(1,Math.max(100,width)/viewport.width);
  return <section className="panel site-preview-panel" aria-labelledby="website-preview-title">
    <div className="panel-heading"><h2 id="website-preview-title">Draft preview</h2>
      <a className="button quiet small" href={src} target="_blank" rel="noreferrer">Open full preview <ExternalLink size={14}/></a></div>
    <div className="row" role="group" aria-label="Preview device">{viewports.map(option=><button type="button" key={option.label}
      aria-pressed={viewport.label===option.label} onClick={()=>setViewport(option)} className="button quiet small preview-device">
      <option.icon size={16}/>{option.label}</button>)}</div>
    <div className="site-preview-stage" ref={element}><div className="site-preview-viewport" style={{width:viewport.width*scale}}>
      <iframe title="Private website draft preview" key={src} src={src} style={{width:viewport.width,height:560/scale,transform:`scale(${scale})`}}/>
    </div></div>
  </section>;
}

export function WebsiteEditor({clinicId,website,liveUrl}:{clinicId:string;website:Studio;liveUrl?:string}){
  const [content,setContent]=useState(website.draft);
  const [saved,setSaved]=useState(JSON.stringify(website.draft));
  const [revision,setRevision]=useState(website.revision);
  const [version,setVersion]=useState(website.version);
  const [versions,setVersions]=useState(website.versions.map(item=>item.version));
  const [hasDraft,setHasDraft]=useState(website.hasDraft);
  const [busy,setBusy]=useState(false);
  const [feedback,setFeedback]=useState<Feedback|null>(null);
  const [add,setAdd]=useState<WebsiteSection["type"]|"">("");
  const dragging=useRef<WebsiteSection["type"]|null>(null);
  const previewHeading=useRef<HTMLDivElement>(null);
  const dirty=JSON.stringify(content)!==saved;
  const previewUrl="/"+clinicId+"/site-preview?r="+revision;

  function update(change:Partial<WebsiteContent>){setContent(previous=>({...previous,...change}));}
  function sectionUpdate(type:WebsiteSection["type"],change:Partial<WebsiteSection>){
    setContent(previous=>({...previous,sections:previous.sections.map(item=>item.type===type?{...item,...change}:item)}));
  }
  function move(type:WebsiteSection["type"],target:number){
    setContent(previous=>{
      const from=previous.sections.findIndex(item=>item.type===type);
      if(from<0||target<0||target>=previous.sections.length||from===target)return previous;
      const sections=previous.sections.slice();
      const [item]=sections.splice(from,1);
      sections.splice(target,0,item);
      return {...previous,sections};
    });
  }
  async function save(action:"draft"|"preview"|"publish"){
    if(action==="preview"&&!dirty){previewHeading.current?.scrollIntoView({block:"start"});return;}
    setBusy(true);setFeedback(null);
    try{
      const result=await callClinic<{revision:number;version?:number}>(action==="publish"?"website.publish":"website.draft",{revision,content},clinicId);
      setSaved(JSON.stringify(content));setRevision(result.revision);setHasDraft(action!=="publish");
      if(result.version){const next=result.version;setVersion(next);setVersions(old=>[next,...old].slice(0,20));}
      setFeedback({error:false,message:action==="publish"?"Version "+result.version+" published.":"Draft saved."});
      if(action==="preview")previewHeading.current?.scrollIntoView({block:"start"});
    }catch(error){setFeedback({error:true,message:error instanceof Error?error.message:"The website changes could not be saved."});}
    finally{setBusy(false);}
  }
  async function restore(selected:number){
    if((dirty||hasDraft)&&!window.confirm("Replace the current draft with version "+selected+"?"))return;
    setBusy(true);setFeedback(null);
    try{
      const result=await callClinic<{revision:number;content:WebsiteContent}>("website.restore",{revision,version:selected},clinicId);
      setContent(result.content);setSaved(JSON.stringify(result.content));setRevision(result.revision);setHasDraft(true);
      setFeedback({error:false,message:"Version "+selected+" loaded into the draft."});
    }catch(error){setFeedback({error:true,message:error instanceof Error?error.message:"The previous version could not be loaded."});}
    finally{setBusy(false);}
  }
  function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    const action=(event.nativeEvent as SubmitEvent).submitter?.getAttribute("value");
    void save(action==="publish"||action==="preview"?action:"draft");
  }

  return <section id="website-editor" aria-label="Website editor" className="website-studio">
    <form onSubmit={submit} className="panel website-controls">
      <div className="panel-heading"><div><h2>Site editor</h2><p>{version?`Published version ${version}`:"This website is private until you publish it."}</p></div>
        <span className="tag" data-status={dirty||hasDraft||!version?"ordered":"active"}>{dirty?"Unsaved changes":hasDraft?"Saved draft":version?"Published":"Private draft"}</span></div>
      <div className="row website-save-actions">
        <button className="button quiet" type="submit" value="draft" disabled={busy||!dirty}>Save draft</button>
        <button className="button quiet" type="submit" value="preview" disabled={busy}>Preview draft</button>
        <button className="button primary" type="submit" value="publish" disabled={busy||Boolean(version&&!dirty&&!hasDraft)}>Publish changes</button>
      </div>
      {feedback&&<p role={feedback.error?"alert":"status"} aria-label="Website update" className={feedback.error?"notice error":"notice success"}>{feedback.message}</p>}
      <fieldset disabled={busy} className="website-fieldset"><legend>Appearance</legend>
        <Field label="Theme"><select value={content.theme} onChange={event=>update({theme:event.target.value as WebsiteContent["theme"]})}>
          {themeKeys.map(key=><option key={key} value={key}>{websiteThemes[key].name}</option>)}</select></Field>
        <Field label="Headline"><input required maxLength={120} value={content.headline} onChange={event=>update({headline:event.target.value})}/></Field>
        <Field label="Introduction"><textarea maxLength={1800} value={content.intro} onChange={event=>update({intro:event.target.value})}/></Field>
        <Field label="Hero image URL"><input maxLength={400} value={content.hero} onChange={event=>update({hero:event.target.value})} placeholder="https://… or /media/…"/></Field>
        {content.hero&&<Field label="Hero image description"><input maxLength={160} value={content.heroAlt} onChange={event=>update({heroAlt:event.target.value})}/></Field>}
      </fieldset>
      <fieldset disabled={busy} className="website-fieldset"><legend>Page sections</legend>
        <ol className="website-section-list">{content.sections.map((section,index)=>{
          const label=sectionLabels[section.type];
          return <li key={section.type} onDragOver={event=>event.preventDefault()} onDrop={event=>{
            event.preventDefault();if(dragging.current)move(dragging.current,index);dragging.current=null;
          }}>
            <div className="website-section-row">
              <span className="website-drag" draggable={!busy} title="Drag to reorder" onDragStart={event=>{
                dragging.current=section.type;event.dataTransfer.effectAllowed="move";event.dataTransfer.setData("text/plain",section.type);
              }} onDragEnd={()=>{dragging.current=null;}}><GripVertical size={16} aria-hidden/></span>
              <label className="website-section-label"><input type="checkbox" aria-label={"Show "+label} checked={section.visible}
                onChange={event=>sectionUpdate(section.type,{visible:event.target.checked})}/>{label}</label>
              <button type="button" className="icon-button" aria-label={"Move "+label+" up"} disabled={index===0} onClick={()=>move(section.type,index-1)}><ArrowUp size={16}/></button>
              <button type="button" className="icon-button" aria-label={"Move "+label+" down"} disabled={index===content.sections.length-1} onClick={()=>move(section.type,index+1)}><ArrowDown size={16}/></button>
            </div>
            <details className="website-section-options"><summary>{"Edit "+label}</summary>
              {section.type==="hero"?<Field label="Hero layout"><select value={section.variant} onChange={event=>sectionUpdate(section.type,{variant:event.target.value as WebsiteSection["variant"]})}>
                <option value="default">Image on right</option><option value="image-left">Image on left</option><option value="plain">Text only</option></select></Field>
                :<>
                  <Field label={label+" heading"}><input maxLength={120} value={section.heading} onChange={event=>sectionUpdate(section.type,{heading:event.target.value})}/></Field>
                  <Field label={label+" text"}><textarea maxLength={1500} value={section.text} onChange={event=>sectionUpdate(section.type,{text:event.target.value})}/></Field>
                </>}
              {section.type==="image_text_split"&&<>
                <Field label="Section image URL"><input maxLength={400} value={section.image?.url??""} onChange={event=>sectionUpdate(section.type,{image:{url:event.target.value,alt:section.image?.alt??""}})}/></Field>
                <Field label="Section image description"><input maxLength={160} value={section.image?.alt??""} onChange={event=>sectionUpdate(section.type,{image:{url:section.image?.url??"",alt:event.target.value}})}/></Field>
                <Field label="Image position"><select value={section.variant} onChange={event=>sectionUpdate(section.type,{variant:event.target.value as WebsiteSection["variant"]})}>
                  <option value="default">Right</option><option value="image-left">Left</option></select></Field>
              </>}
              {section.type==="faq_accordion"&&<>
                {section.questions.map((item,i)=><div className="website-extra" key={i}>
                  <Field label={"Question "+(i+1)}><input maxLength={160} value={item.question} onChange={event=>sectionUpdate(section.type,{questions:section.questions.map((question,j)=>i===j?{...question,question:event.target.value}:question)})}/></Field>
                  <Field label={"Answer "+(i+1)}><textarea maxLength={550} value={item.answer} onChange={event=>sectionUpdate(section.type,{questions:section.questions.map((question,j)=>i===j?{...question,answer:event.target.value}:question)})}/></Field>
                  <button type="button" className="button quiet small" onClick={()=>sectionUpdate(section.type,{questions:section.questions.filter((_,j)=>i!==j)})}>Remove question {i+1}</button>
                </div>)}
                <button type="button" className="button quiet small" disabled={section.questions.length>=6} onClick={()=>sectionUpdate(section.type,{questions:[...section.questions,{question:"",answer:""}]})}>Add question</button>
              </>}
              {section.type==="gallery_grid"&&<>
                {section.images.map((item,i)=><div className="website-extra" key={i}>
                  <Field label={"Photo "+(i+1)+" URL"}><input maxLength={400} value={item.url} onChange={event=>sectionUpdate(section.type,{images:section.images.map((image,j)=>i===j?{...image,url:event.target.value}:image)})}/></Field>
                  <Field label={"Photo "+(i+1)+" description"}><input maxLength={160} value={item.alt} onChange={event=>sectionUpdate(section.type,{images:section.images.map((image,j)=>i===j?{...image,alt:event.target.value}:image)})}/></Field>
                  <button type="button" className="button quiet small" onClick={()=>sectionUpdate(section.type,{images:section.images.filter((_,j)=>i!==j)})}>Remove photo {i+1}</button>
                </div>)}
                <button type="button" className="button quiet small" disabled={section.images.length>=6} onClick={()=>sectionUpdate(section.type,{images:[...section.images,{url:"",alt:""}]})}>Add photo</button>
              </>}
            </details>
          </li>;
        })}</ol>
        <div className="row"><Field label="New section"><select value={add} onChange={event=>setAdd(event.target.value as typeof add)}>
          <option value="">Choose a section</option>{(Object.keys(sectionLabels) as WebsiteSection["type"][]).filter(type=>!content.sections.some(section=>section.type===type)).map(type=><option value={type} key={type}>{sectionLabels[type]}</option>)}
        </select></Field><button className="button quiet" disabled={!add} type="button" onClick={()=>{
          if(add){update({sections:[...content.sections,{type:add,variant:"default",visible:true,heading:"",text:"",questions:[],images:[]}]});setAdd("");}
        }}>Add section</button></div>
      </fieldset>
      <details className="website-section-options"><summary>Search result settings</summary><fieldset disabled={busy} className="website-fieldset">
        <Field label="Search page title"><input maxLength={70} value={content.seoTitle} onChange={event=>update({seoTitle:event.target.value})}/></Field>
        <Field label="Search description"><textarea maxLength={170} value={content.seoDescription} onChange={event=>update({seoDescription:event.target.value})}/></Field>
      </fieldset></details>
      {liveUrl&&version&&<a className="row website-open-live" href={liveUrl} target="_blank" rel="noreferrer">Open published site <ExternalLink size={14}/></a>}
      <details className="website-section-options"><summary>Version history</summary>
        <ul className="website-history">{versions.map(item=><li key={item}><span>Version {item}{item===version?" · Live":""}</span>
          <button className="button quiet small" disabled={busy} type="button" onClick={()=>void restore(item)}>Load version {item} into draft</button></li>)}</ul>
      </details>
    </form>
    <div ref={previewHeading}><SitePreview src={previewUrl}/></div>
  </section>;
}
