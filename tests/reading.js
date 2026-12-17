// Only compiled into the test executable. Exercise the actual window and embedded bundles.
(async()=>{
  const $=selector=>document.querySelector(selector)
  const send=message=>window.chrome.webview.postMessage(message)
  const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms))
  const passed=[]
  function check(value,name){
    if(!value)throw new Error(name)
    passed.push(name)
  }
  async function wait(fn,name){
    for(let i=0;i<150;i++){if(fn()){passed.push(name);return}await delay(35)}
    throw Error('等待超时 '+name)
  }
  const key=(key,ctrlKey=false,shiftKey=false)=>document.dispatchEvent(new KeyboardEvent('keydown',{key,ctrlKey,shiftKey,bubbles:true,cancelable:true}))
  function input(sel,value,event='input'){
    const el=$(sel)
    el.value=value
    el.dispatchEvent(new Event(event,{bubbles:true}))
  }
  let error
  try{
    await wait(()=>$('main h1'),'标题')
    if($('main h1').textContent==='MDQL scroll test'){
      await wait(()=>$('main').textContent.includes('END-MARKER'),'完整长文档')
      $('[data-mode=dark]').click()
      await delay(500)
      const next=()=>new Promise(requestAnimationFrame)
      for(let i=0;i<12;i++){scrollBy(0,60);await next()}
      const times=[]
      let prev=await next()
      for(let i=0;i<100;i++){
        scrollBy(0,92)
        const now=await next()
        times.push(now-prev);prev=now
      }
      times.sort((a,b)=>a-b)
      send('testDone|'+JSON.stringify({y:scrollY,median:times[49],p95:times[94],slow:times.filter(t=>t>26).length}))
      return
    }
    await wait(()=>$('code.hljs'),'代码高亮')
    const fontSize=()=>getComputedStyle($('main')).fontSize
    const chapter=()=>$('main h2').getBoundingClientRect().top
    if($('main').textContent.includes('REPLACED')){
      check(innerWidth<675 && innerHeight<610,'恢复小窗口')
      check(document.documentElement.dataset.theme==='dark','恢复夜间配色')
      check(fontSize()==='19px' && $('code.lined') && $('main p br'),'跨进程设置')
      await wait(()=>Math.abs(chapter()-24)<4,'跨进程位置')
      $('#gear').click()
      await wait(()=>$('#preferences[open]'),'齿轮打开')
      $('.reset').click()
      $('.reset').click()
      await wait(()=>fontSize()==='16px'&&!$('main p br')&&!$('code.lined')&&$('code.hljs'),'恢复默认')
      await wait(()=>Math.abs(chapter()-24)<4,'恢复默认后保持章节')
      $('.categories button:nth-child(2)').click()
      check($('.fields').scrollWidth<=$('.fields').clientWidth,'小窗口排版')
    }else{
      check(!$('#preferences')&&!$('link[href="settings.css"]'),'按需加载')
      $('#collapseAll').click()
      check(document.querySelectorAll('nav .branch:not([hidden])').length===1,'折叠')
      key('F',true,true)
      input('#headingSearch','子标题')
      check($('nav .branch:not([hidden]) a').textContent==='子标题','搜索大纲')
      key('Escape')
      $('#expandAll').click()
      check(!$('nav .branch[hidden]'),'展开')
      $('#divider').dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight'}))
      check($('aside').offsetWidth===260,'大纲宽度')
      $('#divider').dispatchEvent(new MouseEvent('dblclick'))
      check($('aside').offsetWidth===250,'宽度复位')
      key('+',true);check(fontSize()==='17px','快捷字号')
      key('0',true);check(fontSize()==='16px','字号复位')
      let full=false
      window.addEventListener('mdql-fullscreen',e=>full=e.detail==='1')
      key('F11');await wait(()=>full,'全屏')
      key('Escape');await wait(()=>!full,'退出全屏')
      key(',',true)
      await wait(()=>$('#preferences[open]')&&$('#option-font').options.length>13,'设置和系统字体')
      input('#preferences input[type=search]','行号')
      check($('#option-numbers').offsetWidth>0&&!$('#option-size').offsetWidth,'搜索设置')
      $('.categories button:nth-child(2)').click()
      input('#option-size','19','change')
      input('#option-codeSize','15','change')
      check(fontSize()==='19px'&&getComputedStyle($('pre code')).fontSize==='15px','实时排版')
      $('.categories button:nth-child(4)').click()
      const frame=$('.table-frame')
      check(frame.scrollWidth<=frame.clientWidth,'表格折行')
      $('#option-wrapTables').click()
      check(frame.scrollWidth>frame.clientWidth,'宽表横向滚动')
      $('#option-wrapTables').click()
      $('#option-breaks').click()
      await wait(()=>$('main p br')&&$('code.hljs'),'单回车')
      const source=$('pre code').textContent
      $('#option-numbers').click()
      const lines=[...document.querySelectorAll('code .source-line')]
      check(lines.length===4&&lines.map(line=>line.textContent).join('\n')+'\n'===source,'跨行高亮行号')
      check($('pre').scrollWidth<=$('pre').clientWidth,'长行换行')
      $('#option-wrapCode').click()
      check($('pre').scrollWidth>$('pre').clientWidth,'横向滚动')
      $('#option-wrapCode').click()
      $('#option-numbers').click()
      check($('pre code').textContent===source,'代码还原')
      $('#option-numbers').click()
      $('.done').click()
      $('nav .branch:nth-child(2) a').click()
      await wait(()=>Math.abs(chapter()-24)<4,'跳转到章节')
      const old=$('main h2')
      key('F5')
      await wait(()=>$('main h2')!==old&&$('code.lined')&&Math.abs(chapter()-24)<4,'F5 保持位置')
      send('testReady|')
      await wait(()=>$('main').textContent.includes('REPLACED')&&$('code.lined')&&Math.abs(chapter()-24)<4,'外部替换并保持位置')
      await delay(260)
      $('#gear').click()
      $('.categories button:first-child').click()
      $('.segments button:last-child').click()
      $('.categories button:nth-child(5)').click()
    }
    await delay(280)
  }catch(e){error=String(e)}
  send('testDone|'+JSON.stringify({passed,error}))
})()
