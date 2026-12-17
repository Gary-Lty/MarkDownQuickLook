import MarkdownIt from 'markdown-it'
import tasks from 'markdown-it-task-lists'
import footnotes from 'markdown-it-footnote'
import mark from 'markdown-it-mark'
import sub from 'markdown-it-sub'
import sup from 'markdown-it-sup'
import ins from 'markdown-it-ins'
import { full as emoji } from 'markdown-it-emoji'
import tex from 'markdown-it-texmath'
import Slugger from 'github-slugger'
import clean from 'dompurify'

import {connect,send,openFile,browserMode,native} from './host'
import {applyLayout,change,defaults,loadOptions,nativeOptions,notice,prefs,ranges,saveOptions,type Key} from './options'
import {clearOutline,closeSearch,collapsedIds,expandTo,menu,nav,outline,searchOutline,setSidebar,sidebar,trackSection} from './outline'
import {snapshot,restore,restoreAfterLayout,switchPosition} from './positions'
import {numberLines,removeNumbers} from './lines'
const main = document.querySelector('main')!
const home = document.querySelector<HTMLElement>('#start')!
const dialog = document.querySelector('dialog')!
const systemDark=matchMedia('(prefers-color-scheme:dark)')
const modeButtons=Array.from(document.querySelectorAll<HTMLButtonElement>('#themes button'))
let mode='auto'
function updateTheme(next:string){
  mode=next
  const palette=(next==='auto' ? systemDark.matches : next==='dark')?'dark':'light'
  const root=document.documentElement
  modeButtons.forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.mode===mode)))
  if(root.dataset.theme===palette)return
  root.dataset.theme=palette
  send('palette',{dark:palette==='dark'})
  if(document.querySelector('link[href="github.min.css"]'))codeTheme()
  const visible=all('div.diagram')
  if(visible.length)void diagrams(visible)
}
function chooseTheme(next:string){
  updateTheme(next)
  send('preference',{mode})
}
modeButtons.forEach(button=>button.onclick=()=>chooseTheme(button.dataset.mode!))
systemDark.addEventListener('change',()=>{if(mode==='auto')updateTheme(mode)})
function codeTheme(){
  const dark=document.documentElement.dataset.theme==='dark'
  for(const name of ['github.min','github-dark.min']){
    css(name,'not all')
    document.querySelector<HTMLLinkElement>('link[href="'+name+'.css"]')!.media=
      dark===name.includes('dark')?'all':'not all'
  }
}
const md = new MarkdownIt({html:true,linkify:true})
  .use(tasks).use(footnotes).use(mark).use(sub).use(sup).use(ins)
  .use(tex,{delimiters:['dollars','brackets'],engine:{}})
const escape = md.utils.escapeHtml
// Preserve Windows drive letters through HTML sanitization as local paths.
const image = md.renderer.rules.image!
md.renderer.rules.image=(tokens,i,...rest)=>{
  const src=tokens[i].attrGet('src')||''
  if(/^[a-z]:(?:[\\/]|%5C)/i.test(src))tokens[i].attrSet('src',src[0]+'%3A'+src.slice(2))
  return image(tokens,i,...rest)
}
function formula(value:string, block:boolean){
  return '<span class="formula-'+(block?'block':'inline')+'">'+escape(value)+'</span>'
}
for(const name of ['math_inline','math_inline_double','math_block','math_block_eqno']){
  md.renderer.rules[name] = (tokens,i) => formula(tokens[i].content,name!='math_inline') +
    (name==='math_block_eqno' ? '('+escape(tokens[i].info)+')':'')
}
const fence = md.renderer.rules.fence!
md.renderer.rules.fence = (tokens,i,...rest) => {
  const lang = tokens[i].info.trim().split(/\s+/)[0].toLowerCase()
  if(lang==='mermaid') return '<pre class="diagram">'+escape(tokens[i].content)+'</pre>'
  if(lang==='math') return formula(tokens[i].content,true)
  return fence(tokens,i,...rest)
}

