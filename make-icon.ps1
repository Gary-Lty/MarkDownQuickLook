# Render the folded-page Markdown mark at Windows shell and title bar sizes.
Add-Type -AssemblyName System.Drawing
$ErrorActionPreference='Stop'
function New-MarkdownTile([int]$size) {
    $bitmap=[Drawing.Bitmap]::new($size,$size)
    $g=[Drawing.Graphics]::FromImage($bitmap)
    $g.SmoothingMode='AntiAlias'
    $g.ScaleTransform(($size/128.0),($size/128.0))
    $page=[Drawing.Drawing2D.GraphicsPath]::new()
    $page.AddArc(6,4,32,32,180,90)
    $page.AddLine(22,4,86,4)
    $page.AddLine(86,4,122,40)
    $page.AddArc(90,92,32,32,0,90)
    $page.AddArc(6,92,32,32,90,90)
    $page.CloseFigure()
    $gradient=[Drawing.Drawing2D.LinearGradientBrush]::new([Drawing.Rectangle]::new(0,0,128,128),
        [Drawing.Color]::FromArgb(38,148,241),[Drawing.Color]::FromArgb(27,60,176),65.0)
    $g.FillPath($gradient,$page)
    $fold=[Drawing.Drawing2D.GraphicsPath]::new()
    $fold.AddLine(86,4,122,40)
    $fold.AddArc(86,24,16,16,90,90)
    $fold.CloseFigure()
    $light=[Drawing.SolidBrush]::new([Drawing.Color]::FromArgb(174,224,255))
    $g.FillPath($light,$fold)
    $m=[Drawing.Point[]]@('19,96','19,49','32,49','46,69','60,49','73,49','73,96','60,96','60,70','46,90','32,70','32,96')
    $down=[Drawing.Point[]]@('87,49','100,49','100,76','111,76','94,97','76,76','87,76')
    $g.FillPolygon([Drawing.Brushes]::White,$m)
    $g.FillPolygon([Drawing.Brushes]::White,$down)
    $memory=[IO.MemoryStream]::new()
    $bitmap.Save($memory,[Drawing.Imaging.ImageFormat]::Png)
    $bytes=$memory.ToArray()
    foreach($item in $memory,$light,$gradient,$page,$fold,$g,$bitmap){$item.Dispose()}
    return ,$bytes
}
$sizes=16,20,24,32,40,48,64,96,128,256
$payload=[Collections.Generic.List[byte[]]]::new()
$ico=[IO.BinaryWriter]::new([IO.File]::Create("$PSScriptRoot/src/Markdown.ico"))
try {
    $ico.Write([uint16]0)
    $ico.Write([uint16]1)
    $ico.Write([uint16]$sizes.Count)
    $offset=6+16*$sizes.Count
    foreach($size in $sizes){
        $bytes=New-MarkdownTile $size
        $payload.Add($bytes)
        $ico.Write([byte]($size%256))
        $ico.Write([byte]($size%256))
        $ico.Write([uint16]0)
        $ico.Write([uint16]1)
        $ico.Write([uint16]32)
        $ico.Write([int]$bytes.Length)
        $ico.Write([int]$offset)
        $offset+=$bytes.Length
    }
    foreach($bytes in $payload){$ico.Write($bytes)}
    [IO.File]::WriteAllBytes("$PSScriptRoot/renderer/mark.png",$payload[-1])
} finally { $ico.Dispose() }
