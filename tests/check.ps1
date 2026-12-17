param([string]$ExePath="$PSScriptRoot/../release/MarkDownQuickLook.exe")
$ErrorActionPreference='Stop'
& "$PSScriptRoot/sizes.ps1"
$env:MDQL_SESSION=[guid]::NewGuid().ToString()
$results=[Collections.Generic.List[object]]::new()
$issues=[Collections.Generic.List[string]]::new()
function Test-RenderedDocument([string]$File,[string]$Tail,[hashtable]$Counts,[int]$Images=0) {
    $path=Join-Path $PSScriptRoot "../$File"
    $hash=(Get-FileHash -LiteralPath $path).Hash
    $r=& "$PSScriptRoot/probe.ps1" $path -ExePath $ExePath
    $d=$r.data
    if($d.counts.h1 -gt 0 -and (!$d.outlineVisible -or !$d.active)){$issues.Add("$File 左侧大纲没有正确显示或高亮")}
    if($hash -ne (Get-FileHash -LiteralPath $path).Hash){throw "测试源文件有改动 $File"}
    if(!$r.firstMs -or $d.rawFallback -or $d.errors.Count -or $d.images -ne $Images -or !$d.tail.Contains($Tail)){
        $issues.Add("$File 内容检查失败 $($d|ConvertTo-Json -Compress -Depth 6)")
    }
    foreach($key in $Counts.Keys){
        if($d.counts.$key -ne $Counts[$key]){$issues.Add("$File $key 预期 $($Counts[$key]) 实际 $($d.counts.$key) $($d.diagnostics)")}
    }
    $results.Add([pscustomobject]@{File=$File;EngineMs=$r.engineMs;FirstMs=$r.firstMs;TotalMs=$r.totalMs;ParseMs=$d.parseMs;Details=$d})
}
try {
    1..6 | ForEach-Object {Test-RenderedDocument 'samples/快速阅读.md' '阅读结束' @{h1=1;h2=2;table=1;'tbody tr'=5;'.alert'=1}}
    # The small plain document skips the emoji plugin. Verify that a subsequent
    # document can still enable it, including a shortcut without a colon.
    Set-Content -LiteralPath "$PSScriptRoot/generated/emoji.md" -Value '表情 x-)'
    Test-RenderedDocument 'tests/generated/emoji.md' '表情 😆' @{h1=0}
    Set-Content -LiteralPath "$PSScriptRoot/generated/emoji.md" -Value '表情 :smile:'
    Test-RenderedDocument 'tests/generated/emoji.md' '表情 😄' @{h1=0}
    foreach($cp in 1200,1201,54936){
        $name="tests/generated/encoding-$cp.md"
        [IO.File]::WriteAllText("$PSScriptRoot/../$name","# 标题`n`n编码兼容性",[Text.Encoding]::GetEncoding($cp))
        Test-RenderedDocument $name '编码兼容性' @{h1=1}
    }
    Test-RenderedDocument 'samples/渲染兼容性.md' '脚注正文' @{
      '.katex'=4;'.diagram svg'=2;img=2;'code.hljs'=1;'.footnotes'=1;'.alert'=1;'.toc a'=5;'s,del'=1
      'input:checked'=1;'.failure'=0;details=1;ins=1;sub=1;sup=2;mark=1;table=1
    } 2
    Test-RenderedDocument 'samples/图表集.md' '图表结束' @{'.diagram svg'=6;'mjx-container'=1;'.failure'=0}
    Test-RenderedDocument 'samples/错误恢复.md' '测试终点' @{
      '.diagram svg'=1;'.katex'=1;'.failure'=2;'script'=0;'[onerror]'=0;'a[href^="javascript:"]'=0
    }
    foreach($size in 100KB,1MB,5MB){
        Test-RenderedDocument "tests/generated/$size.md" 'END-MARKER' @{h1=1}
    }
    Set-Content -LiteralPath "$PSScriptRoot/generated/noheadings.md" -Value '这段正文没有标题。'
    Test-RenderedDocument 'tests/generated/noheadings.md' '正文没有标题' @{h1=0;h2=0}
    if($results[-1].Details.outlineVisible){$issues.Add('无标题的文档占用了大纲区域')}
    $env:MDQL_CHECK_OUTLINE='1'
    Test-RenderedDocument 'samples/渲染兼容性.md' '脚注正文' @{h2=4} 2
    $results | Select-Object File,EngineMs,FirstMs,TotalMs,ParseMs | Format-Table -AutoSize
    $results | ConvertTo-Json -Depth 8 | Set-Content "$PSScriptRoot/generated/report.json"
    if($issues.Count){throw ($issues -join [Environment]::NewLine)}
    "通过 $($results.Count) 次打开与内容检查"
} finally { $env:MDQL_SESSION=$null; $env:MDQL_CHECK_OUTLINE=$null }
