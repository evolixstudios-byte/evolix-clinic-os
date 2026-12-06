"use client";

import {useState} from "react";
import {readChart,readSelections,type ObservationField} from "@clinicos/packs";
import {Field} from "./ui";

function ToothChart({field,value}:{field:Extract<ObservationField,{kind:"chart"}>;value?:string}){
  const [entries,setEntries]=useState(()=>readChart(value));
  const [tooth,setTooth]=useState("");
  return <fieldset className="tooth-chart">
    <legend>{field.label}</legend>
    <input type="hidden" name={field.key} value={JSON.stringify(entries)}/>
    <div className="tooth-arches">{field.groups.map(group=><div className="tooth-group" key={group.label}>
      <p>{group.label}</p>
      <div className="tooth-grid" aria-label={group.label}>
        {group.values.map(value=><button type="button" key={value} className="tooth"
          aria-label={"Tooth "+value} aria-pressed={tooth===value} data-condition={entries[value]}
          title={entries[value]?"Tooth "+value+" · "+entries[value]:"Tooth "+value} onClick={()=>setTooth(value)}>{value}</button>)}
      </div>
    </div>)}</div>
    <div className="tooth-finding"><h3>{tooth?"Tooth "+tooth:"Tooth findings"}</h3>{tooth?<Field label={"Finding for tooth "+tooth}><select value={entries[tooth]??""}
      onChange={event=>{
        const condition=event.currentTarget.value;
        setEntries(current=>{
          const next={...current};
          if(condition)next[tooth]=condition;
          else delete next[tooth];
          return next;
        });
      }}><option value="">No finding recorded</option>{field.options.map(option=><option key={option.value} value={option.value}>{option.label}</option>)}</select></Field>
      :<p className="subtext">Select a tooth to record a finding.</p>}
    <ul className="tooth-legend" aria-label="Tooth findings legend">{field.options.map(option=><li key={option.value}><span className="tooth" data-condition={option.value} aria-hidden/>{option.label}</li>)}</ul></div>
    {Object.keys(entries).length>0&&<p className="subtext tooth-recorded">{Object.entries(entries).map(([number,condition])=>"Tooth "+number+" · "+condition).join(" / ")}</p>}
  </fieldset>;
}

export function ObservationInput({field,value}:{field:ObservationField;value?:string}){
  const label=field.label+(field.required?" *":"");
  if(field.kind==="chart")return <ToothChart field={field} value={value}/>;
  if(field.kind==="select")return <Field label={label}><select name={field.key} defaultValue={value??""}>
    <option value="">Select {field.label.toLowerCase()}</option>{field.options.map(option=><option key={option.value} value={option.value}>{option.label}</option>)}
  </select></Field>;
  if(field.kind==="multiselect")return <fieldset className="medication-fields"><legend>{label}</legend>{field.options.map(option=><label className="check" key={option.value}>
    <input type="checkbox" name={field.key} value={option.value} defaultChecked={readSelections(value).includes(option.value)}/>{option.label}</label>)}</fieldset>;
  if(field.kind==="checkbox")return <label className="check"><input type="checkbox" name={field.key} value="yes" defaultChecked={value==="yes"}/>{label}</label>;
  if(field.kind==="date")return <Field label={label}><input type="date" name={field.key} defaultValue={value}/></Field>;
  if(field.kind==="short-text")return <Field label={label}><input name={field.key} maxLength={field.maxLength} defaultValue={value}/></Field>;
  if(field.kind==="number")return <Field label={label+(field.unit?" ("+field.unit+")":"")}><input type="number" name={field.key}
    min={field.min} max={field.max} step="any" defaultValue={value}/></Field>;
  return <Field label={label}><textarea name={field.key} maxLength={field.maxLength} defaultValue={value}/></Field>;
}

