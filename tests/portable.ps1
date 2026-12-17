# Run as a separate PowerShell process. All environment changes apply only to this test.
$ErrorActionPreference='Stop'
$dir=Join-Path $PSScriptRoot 'generated/单文件 验证'
[void](New-Item -ItemType Directory -Path $dir -Force)
$exe=Join-Path $dir 'MarkDownQuickLook.exe'
Copy-Item "$PSScriptRoot/../portable/MarkDownQuickLook.exe" $exe -Force
if(@(Get-ChildItem $dir -Force).Count -ne 1){throw '隔离目录应只有一个文件'}
$old=@($env:Path,$env:LOCALAPPDATA,$env:DOTNET_ROOT,$env:MDQL_PROBE_THEME,$env:MDQL_BROWSER_ONLY)
try {
    $env:Path="$env:SystemRoot\System32;$env:SystemRoot"
    $env:LOCALAPPDATA=Join-Path ([IO.Path]::GetTempPath()) ("mdql-test-"+[guid]::NewGuid().ToString("N"))
    [void](New-Item -ItemType Directory -Path $env:LOCALAPPDATA)
    $env:DOTNET_ROOT="$dir/no-dotnet"
    $env:MDQL_PROBE_THEME='dark'
    $env:MDQL_BROWSER_ONLY=$null
    & "$PSScriptRoot/check.ps1" -ExePath $exe
    $env:MDQL_SESSION=[guid]::NewGuid().ToString()
    $result=& "$PSScriptRoot/probe.ps1" "$PSScriptRoot/../samples/渲染兼容性.md" -Capture -ExePath $exe
    Copy-Item $result.capture "$PSScriptRoot/generated/native.png" -Force
    $loaded=Get-Process -Name MarkDownQuickLook | Where-Object Path -eq $exe | ForEach-Object Modules |
        ForEach-Object ModuleName | Sort-Object -Unique
    if(!$loaded -or ($loaded -match '^(coreclr|clr|hostfxr|hostpolicy|vcruntime140|msvcp140)\.dll$')){
        throw "运行时检查异常 $loaded"
    }
    $loaded | Set-Content "$PSScriptRoot/generated/loaded-modules.txt"
    $env:MDQL_BROWSER_ONLY='1'
    $fallback=& "$PSScriptRoot/probe.ps1" "$PSScriptRoot/../samples/快速阅读.md" -ExePath $exe
    $web=Join-Path $env:LOCALAPPDATA 'MarkDownQuickLook/BrowserReader'
    if(!$fallback.browserFilesReady -or !(Test-Path "$web/index.html")){throw '备用页面提取失败'}
    $web | Set-Content "$PSScriptRoot/generated/fallback-path.txt"
    "隔离运行、模块和备用资源检查通过"
} finally {
    $env:Path,$env:LOCALAPPDATA,$env:DOTNET_ROOT,$env:MDQL_PROBE_THEME,$env:MDQL_BROWSER_ONLY=$old
    $env:MDQL_SESSION=$null
}