// Parse wiki references only inside Markdown text, keeping code and fenced blocks literal.
md.inline.ruler.before('link','wiki',(state,silent)=>{
  if(state.src[state.pos]!=='[' && state.src[state.pos]!=='!')return false
  const hit=/^(!?)\[\[([^\]\n|]+)(?:\|([^\]\n]+))?\]\]/.exec(state.src.slice(state.pos))
  if(!hit)return false
  if(!silent){
    const [,image,ref,label]=hit
    if(image){
      const token=state.push('image','img',0)
      token.attrSet('src',ref)
      token.attrSet('alt','')
      token.children=[]
      if(label && /^\d+$/.test(label))token.attrSet('width',label)
    }else{
      const [path,hash]=ref.split('#')
      const href=path+(!path||/\.md$/i.test(path)?'':'.md')+(hash?'#'+hash:'')
      state.push('link_open','a',1).attrSet('href',href)
      state.push('text','',0).content=label||ref
      state.push('link_close','a',-1)
    }
  }
  state.pos+=hit[0].length
  return true
})

const scripts = new Map<string,Promise<void>>()
function load(name:string){
  if(!scripts.has(name))scripts.set(name,new Promise<void>((resolve,reject)=>{
    const tag=document.createElement('script')
    tag.onload=()=>resolve()
    tag.onerror=()=>reject(new Error('无法加载 '+name))
    tag.src=name+'.js'
    document.head.append(tag)
  }))
  return scripts.get(name)!
}
function css(name:string, media='all'){
  if(document.querySelector('link[href="'+name+'.css"]'))return
  const link=document.createElement('link')
  link.rel='stylesheet';link.href=name+'.css';link.media=media
  document.head.append(link)
}
function failed(node:HTMLElement,source:string,error:unknown){
  node.classList.add('failure')
  node.textContent=source
  node.title=String(error)
}
async function equations(nodes:HTMLElement[]){
  if(!nodes.length)return
  css('katex.min')
  await load('katex.min')
  for(const node of nodes){
    if(!node.isConnected)return
    const source=node.textContent!, display=node.classList.contains('formula-block')
    try{
      window.katex.render(source,node,{displayMode:display,throwOnError:true,trust:false,maxSize:25,strict:'ignore'})
    }catch{
      try{
        if(!scripts.has('tex-svg-full')) window.MathJax={startup:{typeset:false},options:{enableMenu:false},
          tex:{packages:{'[-]':['require','autoload','html','configmacros','noerrors','noundefined','setoptions']}}}
        await load('tex-svg-full')
        await window.MathJax.startup.promise
        const result=await window.MathJax.tex2svgPromise(source,{display})
        if(result.querySelector('[data-mml-node="merror"],[data-mjx-error]'))throw Error('公式无法解析')
        node.replaceChildren(result)
      }catch(e){failed(node,source,e)}
    }
  }
}
let diagramId=0
const diagramText=new WeakMap<HTMLElement,string>()
async function diagrams(nodes:HTMLElement[]){
  if(!nodes.length)return
  await load('mermaid.min')
  const mermaid=window.mermaid
  const theme=document.documentElement.dataset.theme
  mermaid.initialize({startOnLoad:false,theme:theme==='dark'?'dark':'default',
    themeVariables:theme==='dark'?{
      darkMode:true,background:'#494137',primaryColor:'#554737',primaryBorderColor:'#d8ad78',
      mainBkg:'#584b3a',nodeBorder:'#d8ad78',nodeTextColor:'#f6e6c8',
      actorBkg:'#584b3a',actorBorder:'#d8ad78',actorTextColor:'#f6e6c8',
      signalColor:'#ddc9a8',signalTextColor:'#eee1c9',
      primaryTextColor:'#f2e2c6',textColor:'#eee1c9',lineColor:'#ddc9a8',
      secondaryColor:'#434a3c',tertiaryColor:'#5d4439',edgeLabelBackground:'#40392f'
    }:{},
    securityLevel:'stricter',suppressErrorRendering:true})
  for(const node of nodes){
    if(!node.isConnected)return
    const source=diagramText.get(node)??node.textContent!
    try{
      const {svg}=await mermaid.render('chart'+(++diagramId),source)
      if(theme!==document.documentElement.dataset.theme){
        void diagrams(nodes.filter(n=>n.isConnected))
        return
      }
      const box=document.createElement('div')
      box.className='diagram'
      diagramText.set(box,source)
      box.innerHTML=svg
      node.replaceWith(box)
    }catch(e){failed(node,source,e)}
  }
}
async function codes(blocks:HTMLElement[]){
  if(!blocks.length)return
  let labeled=false
  for(const code of blocks){
    const source=code.textContent!
    const pre=code.parentElement!,lang=code.className.match(/language-(\S+)/)?.[1]
    const label=document.createElement('small'),copy=document.createElement('button')
    label.textContent=lang||''
    labeled ||= !!lang
    copy.textContent='复制'
    copy.onclick=async()=>{
      try{await navigator.clipboard.writeText(source);copy.textContent='已复制'}
      catch{copy.textContent='请手动复制'}
      setTimeout(()=>copy.textContent='复制',1300)
    }
    pre.prepend(label,copy)
  }
  if(!labeled){if(prefs.numbers)blocks.forEach(numberLines);return}
  codeTheme()
  await load('highlight')
  for(const code of blocks){
    if(!code.isConnected)return
    const language=code.className.match(/language-(\S+)/)?.[1]
    if(!language || !window.hljs.getLanguage(language)||code.textContent!.length>100000){
      if(prefs.numbers)numberLines(code)
      continue
    }
    removeNumbers(code)
    try{code.innerHTML=window.hljs.highlight(code.textContent!,{language,ignoreIllegals:true}).value
      code.classList.add('hljs')}catch{/* Keep the original code */}
    if(prefs.numbers)numberLines(code)
  }
}

