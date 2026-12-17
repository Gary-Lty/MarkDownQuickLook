const transfer=new DataTransfer()
const fixture='# Browser check\n\n$E=mc^2$\n\n~~~mermaid\ngraph TD\n A --> B\n~~~\n\n~~~js\nconst a=1\n~~~'
transfer.items.add(new File([fixture],'sample.md',{type:'text/markdown'}))
document.dispatchEvent(new DragEvent('drop',{dataTransfer:transfer}))
const check=setInterval(()=>{
    if(document.querySelector('main h1')?.textContent==='Browser check' &&
       document.querySelector('.diagram svg') && document.querySelector('.katex') &&
       document.querySelector('code.hljs')){
        document.title='OFFLINE-CHECK-PASSED'
        clearInterval(check)
    }
},100)
