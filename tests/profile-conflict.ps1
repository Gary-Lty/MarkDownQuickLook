param([string]$ExePath="$PSScriptRoot/../portable/MarkDownQuickLook.exe")
$ErrorActionPreference='Stop'
$old=@($env:LOCALAPPDATA,$env:MDQL_SESSION,$env:MDQL_NO_REUSE,$env:MDQL_USE_GPU,$env:MDQL_BROWSER_ONLY,$env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS)
try {
    $env:LOCALAPPDATA=Join-Path ([IO.Path]::GetTempPath()) ('mdql-conflict-'+[guid]::NewGuid().ToString('N'))
    $profile=Join-Path $env:LOCALAPPDATA 'MarkDownQuickLook'
    $legacy=Join-Path $profile 'WebView2'
    [void](New-Item -ItemType Directory -Path $legacy)
    $env:MDQL_BROWSER_ONLY=$null
    $env:MDQL_NO_REUSE=$null
    $env:MDQL_USE_GPU='1'
    $env:MDQL_SESSION=[guid]::NewGuid().ToString('N')
    $env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS='--disable-smooth-scrolling'
    # Keep this browser alive in the 15-second reuse window of the first process.
    $first=& "$PSScriptRoot/probe.ps1" "$PSScriptRoot/../samples/快速阅读.md" -ExePath $ExePath
    if(!$first.firstMs -or !(Test-Path "$legacy/EBWebView") -or (Test-Path "$profile/WebView2-Portable")){
        throw '未能建立旧目录中的活动浏览器'
    }
    $env:MDQL_SESSION=[guid]::NewGuid().ToString('N')
    $env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=$null
    $env:MDQL_USE_GPU='0'
    $doc="$PSScriptRoot/../samples/渲染兼容性.md"
    $next=& "$PSScriptRoot/probe.ps1" $doc -ExePath $ExePath
    if($next.startupFailures -notmatch 'WebView2/.*0x8007139F' -or !(Test-Path "$profile/WebView2-Portable/EBWebView")){
        throw "没有验证到目录冲突和自动恢复。$($next.startupFailures)"
    }
    $env:MDQL_SESSION=$null
    $again=& "$PSScriptRoot/probe.ps1" $doc -ExePath $ExePath
    if($again.startupFailures){throw "第二次启动仍遇到冲突 $($again.startupFailures)"}
    foreach($r in $next,$again){
        if(!$r.firstMs -or $r.data.images -ne 2 -or $r.data.counts.'.diagram svg' -ne 2 -or
           $r.data.counts.'.katex' -ne 4 -or $r.data.errors.Count -or $r.data.rawFallback){throw '冲突恢复后的文档渲染异常'}
    }
    "通过旧目录冲突、独立目录重试、再次打开及本地图片检查。$($next.startupFailures)"
} finally {
    $env:LOCALAPPDATA,$env:MDQL_SESSION,$env:MDQL_NO_REUSE,$env:MDQL_USE_GPU,$env:MDQL_BROWSER_ONLY,$env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=$old
}