let emojiLoaded=false
function parse(text:string,version:number){
  // Full emoji names need a colon. Shortcuts also include <3, ;), x-), etc.
  // Entities and escapes can produce a trigger, so let the plugin handle them.
  if(!emojiLoaded && /[:;<&\\]|-\)/.test(text)){
    md.use(emoji)
    emojiLoaded=true
  }
  const meta=/^---\r?\n([\s\S]*?)\r?\n(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/.exec(text)
  if(meta && /^\w+:/m.test(meta[1]))text='<details><summary>文档信息</summary><pre>'+escape(meta[1])+'</pre></details>\n\n'+text.slice(meta[0].length)
  const t=performance.now()
  md.options.breaks=prefs.breaks
  const html=md.render(text)
  const parseMs=Math.round((performance.now()-t)*10)/10
  const fragment=clean.sanitize(html,{RETURN_DOM_FRAGMENT:true,USE_PROFILES:{html:true},
    FORBID_TAGS:['style','form','button','video','audio','source','textarea','select','dialog','template','nav'],
    FORBID_ATTR:['style','srcset','autofocus','contenteditable','name','formaction','ping']})
  for(const element of fragment.querySelectorAll('[id]')){
    if(['preferences','start','menu','themes','gear','open','notice','outline','divider','findHeading','expandAll','collapseAll','headingSearch','outlineTools'].includes(element.id))
      element.removeAttribute('id')
  }
  fragment.querySelectorAll('input').forEach(el=>{el.disabled=true;if(el.type!=='checkbox')el.remove()})
  for(const table of fragment.querySelectorAll('table')){
    const frame=document.createElement('div');frame.className='table-frame';table.replaceWith(frame);frame.append(table)
  }
  for(const img of fragment.querySelectorAll('img')){
    const src=img.getAttribute('src')||''
    if(/^https?:\/\//i.test(src)){
      const a=document.createElement('a')
      a.href=src;a.textContent='查看网络图片 · '+(img.alt||src);img.replaceWith(a);continue
    }
    img.onerror=()=>{img.title='图片无法加载 · '+src;img.alt=img.alt||img.title}
    if(!/^data:image\//i.test(src)){
      if(browserMode){img.removeAttribute('src');img.alt=img.alt||src}
      else img.src='https://images.invalid/'+version+'?path='+encodeURIComponent(src)
    }
  }
  for(const p of fragment.querySelectorAll('blockquote > p:first-child')){
    const text=p.firstChild
    const alert=text?.nodeType===3 && /^\[!([\w-]+)\][+-]?\s*/.exec(text.textContent!)
    if(!alert)continue
    const kind=alert[1].toUpperCase(),box=p.parentElement!
    box.classList.add('alert')
    const tone={TIP:'#168457',WARNING:'#bc7b08',CAUTION:'#d34e45',IMPORTANT:'#9960cc'}[kind]
    if(tone)box.style.setProperty('--tone',tone)
    text.textContent=text.textContent!.slice(alert[0].length)
    const strong=document.createElement('strong');strong.textContent=kind
    p.prepend(strong,document.createElement('br'))
  }
  if(text.length>120000 && fragment.childElementCount>200){
    // Let Chromium defer layout of distant sections while retaining search and anchors.
    const groups=document.createDocumentFragment()
    while(fragment.firstChild){
      const group=document.createElement('div')
      group.className='page-part'
      while(fragment.firstChild && group.childElementCount<60)group.append(fragment.firstChild)
      groups.append(group)
    }
    main.replaceChildren(groups)
  }else main.replaceChildren(fragment)
  return parseMs
}
let activeDocument:any=null
let enabled=false
let fullScreen=false
const settingsOpen=()=>document.querySelector<HTMLDialogElement>('body > #preferences')?.open
const gear=document.getElementById('gear')!
function updateSetting(k:Key,value:unknown){
  const pos=scrollY?snapshot():null
  change(k,value)
  saveOptions()
  applyLayout()
  if(k==='watch'||k==='window'||k==='path')nativeOptions()
  if(k==='showOutline')setSidebar(prefs.showOutline)
  if(k==='levels')expandTo(prefs.levels)
  if(k==='breaks' && activeDocument)void display({...activeDocument,refresh:true,preview:true})
  else{
    if(k==='numbers')for(const code of all('pre > code')){
      if(prefs.numbers)numberLines(code)
      else removeNumbers(code)
    }
    restore(pos)
  }
}
function resetSettings(){
  const before=snapshot()
  Object.assign(prefs,defaults)
  chooseTheme('auto')
  saveOptions();nativeOptions();applyLayout()
  expandTo(prefs.levels);setSidebar(prefs.showOutline)
  restore(before)
  if(activeDocument)void display({...activeDocument,refresh:true,preview:true})
}
async function settings(){
  if(dialog.open || settingsOpen())return
  try{
    css('settings')
    await load('settings')
    window.openReadingSettings({prefs,ranges,native,update:updateSetting,reset:resetSettings,
      theme:()=>mode,chooseTheme,send})
  }catch{notice('无法加载阅读设置')}
}
gear.onclick=settings
function step(property:'size'|'width',amount:number){
  const base=property==='width'&&!prefs.width?main.clientWidth:prefs[property]
  updateSetting(property,base+amount)
  notice((property==='size'?'正文字号 ':'正文宽度 ')+prefs[property]+' px')
}
function toggleFullscreen(){
  if(native||browserMode)send('fullscreen')
  else document.documentElement.requestFullscreen().catch(()=>{})
}
window.addEventListener('mdql-fullscreen',(event:CustomEvent)=>{fullScreen=event.detail==='1'})
window.addEventListener('mdql-notice',(event:CustomEvent)=>notice(event.detail))
window.addEventListener('wheel',e=>{
  if(settingsOpen()||dialog.open||!e.deltaY||(!e.ctrlKey&&!e.altKey))return
  e.preventDefault()
  if(e.altKey)step('width',e.deltaY<0?40:-40)
  else step('size',e.deltaY<0?1:-1)
},{passive:false})

