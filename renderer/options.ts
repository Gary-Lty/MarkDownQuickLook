import {send,native} from './host'

export const defaults={
  font:'',mono:'',size:16,codeSize:14,leading:1.8,spacing:0,paragraph:.9,width:938,padding:50,
  rail:250,outlineSize:14,levels:6,showOutline:true,wrapTitles:true,
  breaks:false,numbers:false,wrapCode:true,fitTables:true,wrapTables:true,
  remember:true,window:true,watch:true,keep:true,escape:true,path:false
}
export type Options=typeof defaults
export type Key=keyof Options
export const ranges:Partial<Record<Key,number[]>>={
  size:[12,36,1],codeSize:[10,30,1],leading:[1.2,2.5,.1],spacing:[0,.2,.01],
  paragraph:[.5,2,.1],width:[600,1800,20],padding:[0,120,5],rail:[170,520,10],
  outlineSize:[11,24,1],levels:[1,6,1]
}
export const prefs={...defaults}
const key='reader-options-v1'
export function read(key:string){
  try{return JSON.parse(localStorage.getItem(key)||'null')}catch{return null}
}
export function store(key:string,value:unknown){
  try{localStorage.setItem(key,JSON.stringify(value));return true}catch{return false}
}
export function change(k:Key,value:unknown){
  const rule=ranges[k]
  if(k==='width' && value===0)prefs.width=0
  else if(rule && typeof value==='number' && Number.isFinite(value))
    prefs[k]=Math.max(rule[0],Math.min(rule[1],+value.toFixed(2))) as never
  else if(typeof defaults[k]==='boolean' && typeof value==='boolean')prefs[k]=value as never
  else if((k==='font'||k==='mono') && typeof value==='string' && value.length<128)
    prefs[k]=value.replace(/["\\\n\r]/g,'')
}
export function loadOptions(){
  const data=read(key)
  if(data && typeof data==='object')for(const k of Object.keys(defaults) as Key[])change(k,data[k])
}
export function saveOptions(){
  if(!store(key,prefs))notice('设置仅在本次窗口中生效，无法写入本地存储')
}
export function nativeOptions(){
  if(native)send('reading',{value:[prefs.watch,prefs.window,prefs.path].map(Number).join('')})
}
export function applyLayout(){
  const root=document.documentElement
  const p=prefs
  for(const name of ['size','codeSize','width','padding','outlineSize'])
    root.style.setProperty('--'+name,p[name]+'px')
  root.style.setProperty('--rail-width',p.rail+'px')
  root.style.setProperty('--leading',String(p.leading))
  root.style.setProperty('--spacing',p.spacing+'em')
  root.style.setProperty('--paragraph',p.paragraph+'em')
  root.style.setProperty('--bodyFont',p.font?'"'+p.font+'","Microsoft YaHei UI",sans-serif':'"Segoe UI","Microsoft YaHei UI",sans-serif')
  root.style.setProperty('--codeFont',p.mono?'"'+p.mono+'",monospace':'Consolas,"Microsoft YaHei",monospace')
  for(const name of ['wrapCode','wrapTitles','fitTables','wrapTables','numbers'])
    root.classList.toggle(name,p[name])
  root.classList.toggle('fluid',!p.width)
}
let noticeTimer=0
export function notice(text:string){
  const el=document.getElementById('notice')!
  clearTimeout(noticeTimer)
  el.textContent=text
  el.hidden=false
  noticeTimer=window.setTimeout(()=>el.hidden=true,2000)
}

