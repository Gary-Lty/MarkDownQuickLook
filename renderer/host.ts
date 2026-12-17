// Keep the reader independent of the window shell. The native bridge transports
// text as data (metadata line + source), never as executable script.
export const browserMode=location.protocol==='file:'
export const native=location.hostname==='native.invalid'
const bridge=window.chrome?.webview
let showDocument:(data:any)=>void
let browserVersion=0
const input=document.createElement('input')
input.type='file'
input.accept='.md,.markdown,.mdown,.mdx,.mkd'
input.onchange=()=>{if(input.files?.[0])openFile(input.files[0]);input.value=''}

export function connect(display:(data:any)=>void){
  showDocument=display
  if(browserMode){
    display({text:null})
    return
  }
  bridge.addEventListener('message',({data})=>{
    if(!native)return display(data)
    if(data.startsWith('!')){
      const split=data.indexOf('|')
      window.dispatchEvent(new CustomEvent('mdql-'+data.slice(1,split),{detail:data.slice(split+1)}))
      return
    }
    const end=data.indexOf('\n')
    const [version,preference,probe,check,opened,key,refresh,...anchor]=data.slice(0,end).split('|')
    display({text:opened==='1'?data.slice(end+1):null,anchor:anchor.join('|'),version:+version,key,refresh:refresh==='1',
      preference,probe:probe==='1',check:check==='1'})
  })
  send('ready')
}

export async function openFile(file:File){
  if(!browserMode){
    bridge.postMessageWithAdditionalObjects(native?'drop':{type:'drop'},[file])
    return
  }
  document.title=file.name+' · MarkDownQuickLook'
  showDocument({text:await file.text(),version:++browserVersion})
}

export function send(type:string,extra:any={}){
  if(browserMode){
    if(type==='fullscreen'){
      if(document.fullscreenElement)document.exitFullscreen()
      else document.documentElement.requestFullscreen().catch(()=>{})
    }
    if(type==='pick'||type==='reload')input.click()
    if(type==='close')showDocument({text:null})
    if(type==='link'&&/^https?:\/\//i.test(extra.href))window.open(extra.href,'_blank','noopener,noreferrer')
    return
  }
  if(!native)return bridge.postMessage({type,...extra})
  const value=type==='palette' ? (extra.dark?'dark':'light') : type==='preference' ? extra.mode :
    type==='link'? extra.href : type==='done'? JSON.stringify({type,...extra}):(extra.value??'')
  bridge.postMessage(type+'|'+value)
}
