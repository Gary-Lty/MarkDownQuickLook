import { createHash } from 'node:crypto'
import { build } from 'esbuild'
import { cpSync, mkdirSync, readFileSync, writeFileSync, readdirSync } from 'node:fs'
mkdirSync('dist',{recursive:true})
for(const name of ['index.html','reader.css','settings.css','mark.png']) cpSync(name,'dist/'+name)
for(const name of ['katex/dist/katex.min.css','katex/dist/katex.min.js','katex/dist/fonts',
  'mermaid/dist/mermaid.min.js','mathjax/es5/tex-svg-full.js',
  'highlight.js/styles/github.min.css','highlight.js/styles/github-dark.min.css'])
  cpSync('node_modules/'+name, 'dist/'+name.split('/').pop(), {recursive:true})
await build({entryPoints:['reader.ts','settings.ts'],outdir:'dist',bundle:true,minify:true,external:['katex'],target:'es2022'})
await build({stdin:{contents:"import hljs from 'highlight.js';window.hljs=hljs",resolveDir:process.cwd()},
  outfile:'dist/highlight.js',bundle:true,minify:true,target:'es2022'})
// Put the fixed startup assets in one response. Only this exact build's
// script is permitted inline. Document bytes stay on the WebView message channel.
const script=readFileSync('dist/reader.js','utf8').replace(/\r\n?/g,'\n')
const style=readFileSync('dist/reader.css','utf8')
if (/<\/script/i.test(script) || /<\/style/i.test(style)) throw Error('Unexpected closing tag')
const hash=createHash('sha256').update(script).digest('base64')
const page=readFileSync('index.html','utf8')
  .replace("script-src 'self'", "script-src 'self' 'sha256-"+hash+"'")
  .replace('<link rel="stylesheet" href="reader.css">',()=>'<style>'+style+'</style>')
  .replace('<script defer src="reader.js"></script>','')
  .replace('</body>',()=>'<script>'+script+'</script></body>')
writeFileSync('dist/index.html',page)
let notices = ''
for(const dir of Object.keys(JSON.parse(readFileSync('package-lock.json')).packages)) {
  if(!dir || dir.includes('node_modules/@esbuild/')) continue
  const license = readdirSync(dir).find(n=>/^licen[cs]e(\.\w+)?$/i.test(n))
  if(license) notices += dir+'\n'+readFileSync(dir+'/'+license,'utf8')+'\n\n'
}
writeFileSync('dist/licenses.txt',notices)
