param([Parameter(Mandatory)][string]$Path,[int]$Repeat=1,[switch]$Capture,
      [string]$ExePath="$PSScriptRoot/../release/MarkDownQuickLook.exe")
$ErrorActionPreference='Stop'
$exe=(Resolve-Path -LiteralPath $ExePath).Path
$full=(Resolve-Path -LiteralPath $Path).Path
for($trial=1;$trial -le $Repeat;$trial++){
    $info=[Diagnostics.ProcessStartInfo]::new($exe)
    $info.WorkingDirectory=Split-Path -Parent $exe
    $info.UseShellExecute=$false
    $info.RedirectStandardOutput=$true
    $info.StandardOutputEncoding=[Text.Encoding]::UTF8
    $info.ArgumentList.Add('--probe')
    $info.ArgumentList.Add($full)
    if($Capture){$info.Environment['MDQL_CAPTURE']='1'}
    $p=[Diagnostics.Process]::Start($info)
    $output=$p.StandardOutput.ReadLineAsync()
    if(!$output.Wait(30000)){$p.Kill();throw "测试超时 $full"}
    $result=$output.Result | ConvertFrom-Json
    if(!$result -or $result.error){throw "测试失败 $full $($output.Result) $($p.ExitCode)"}
    $result
    $p.Dispose()
    Start-Sleep -Milliseconds 250
}
