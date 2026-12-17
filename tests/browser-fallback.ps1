param([string]$Browser="C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe")
$ErrorActionPreference='Stop'
# Use only a test-owned copy of the assets emitted by portable.ps1.
$web=(Get-Content "$PSScriptRoot/generated/fallback-path.txt" -Raw).Trim()
$base=[IO.Path]::GetFullPath($web)
if(!(Split-Path (Split-Path (Split-Path $base)) -Leaf).StartsWith("mdql-test-") -or
   !$base.StartsWith([IO.Path]::GetTempPath(),[StringComparison]::OrdinalIgnoreCase)){throw '请先运行 portable.ps1'}
$test=Join-Path $base 'test.html'
# Only insert after the hashed reader script. Its minified dependencies also
# contain a literal closing body tag, which must stay byte-for-byte intact.
$html=Get-Content "$base/index.html" -Raw
$html.Insert($html.LastIndexOf('</body>'),'<script defer src="test.js"></script>') | Set-Content -LiteralPath $test
Copy-Item "$PSScriptRoot/drop-test.js" "$base/test.js" -Force
$folder=Split-Path $base
$uri=[Uri]::new($test).AbsoluteUri
$flags=@('--headless=new','--disable-background-networking','--no-first-run','--disable-extensions',
    '--virtual-time-budget=10000','--dump-dom',('--user-data-dir="'+$folder+'\BrowserTest"'),$uri)
$p=Start-Process -FilePath $Browser -ArgumentList $flags -WindowStyle Hidden -PassThru -Wait -RedirectStandardOutput "$folder/rendered.html" -RedirectStandardError "$folder/browser.log"
if(!(Select-String -LiteralPath "$folder/rendered.html" -Pattern '<title>OFFLINE-CHECK-PASSED</title>' -Quiet)){
    throw "未验证离线页面。请检查 $folder/rendered.html 及 browser.log"
}
'浏览器备用页面通过标题、公式、Mermaid 与代码高亮检查。'
