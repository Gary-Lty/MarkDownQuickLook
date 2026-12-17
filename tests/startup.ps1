param(
    [string]$ExePath="$PSScriptRoot/../portable/MarkDownQuickLook.exe",
    [string]$Baseline,
    [int]$Repeat=5,
    [string]$Path="$PSScriptRoot/../samples/快速阅读.md",
    [string]$Report="$PSScriptRoot/generated/startup.json"
)
# Compare on a new user data folder for each new process. Alternate launch order.
$ErrorActionPreference='Stop'
$old=@($env:LOCALAPPDATA,$env:MDQL_NO_REUSE,$env:MDQL_PROBE_THEME,$env:MDQL_SESSION,$env:MDQL_BROWSER_ONLY)
$apps=@{new=$ExePath}
if($Baseline){$apps.old=$Baseline}
$results=[Collections.Generic.List[object]]::new()
try{
    $env:MDQL_NO_REUSE='1'
    $env:MDQL_PROBE_THEME='dark'
    $env:MDQL_SESSION=$null
    $env:MDQL_BROWSER_ONLY=$null
    for($i=1;$i -le $Repeat;$i++){
        $order=if($i%2){'old','new'}else{'new','old'}
        foreach($id in $order){
            if(!$apps[$id]){continue}
            $env:LOCALAPPDATA=Join-Path ([IO.Path]::GetTempPath()) ("mdql-start-"+[guid]::NewGuid().ToString("N"))
            $r=& "$PSScriptRoot/probe.ps1" -ExePath $apps[$id] -Path $Path
            if(!$r.firstMs -or !$r.engineMs -or $r.data.rawFallback -or $r.data.errors.Count){throw '测试未在独立进程正常完成'}
            if($results.Count -and (($results[0].details.tail -ne $r.data.tail) -or
                ($results[0].details.counts | ConvertTo-Json -Compress) -ne ($r.data.counts | ConvertTo-Json -Compress))){throw '渲染结果不一致'}
            $row=[pscustomobject]@{app=$id;trial=$i;start=$r.initMs;env=($r.envMs-$r.initMs);control=($r.engineMs-$r.envMs)
                engine=$r.engineMs;html=($r.htmlMs-$r.engineMs);page=($r.readyMs-$r.engineMs);ready=$r.readyMs
                unpack=$r.unpackMs;read=$r.fileMs;parse=$r.data.parseMs;dom=$r.data.domMs
                after=($r.firstMs-$r.readyMs);first=$r.firstMs;total=$r.totalMs
                entry=$r.entryMs;navigate=$r.navigateMs;details=$r.data}
            if(!$r.initMs){$row.control=$row.env=$row.html=$null}
            $results.Add($row)
            '{0} #{1}  engine {2:N1}  page {3:N1}  after {4:N1}  first {5:N1}  total {6:N1}' -f $id,$i,$row.engine,$row.page,$row.after,$row.first,$row.total
        }
    }
    [void](New-Item -ItemType Directory -Path (Split-Path -Parent ([IO.Path]::GetFullPath($Report))) -Force)
    $results | ConvertTo-Json -Depth 8 | Set-Content -LiteralPath $Report -Encoding utf8
    foreach($id in $apps.Keys){
        $set=@($results | Where-Object app -eq $id)
        $fields=foreach($k in 'entry','start','env','control','engine','navigate','html','page','ready','unpack','read','parse','dom','after','first','total'){
            if($null -eq $set[0].$k){continue}
            $v=@($set | ForEach-Object { $_.$k } | Sort-Object)
            $mid=[int][Math]::Floor($v.Count/2)
            $median=if($v.Count%2){$v[$mid]}else{($v[$mid-1]+$v[$mid])/2}
            "$k=$([Math]::Round($median,2))"
        }
        "Median (ms) $id  $($fields -join '  ')"
    }
}finally{
    $env:LOCALAPPDATA,$env:MDQL_NO_REUSE,$env:MDQL_PROBE_THEME,$env:MDQL_SESSION,$env:MDQL_BROWSER_ONLY=$old
}
