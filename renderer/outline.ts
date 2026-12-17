import {prefs,saveOptions,applyLayout} from './options'
const main=document.querySelector('main')!
export const nav=document.querySelector('nav')!
export const sidebar=document.querySelector('aside')!
export const menu=document.querySelector<HTMLButtonElement>('#menu')!
const divider=document.getElementById('divider')!
const search=document.getElementById('headingSearch') as HTMLInputElement
let rows:HTMLElement[]=[],parents:number[]=[],depths:number[]=[]
let current:HTMLElement|null=null
let frame=0
const folded=new Set<number>()
export let headings:HTMLElement[]=[]
export function setSidebar(open:boolean){
  open=open && !menu.hidden
  sidebar.hidden=!open
  document.body.classList.toggle('with-outline',open)
  menu.setAttribute('aria-expanded',String(open))
  const label=open?'收起大纲':'展开大纲'
  menu.title=label+' (Ctrl+B)'
  menu.setAttribute('aria-label',label)
  if(open)trackSection()
}
function selectSection(index:number){
  while(index>=0 && rows[index]?.hidden)index=parents[index]
  const link=rows[index]?.querySelector('a')
  if(link===current)return
  current?.removeAttribute('aria-current')
  current=link||null
  if(!current)return
  current.setAttribute('aria-current','location')
  const pos=current.getBoundingClientRect(),bounds=nav.getBoundingClientRect()
  if(pos.top<bounds.top || pos.bottom>bounds.bottom)current.scrollIntoView({block:'nearest'})
}
export function sectionIndex(){
  let start=0,end=headings.length
  while(start<end){
    const mid=(start+end)>>>1
    if(headings[mid].getBoundingClientRect().top<=65)start=mid+1
    else end=mid
  }
  return Math.max(0,start-1)
}
export function trackSection(){
  if(frame || sidebar.hidden)return
  frame=requestAnimationFrame(()=>{
    frame=0
    if(sidebar.hidden || !headings.length)return
    const atEnd=scrollY>0 && scrollY+innerHeight>=document.documentElement.scrollHeight-2
    selectSection(atEnd?headings.length-1:sectionIndex())
  })
}
window.addEventListener('scroll',trackSection,{passive:true})
window.addEventListener('resize',trackSection)
export function clearOutline(){
  setSidebar(false);menu.hidden=true
  nav.replaceChildren();nav.scrollTop=0
  search.value='';search.hidden=true
  headings=[];current=null;rows=[];parents=[];depths=[];folded.clear()
}
function filter(){
  const q=search.value.trim().toLowerCase()
  let visible=0
  rows.forEach((row,i)=>{
    const parent=parents[i]
    row.hidden=q?!row.textContent!.toLowerCase().includes(q):parent>=0 && (folded.has(parent)||rows[parent].hidden)
    const button=row.firstElementChild
    if(button?.tagName==='BUTTON'){
      button.toggleAttribute('disabled',!!q)
      button.setAttribute('aria-expanded',String(!folded.has(i)))
    }
    if(!row.hidden)visible++
  })
  nav.classList.toggle('empty',!visible)
  trackSection()
}
export function expandTo(depth:number){
  folded.clear()
  rows.forEach((row,i)=>{if(depths[i]>=depth-1 && row.firstElementChild?.tagName==='BUTTON')folded.add(i)})
  search.value=''
  filter()
}
export function searchOutline(){
  if(menu.hidden)return
  setSidebar(true);search.hidden=false;search.focus();search.select()
}
export function closeSearch(){
  if(search.hidden || sidebar.hidden)return false
  search.hidden=true;search.value='';filter()
  return true
}
document.getElementById('findHeading')!.onclick=()=>{if(!closeSearch())searchOutline()}
search.oninput=filter
search.onkeydown=e=>{
  if(e.key==='Enter')nav.querySelector<HTMLAnchorElement>('.branch:not([hidden]) a')?.click()
}
document.getElementById('expandAll')!.onclick=()=>expandTo(6)
document.getElementById('collapseAll')!.onclick=()=>expandTo(1)

