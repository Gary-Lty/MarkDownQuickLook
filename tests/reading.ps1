param([switch]$SkipBuild)
$ErrorActionPreference='Stop'
if(!$SkipBuild){& "$PSScriptRoot/../native/build.ps1" -SkipAssets -TestReading}
$dir="$PSScriptRoot/generated/reading"
$profile=Join-Path $dir ([guid]::NewGuid().ToString('N'))
[void](New-Item -ItemType Directory -Path $profile)
$file=Join-Path $profile '阅读测试.md'
$content=@(
    '# 阅读测试'
    "段落甲$([char]10)段落乙"
    '| 主题 | 内容 |'
    '| --- | --- |'
    ('| 例子 | '+('longword'*40)+' |')
    ''
    '~~~js'
    '/* block'
    '   multiline */'
    ''
    ('const line = "'+('example'*60)+'";')
    '~~~'
    ''
    ('段落内容'+[Environment]::NewLine+[Environment]::NewLine)*40
    '## 恢复位置'
    '### 子标题'
    ('下半部分'+[Environment]::NewLine+[Environment]::NewLine)*45
) -join [Environment]::NewLine
Set-Content -LiteralPath $file -Value $content
foreach($stage in 1,2){
    if($stage -eq 2){
        Set-Content -LiteralPath "$profile/MarkDownQuickLook/window.txt" -Value '48 48 650 630 0'
    }
    $info=[Diagnostics.ProcessStartInfo]::new("$dir/MarkDownQuickLook.exe")
    $info.UseShellExecute=$false
    $info.RedirectStandardOutput=$true
    $info.StandardOutputEncoding=[Text.Encoding]::UTF8
    $info.ArgumentList.Add($file)
    $info.Environment['MDQL_NO_REUSE']='1'
    $info.Environment['LOCALAPPDATA']=$profile
    $info.Environment['MDQL_CAPTURE']='1'
    $p=[Diagnostics.Process]::Start($info)
    try{
        do {
            $line=$p.StandardOutput.ReadLineAsync()
            if(!$line.Wait(22000) -or !$line.Result){throw '阅读测试没有返回'}
            if($line.Result -eq 'edit'){
                Set-Content -LiteralPath "$file.tmp" -Value ("REPLACED"+[Environment]::NewLine+[Environment]::NewLine+$content)
                [IO.File]::Replace("$file.tmp",$file,"$file.bak")
            }
        }while($line.Result -eq 'edit')
        $r=$line.Result | ConvertFrom-Json
        if($r.capture){Copy-Item -LiteralPath $r.capture -Destination "$dir/stage-$stage.png" -Force}
        $r.data.passed -join '、'
        if($r.data.error -or !$r.data.passed){throw $line.Result}
        if(!$p.WaitForExit(5000)){throw '窗口未退出'}
        if(!(Test-Path "$profile/MarkDownQuickLook/window.txt")){throw '窗口位置未保存'}
    }finally{
        if(!$p.HasExited){$p.Kill()}
        $p.Dispose()
    }
}
'阅读功能检查通过'
