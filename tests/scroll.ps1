param([switch]$SkipBuild)
$ErrorActionPreference='Stop'
if(!$SkipBuild){& "$PSScriptRoot/../native/build.ps1" -SkipAssets -TestReading}
& "$PSScriptRoot/sizes.ps1"
$dir="$PSScriptRoot/generated/reading"
$file="$dir/scroll.md"
(Get-Content -LiteralPath "$PSScriptRoot/generated/1048576.md" -Raw).Replace('# Start','# MDQL scroll test') | Set-Content -LiteralPath $file
foreach($mode in 'system','cpu','cpu','system'){
    $info=[Diagnostics.ProcessStartInfo]::new("$dir/MarkDownQuickLook.exe")
    $info.UseShellExecute=$false
    $info.RedirectStandardOutput=$true
    $info.StandardOutputEncoding=[Text.Encoding]::UTF8
    $info.ArgumentList.Add($file)
    $info.Environment['MDQL_NO_REUSE']='1'
    $info.Environment['LOCALAPPDATA']=Join-Path ([IO.Path]::GetTempPath()) ('mdql-scroll-'+[guid]::NewGuid().ToString('N'))
    $info.Environment['MDQL_USE_GPU']=if($mode -eq 'system'){'1'}else{'0'}
    $p=[Diagnostics.Process]::Start($info)
    try{
        $line=$p.StandardOutput.ReadLineAsync()
        if(!$line.Wait(25000) -or !$line.Result){throw '滚动测试没有返回'}
        $r=($line.Result | ConvertFrom-Json).data
        if(!$r.y -or $r.error){throw $line.Result}
        "$mode $($r | ConvertTo-Json -Compress)"
        [void]$p.WaitForExit(4000)
    }finally{
        if(!$p.HasExited){$p.Kill()}
        $p.Dispose()
    }
}