export function outline(slugger:{slug:(title:string)=>string},keepOpen?:boolean,keepFold?:Set<string>){
  clearOutline()
  headings=Array.from(main.querySelectorAll<HTMLElement>('h1,h2,h3,h4,h5,h6'))
  const list=document.createDocumentFragment()
  const toc=[...main.querySelectorAll('p')].filter(p=>/^\[toc\]$/i.test(p.textContent!.trim()))
  const tocLinks=document.createElement('div')
  tocLinks.className='toc'
  const stack:number[]=[]
  headings.forEach((h,i)=>{
    const title=h.textContent!,level=Number(h.tagName[1])
    h.id ||= slugger.slug(title)||'section-'+i
    while(stack.length && Number(headings[stack.at(-1)!].tagName[1])>=level)stack.pop()
    const parent=stack.at(-1)??-1
    parents.push(parent)
    const depth=stack.length
    depths.push(depth)
    stack.push(i)
    const row=document.createElement('div')
    row.className='branch'
    row.style.setProperty('--depth',String(depth))
    const link=document.createElement('a')
    link.textContent=title||'无标题';link.title=link.textContent
    link.href='#'+h.id
    if(!depth)link.className='root'
    if(toc.length){
      const copy=link.cloneNode(true) as HTMLElement
      copy.style.setProperty('--depth',String(depth))
      tocLinks.append(copy)
    }
    if(i+1<headings.length && Number(headings[i+1].tagName[1])>level){
      const btn=document.createElement('button')
      btn.setAttribute('aria-expanded','true')
      btn.setAttribute('aria-label','切换子章节 '+title)
      btn.onclick=()=>{if(folded.has(i))folded.delete(i);else folded.add(i);filter()}
      if(keepFold?keepFold.has(h.id):depth>=prefs.levels-1)folded.add(i)
      row.append(btn)
    }
    row.append(link);rows.push(row);list.append(row)
  })
  nav.append(list)
  for(const p of toc)p.replaceWith(tocLinks.cloneNode(true))
  menu.hidden=!headings.length
  const leafOnly=!nav.querySelector('button')
  document.getElementById('collapseAll')!.toggleAttribute('disabled',leafOnly)
  document.getElementById('expandAll')!.toggleAttribute('disabled',leafOnly)
  if(folded.size)filter()
  else nav.classList.remove('empty')
  setSidebar(keepOpen??prefs.showOutline)
}
export function collapsedIds(){
  return new Set([...folded].map(i=>headings[i]?.id))
}
function resize(width:number,save:boolean){
  const ref=scrollY && headings.length ? headings[sectionIndex()] : null
  const offset=ref?.getBoundingClientRect().top
  prefs.rail=Math.max(170,Math.min(520,Math.round(width)))
  document.body.style.removeProperty('--rail')
  applyLayout()
  if(ref)scrollBy(0,ref.getBoundingClientRect().top-offset!)
  divider.setAttribute('aria-valuenow',String(prefs.rail))
  if(save)saveOptions()
}
divider.onpointerdown=e=>{
  if(e.button!==0)return
  divider.setPointerCapture(e.pointerId)
  document.body.classList.add('resizing')
}
divider.onpointermove=e=>{
  if(divider.hasPointerCapture(e.pointerId))resize(e.clientX,false)
}
divider.onlostpointercapture=()=>{
  document.body.classList.remove('resizing')
  saveOptions()
}
divider.ondblclick=()=>resize(250,true)
divider.onkeydown=e=>{
  if(e.key==='ArrowRight'||e.key==='ArrowLeft'){
    e.preventDefault();resize(prefs.rail+(e.key==='ArrowRight'?10:-10),true)
  }
}
menu.onclick=()=>{
  const ref=scrollY && headings.length ? headings[sectionIndex()] : null
  const offset=ref?.getBoundingClientRect().top
  setSidebar(sidebar.hidden)
  if(ref)scrollBy(0,ref.getBoundingClientRect().top-offset!)
}
