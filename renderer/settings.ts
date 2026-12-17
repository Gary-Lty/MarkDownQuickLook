import type {Key,Options} from './options'
type SettingsAPI={
  prefs:Options, ranges:Partial<Record<Key,number[]>>, native:boolean,
  update:(key:Key,value:any)=>void, reset:()=>void, theme:()=>string,
  chooseTheme:(mode:string)=>void, send:(command:string,extra?:any)=>void
}

function openSettings(api:SettingsAPI){
  const prev=document.querySelector<HTMLDialogElement>('body > #preferences')
  if(prev){prev.showModal();return}
  const box=document.createElement('dialog')
  box.id='preferences'
  box.setAttribute('aria-label','阅读设置')
  box.innerHTML='<header><strong>阅读设置</strong><input type="search" aria-label="搜索设置" placeholder="搜索设置或快捷键"><button aria-label="关闭设置" class="dismiss">×</button></header>'+
    '<div class="panel"><div class="categories"></div><div class="fields"></div></div>'+
    '<footer><button class="reset">恢复默认</button><span>更改后自动保存</span><button class="done">完成</button></footer>'
  document.body.append(box)
  const list=box.querySelector<HTMLElement>('.categories')!
  const fields=box.querySelector<HTMLElement>('.fields')!
  const search=box.querySelector('input')!
  const controls: (()=>void)[]=[]
  let active=0
  const tabs=['外观','排版','大纲','渲染','通用','快捷键']
  const paths=[
    'M12 3a9 9 0 1 0 0 18h1c3 0 2-4 1-5s-1-2 2-2h2c5 0 4-11-6-11M7 11h.5M10 7.5h.5M15 8h.5',
    'M4 7V4h16v3M12 4v16m-4 0h8',
    'M4 5h2m4 0h10M4 12h2m4 0h10M4 19h2m4 0h10',
    'm7 6-5 6 5 6M17 6l5 6-5 6M14 4l-4 16',
    'M3 4h18v13H3zM8 21h8m-4-4v4',
    'M2 5h20v14H2zM6 9h.3M10 9h.3M14 9h.3M18 9h.3M7 14h10'
  ]
  const sections=tabs.map((title,index)=>{
    const tab=document.createElement('button')
    tab.innerHTML='<svg viewBox="0 0 24 24"><path d="'+paths[index]+'"/></svg>'+title
    tab.onclick=()=>{active=index;search.value='';filter()}
    list.append(tab)
    const panel=document.createElement('section')
    panel.innerHTML='<h2>'+title+'</h2>'
    fields.append(panel)
    return panel
  })
  const empty=document.createElement('p')
  empty.textContent='没有匹配的设置'
  fields.append(empty)
  function filter(){
    const q=search.value.trim().toLowerCase()
    let hits=0
    sections.forEach((panel,i)=>{
      list.children[i].classList.toggle('chosen',!q&&active===i)
      let found=false
      for(const row of panel.querySelectorAll<HTMLElement>('.opt')){
        row.hidden=!!q && !(tabs[i]+' '+row.dataset.label).toLowerCase().includes(q)
        if(!row.hidden)found=true
      }
      panel.hidden=q?!found:i!==active
      if(!panel.hidden)hits++
    })
    empty.hidden=!!hits
    fields.scrollTop=0
  }
  search.oninput=filter
  let panel=sections[0]
  function row(label:string,hint=''){
    const node=document.createElement('div')
    node.className='opt'
    node.dataset.label=label+' '+hint
    const name=document.createElement('div')
    name.textContent=label
    if(hint){
      const small=document.createElement('small')
      small.textContent=hint
      name.append(small)
    }
    node.append(name)
    panel.append(node)
    return node
  }
  function btn(text:string,onClick:()=>void){
    const button=document.createElement('button')
    button.textContent=text;button.onclick=onClick
    return button
  }
  function update(key:Key,value:any){
    api.update(key,value)
    sync()
  }
  function toggle(key:Key,label:string,hint=''){
    const field=row(label,hint)
    const control=btn('',()=>update(key,!api.prefs[key]))
    control.id='option-'+key
    control.setAttribute('role','switch')
    control.setAttribute('aria-label',label)
    controls.push(()=>control.setAttribute('aria-checked',String(api.prefs[key])))
    field.append(control)
  }
  function number(key:Key,label:string,unit='',hint=''){
    const [min,max,step]=api.ranges[key]!
    const field=row(label,hint)
    const group=document.createElement('div')
    group.className='stepper'
    const box=document.createElement('input')
    box.type='number';box.id='option-'+key
    box.min=String(min);box.max=String(max);box.step=String(step)
    box.setAttribute('aria-label',label)
    const value=()=>Number(api.prefs[key])
    box.onchange=()=>Number.isFinite(box.valueAsNumber)?update(key,box.valueAsNumber):sync()
    box.onkeydown=e=>{if(e.key==='Enter')box.blur()}
    const minus=btn('−',()=>update(key,value()-step))
    const plus=btn('+',()=>update(key,value()+step))
    minus.setAttribute('aria-label','减小'+label)
    plus.setAttribute('aria-label','增大'+label)
    group.append(minus,box,unit,plus)
    if(key==='width'){
      let previous=value()||938
      const auto=btn('自适应',()=>{if(value())previous=value();update(key,value()?0:previous)})
      group.prepend(auto)
      controls.push(()=>auto.setAttribute('aria-pressed',String(!value())))
    }
    field.append(group)
    controls.push(()=>{
      const fluid=key==='width'&&!value()
      box.value=fluid?'':String(value())
      box.disabled=fluid
      minus.disabled=fluid||value()<=min
      plus.disabled=fluid||value()>=max
    })
  }
  const themes=row('阅读配色','自动跟随系统，或固定使用日间、夜间配色')
  const choices=document.createElement('div')
  choices.className='segments'
  for(const [key,name] of [['auto','自动'],['light','日间'],['dark','夜间']]){
    const button=btn(name,()=>{api.chooseTheme(key);sync()})
    controls.push(()=>button.setAttribute('aria-pressed',String(api.theme()===key)))
    choices.append(button)
  }
  themes.append(choices)
  function sample(){
    const preview=document.createElement('div')
    preview.className='example opt';preview.dataset.label='示例'
    preview.innerHTML='<b>阅读预览</b><div>文字的大小、字距与行距会随设置即时变化。<br>舒适地阅读每一篇 Markdown 文档。</div><code>const answer = 42;</code>'
    panel.append(preview)
  }
  sample()
  panel=sections[1]
  const fonts=new Set(['微软雅黑','Microsoft YaHei UI','宋体','楷体','仿宋','等线','Segoe UI','Arial','Georgia','Consolas','Cascadia Mono','Courier New'])
  for(const [key,label] of [['font','正文字体'],['mono','代码字体']] as const){
    const select=document.createElement('select')
    select.setAttribute('aria-label',label)
    select.id='option-'+key
    row(label).append(select)
    function setFonts(){
      if(api.prefs[key])fonts.add(api.prefs[key])
      select.replaceChildren(new Option(key==='font'?'系统默认':'默认等宽字体',''))
      for(const face of [...fonts].sort((a,b)=>a.localeCompare(b,'zh-CN')))select.add(new Option(face,face))
      select.value=api.prefs[key]
    }
    setFonts()
    window.addEventListener('mdql-fonts',(event:CustomEvent)=>{
      event.detail.split('\n').forEach((v:string)=>{if(v)fonts.add(v)})
      setFonts()
    })
    select.onchange=()=>update(key,select.value)
    controls.push(()=>select.value=api.prefs[key])
  }
  if(api.native)api.send('fonts')
  number('size','正文字号','px')
  number('codeSize','代码字号','px')
  number('leading','行间距')
  number('spacing','字间距','em')
  number('paragraph','段落间距','em')
  number('width','正文最大宽度','px','自适应会利用整个阅读区')
  number('padding','左右边距','px','小窗口会自动缩小边距')
  sample()
  panel=sections[2]
  toggle('showOutline','默认展开大纲','没有标题的文档会自动隐藏大纲')
  number('rail','大纲宽度','px','可以拖动分隔线，双击恢复宽度')
  number('outlineSize','大纲字号','px')
  toggle('wrapTitles','长标题自动换行')
  const depth=document.createElement('select')
  depth.id='option-levels'
  depth.setAttribute('aria-label','默认展开层级')
  for(let i=1;i<=6;i++)depth.add(new Option(i===6?'全部展开':'显示前 '+i+' 层',String(i)))
  depth.onchange=()=>update('levels',Number(depth.value))
  row('默认展开层级').append(depth)
  controls.push(()=>depth.value=String(api.prefs.levels))

  panel=sections[3]
  toggle('breaks','单回车换行','关闭时按标准 Markdown 处理软换行')
  toggle('numbers','代码块显示行号','复制时只保留原始代码')
  toggle('wrapCode','代码块自动换行','关闭后可横向滚动查看长行')
  toggle('fitTables','表格适应正文宽度')
  toggle('wrapTables','表格内容自动换行')
  panel=sections[4]
  if(api.native){
    toggle('remember','记住上次阅读位置','按文档分别保存，指定锚点的链接优先')
    toggle('window','记住窗口大小和位置')
    toggle('watch','文件修改后自动刷新','外部保存或替换文件时同步更新')
    toggle('keep','刷新时保持阅读位置','适用于自动刷新和 F5')
    toggle('path','标题栏显示完整路径')
    toggle('escape','允许 Esc 关闭窗口','优先关闭弹窗、退出全屏和收起大纲')
    row('默认打开方式','在 Windows 设置中为 .md 选择应用').append(btn('打开系统设置',()=>api.send('defaults')))
    const context=row('资源管理器右键菜单','为当前用户的 .md 文件添加“使用 MarkDownQuickLook 阅读”')
    const manage=btn('管理',()=>api.send('context'))
    window.addEventListener('mdql-context',(event:CustomEvent)=>{
      manage.textContent=event.detail==='1'?'移除菜单':event.detail==='0'?'添加菜单':'修改失败'
    })
    context.append(manage)
    api.send('queryContext')
  }else row('当前为兼容模式','窗口、自动刷新和系统集成功能请使用原生便携版')

  panel=sections[5]
  const keys=[
    ['打开设置','Ctrl + ,'],['打开文档','Ctrl + O'],['查找正文','Ctrl + F'],['显示或隐藏大纲','Ctrl + B'],
    ['搜索大纲','Ctrl + Shift + F'],['调整字号','Ctrl + 滚轮 / + / −'],['恢复字号','Ctrl + 0'],
    ['调整正文宽度','Alt + 滚轮'],['切换主题','Ctrl + Shift + L'],['全屏阅读','F11'],['文档顶部 / 底部','Home / End']
  ]
  if(api.native)keys.push(['用记事本打开当前文件','F4'],['刷新文档','F5'],['关闭弹窗、全屏、大纲或窗口','Esc'])
  for(const [name,key] of keys){
    const text=document.createElement('kbd');text.textContent=key
    const el=row(name);el.dataset.label+=' '+key;el.append(text)
  }
  function sync(){
    for(const render of controls)render()
  }
  function finish(){
    box.close()
  }
  box.querySelector<HTMLButtonElement>('.done')!.onclick=finish
  box.querySelector<HTMLButtonElement>('.dismiss')!.onclick=finish
  const reset=box.querySelector<HTMLButtonElement>('.reset')!
  let resetting=false,resetTimer=0
  function clear(){clearTimeout(resetTimer);resetting=false;reset.textContent='恢复默认'}
  reset.onclick=()=>{
    if(!resetting){
      reset.textContent='确认恢复全部设置？'
      resetting=true
      resetTimer=window.setTimeout(clear,3500)
    }else{api.reset();clear();sync()}
  }
  box.onclose=clear
  box.onkeydown=e=>{
    if(e.key==='Escape' && search.value){e.preventDefault();search.value='';filter()}
  }
  function show(){
    search.value='';sync();filter();box.showModal()
  }
  window.openReadingSettings=show
  show()
}
window.openReadingSettings=openSettings