function jump(hash:string){
  try{hash=decodeURIComponent(hash)}catch{}
  if(!hash){scrollTo(0,0);return}
  const slug=new Slugger().slug(hash)
  const target=main.querySelector('#'+CSS.escape(hash))||(slug && main.querySelector('#'+CSS.escape(slug)))
  if(target)target.scrollIntoView()
}
// Background browser tabs can suspend animation frames. File-mode rendering
// must still start its offline engines even when the browser is not painting.
const painted=()=>new Promise<void>(resolve=>{
  if(browserMode)setTimeout(resolve,0)
  else requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))
})
const all=(selector:string)=>Array.from(main.querySelectorAll<HTMLElement>(selector))
let sequence=0
async function display(data:any){
  const {text,anchor,probe,version,preference,check,key,refresh,preview}=data
  const time=probe?performance.now():0
  let domMs=0, frameMs=0
  if(probe)requestAnimationFrame(()=>frameMs=performance.now()-time)
  const id=++sequence
  if(!enabled){
    if(!probe)loadOptions()
    applyLayout()
    if(!probe)nativeOptions()
    enabled=true
  }
  const oldOpen=refresh&&!menu.hidden?!sidebar.hidden:undefined
  const oldFold=refresh?collapsedIds():undefined
  const position=switchPosition(probe?'':key||'',!!refresh,!!anchor,!!preview)
  if(text==null)document.querySelector<HTMLDialogElement>('body > #preferences')?.close()
  activeDocument=text==null?null:{text,key,version,probe,preference:mode}
  if(!refresh || !dialog.open){dialog.close();dialog.replaceChildren()}
  if(id!==1){clearOutline();main.replaceChildren();scrollTo(0,0)}
  if(!preview)updateTheme(preference??mode)
  home.hidden=text!=null
  if(!home.hidden){
    const logo=home.querySelector('img')!
    if(!logo.hasAttribute('src'))logo.src=logo.dataset.src!
  }
  if(browserMode && !home.hidden) home.querySelector('p')!.textContent='浏览器离线模式 · 请拖入 Markdown 文档或按 Ctrl + O'
  if(text==null)return
  let parseMs=0,previewMs=0,rawFallback=false
  try{
    if(text.length>120000 && !refresh){
      // A short initial view keeps the first paint independent of the full parse.
      const end=text.indexOf('\n',6000)
      previewMs=parse(text.slice(0,end<0||end>12000?12000:end),version)
      outline(new Slugger())
      if(probe)domMs=performance.now()-time
      await painted()
      if(sequence!==id)return
      if(probe)send('paint')
    }
    parseMs=parse(text,version)
    outline(new Slugger(),oldOpen,oldFold)
    restore(position)
  }catch(e){
    rawFallback=true
    const pre=document.createElement('pre')
    pre.style.whiteSpace='pre-wrap';pre.textContent=text;pre.title=String(e);main.replaceChildren(pre)
  }
  if(!text.trim())main.textContent='空文档'
  if(probe&&!domMs)domMs=performance.now()-time
  await painted()
  if(sequence!==id)return
  if(probe && text.length<=120000)send('paint')
  const finished=Promise.allSettled([diagrams(all('pre.diagram')),equations(all('.formula-block,.formula-inline')),codes(all('pre > code:only-child'))])
  restoreAfterLayout(position,finished)
  const jobs=await finished
  if(sequence!==id)return
  if(anchor)jump(anchor)
  trackSection()
  if(!probe)return
  await Promise.allSettled(all('img').map(img=>img.decode()))
  await document.fonts.ready
  await painted()
  const counts={}
  for(const selector of ['h1','h2','table','tbody tr','input:checked','s,del','mark','sub','sup','ins','details','.footnotes',
    '.toc a','.alert','code.hljs','.diagram svg','.katex','mjx-container','.failure','script','[onerror]','a[href^="javascript:"]','img']){
      counts[selector]=all(selector).length
  }
  const outlineVisible=!sidebar.hidden && !menu.hidden && main.getBoundingClientRect().left>=sidebar.getBoundingClientRect().right
  if(check){
    const before=main.getBoundingClientRect().left
    menu.click()
    const collapsed=sidebar.hidden && !menu.hidden && main.getBoundingClientRect().left<before
    document.dispatchEvent(new KeyboardEvent('keydown',{key:'b',ctrlKey:true}))
    nav.lastElementChild?.querySelector('a')?.click()
    main.click()
    if(!collapsed || sidebar.hidden || scrollY<=0 || main.getBoundingClientRect().left!==before)
      return send('checkFailed')
  }
  send('done',{domMs,frameMs,parseMs,previewMs,rawFallback,counts,outlineVisible,theme:document.documentElement.dataset.theme,active:nav.querySelector('[aria-current]')?.textContent,diagnostics:all('.failure,pre[title]').map(n=>n.title),images:all('img').filter(img=>img.naturalWidth).length,
    errors:jobs.filter(j=>j.status==='rejected').map(j=>String(j.reason)),tail:main.textContent!.slice(-90)})
}

