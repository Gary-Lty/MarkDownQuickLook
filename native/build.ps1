param([switch]$SkipAssets,[switch]$TestReading)
$ErrorActionPreference='Stop'
$root=Split-Path $PSScriptRoot
$vswhere="${env:ProgramFiles(x86)}\Microsoft Visual Studio\Installer\vswhere.exe"
$vs=& $vswhere -latest -products '*' -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath
if(!$vs){throw '需要 Visual Studio C++ x64 编译工具'}
$vc=Join-Path "$vs/VC/Tools/MSVC" (Get-Content "$vs/VC/Auxiliary/Build/Microsoft.VCToolsVersion.default.txt").Trim()
$kit=(Get-ItemProperty 'HKLM:/SOFTWARE/Microsoft/Windows Kits/Installed Roots').KitsRoot10
$ver=(Get-ChildItem "$kit/Include" -Directory | Where-Object { Test-Path "$($_.FullName)/um/windows.h" } | Sort-Object { [version]$_.Name } -Descending | Select-Object -First 1).Name
$inc="$kit/Include/$ver"
$lib="$kit/Lib/$ver"
$sdk=([xml](Get-Content "$root/src/MarkDownQuickLook.csproj" -Raw)).Project.ItemGroup.PackageReference.Version
$packages=if($env:NUGET_PACKAGES){ $env:NUGET_PACKAGES }else{ "$HOME/.nuget/packages" }
$wv="$packages/microsoft.web.webview2/$sdk/build/native"
if(!(Test-Path "$wv/include/WebView2.h")){
    dotnet restore "$root/src"
    if($LASTEXITCODE){throw '缺少 WebView2 SDK'}
}
$out="$root/portable"
if($TestReading){$out="$root/tests/generated/reading"}
$work="$PSScriptRoot/obj"
[void](New-Item -ItemType Directory -Path $out,$work -Force)
$old=@($env:INCLUDE,$env:LIB,$env:Path)
Push-Location $work
try {
    $env:INCLUDE="$vc/include;$inc/ucrt;$inc/um;$inc/shared;$inc/winrt;$wv/include"
    $env:LIB="$vc/lib/x64;$lib/ucrt/x64;$lib/um/x64;$wv/x64"
    $env:Path="$vc/bin/Hostx64/x64;$kit/bin/$ver/x64;$env:Path"
    $opts=@('/nologo','/std:c++20','/utf-8','/W4','/O2','/MT','/EHsc','/DUNICODE','/D_UNICODE','/DNOMINMAX')
    if(!$SkipAssets){
        if(!(Test-Path "$root/renderer/node_modules")){
            npm ci --prefix "$root/renderer" --ignore-scripts
            if($LASTEXITCODE){throw 'npm ci 失败'}
        }
        npm run build --prefix "$root/renderer"
        if($LASTEXITCODE){throw '前端构建失败'}
        cl.exe @opts ../pack.cpp cabinet.lib
        if($LASTEXITCODE){throw '资源工具编译失败'}
        ./pack.exe "$root/renderer/dist"
        if($LASTEXITCODE){throw '资源打包失败'}
        rc.exe /nologo /fo reader.res ../reader.rc
        if($LASTEXITCODE){throw '资源编译失败'}
    }
    if($TestReading){
        $opts+='/DMDQL_READING_TEST'
        $js=Get-Content -LiteralPath "$root/tests/reading.js" -Raw
        ('LR"MDQL('+ $js +')MDQL"') | Set-Content -Encoding utf8 -LiteralPath reading-test.h
    }
    cl.exe @opts ../reader.cpp reader.res WebView2LoaderStatic.lib cabinet.lib user32.lib gdi32.lib ole32.lib oleaut32.lib advapi32.lib shlwapi.lib shell32.lib comdlg32.lib dwmapi.lib version.lib uuid.lib /link /SUBSYSTEM:WINDOWS /OPT:REF /OPT:ICF /DYNAMICBASE /NXCOMPAT "/OUT:$out/MarkDownQuickLook.exe"
    if($LASTEXITCODE){throw '原生程序编译失败'}
    Get-Item "$out/MarkDownQuickLook.exe" | Select-Object FullName,Length
} finally {
    Pop-Location
    $env:INCLUDE,$env:LIB,$env:Path=$old
}
