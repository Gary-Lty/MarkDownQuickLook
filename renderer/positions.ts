import {headings,sectionIndex} from './outline'
import {prefs,read,store} from './options'

interface Position {chapter:number; offset:number; y:number; ratio:number}
const positions='reader-positions-v1'
let key='', timer=0, generation=0
const extent=()=>Math.max(0,document.documentElement.scrollHeight-innerHeight)
function chapterId(h?:HTMLElement){
  let n=0
  if(h)for(const c of h.id)n=(Math.imul(n,31)+c.charCodeAt(0))|0
  return n
}
export function snapshot():Position{
  const h=headings[sectionIndex()]
  return {chapter:chapterId(h),offset:h?.getBoundingClientRect().top??0,y:scrollY,ratio:scrollY/Math.max(1,extent())}
}
export function remember(){
  clearTimeout(timer)
  if(!key || !prefs.remember)return
  const map=read(positions)??{}
  const old=Object.entries(map).filter(([id])=>id!==key).slice(-119)
  store(positions,Object.fromEntries([...old,[key,snapshot()]]))
}
export function switchPosition(docKey:string,refresh:boolean,hasAnchor:boolean,preview=false){
  const saved=refresh&&(preview||prefs.keep)?snapshot():null
  remember()
  key=docKey
  generation++
  if(refresh)return saved
  if(!key || !prefs.remember || hasAnchor)return null
  const record=read(positions)?.[key]
  return record&&[record.y,record.ratio,record.offset,record.chapter].every(Number.isFinite)?record as Position:null
}
export function restore(record:Position|null){
  if(!record || !record.y)return
  const h=record.chapter && headings.find(el=>chapterId(el)===record.chapter)
  if(h)scrollBy(0,h.getBoundingClientRect().top-record.offset)
  else scrollTo(0,record.ratio*extent())
}
export function restoreAfterLayout(record:Position|null,ready:Promise<unknown>){
  if(!record?.y)return
  const id=generation
  const images=Array.from(document.querySelectorAll<HTMLImageElement>('main img'))
  Promise.allSettled([ready,...images.map(img=>img.decode())]).then(async()=>{
    await document.fonts.ready
    requestAnimationFrame(()=>{if(id===generation)restore(record)})
  })
}
function cancelRestore(){generation++}
for(const type of ['wheel','touchstart','pointerdown','keydown'])window.addEventListener(type,cancelRestore,{passive:true})
window.addEventListener('scroll',()=>{
  if(!key||!prefs.remember)return
  clearTimeout(timer)
  timer=window.setTimeout(remember,150)
},{passive:true})
document.addEventListener('visibilitychange',()=>{if(document.hidden)remember()})
window.addEventListener('pagehide',remember)