document.querySelector('#open')!.addEventListener('click',()=>send('pick'))
document.addEventListener('keydown',e=>{
  if(e.ctrlKey && e.key===','){e.preventDefault();void settings();return}
  if(settingsOpen())return
  if(e.key==='F11'){e.preventDefault();if(!e.repeat)toggleFullscreen();return}
  if(dialog.open)return
  if(e.key==='Escape'){
    if(fullScreen){toggleFullscreen();return}
    if(closeSearch())return
    if(!sidebar.hidden)menu.click()
    else if(prefs.escape)send('close')
  }else if(e.ctrlKey&&e.shiftKey&&e.key.toLowerCase()==='f'){
    e.preventDefault();searchOutline()
  }else if(e.ctrlKey && ['=','+','-','0'].includes(e.key)){
    e.preventDefault()
    if(e.key==='0'){updateSetting('size',defaults.size);notice('已恢复默认字号')}
    else step('size',e.key==='-'?-1:1)
  }else if(e.key==='F4' && native){e.preventDefault();send('external')
  }else if(e.key==='F5'){e.preventDefault();send('reload')}
  else if(e.ctrlKey && e.key.toLowerCase()==='b'){e.preventDefault();if(!menu.hidden)menu.click()}
  else if(e.ctrlKey && e.shiftKey && e.key.toLowerCase()==='l'){
    e.preventDefault()
    modeButtons[(modeButtons.findIndex(b=>b.dataset.mode===mode)+1)%modeButtons.length].click()
  }
  else if(e.ctrlKey && e.key.toLowerCase()==='o'){e.preventDefault();send('pick')}
})
document.addEventListener('click',e=>{
  const el=e.target as Element
  const a=el.closest('a')
  if(a){
    e.preventDefault()
    const href=a.getAttribute('href')
    if(href?.startsWith('#'))jump(href.slice(1))
    else if(href)send('link',{href})
    return
  }
  const media=el.closest('img,.diagram svg')
  if(!media||!main.contains(media))return
  const copy=media.cloneNode(true) as HTMLElement
  dialog.replaceChildren(copy);dialog.showModal()
  let scale=1,x=0,y=0,drag=0
  const update=()=>copy.style.transform='translate('+x+'px,'+y+'px) scale('+scale+')'
  dialog.onwheel=e=>{e.preventDefault();scale=Math.min(15,Math.max(.2,scale*(e.deltaY>0?.85:1.18)));update()}
  dialog.onpointerdown=e=>{drag=0;dialog.setPointerCapture(e.pointerId)}
  dialog.onpointermove=e=>{
    if(dialog.hasPointerCapture(e.pointerId)){x+=e.movementX;y+=e.movementY;drag+=Math.abs(e.movementX)+Math.abs(e.movementY);update()}
  }
  dialog.onpointerup=()=>{if(drag<4)dialog.close()}
})
document.addEventListener('dragover',e=>e.preventDefault())
document.addEventListener('drop',e=>{
  e.preventDefault()
  const f=e.dataTransfer?.files[0]
  if(f)openFile(f)
})
connect(display)
