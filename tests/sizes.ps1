$dir = "$PSScriptRoot/generated"
[void](New-Item -ItemType Directory -Path $dir -Force)
foreach($size in 100KB,1MB,5MB){
    $body = '中文说明 This is a paragraph with **bold text**, *emphasis* and a [link](#start). ' * 6
    $section = "## Markdown 文档`n`n$body`n`n"
    $n = [int]($size / [Text.Encoding]::UTF8.GetByteCount($section))
    $doc = "# Start`n`n" + $section * $n + 'END-MARKER'
    [IO.File]::WriteAllText("$dir/$size.md",$doc)
}
