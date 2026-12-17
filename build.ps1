param([switch]$SingleFile,[switch]$NoRestore,[switch]$Portable)
$ErrorActionPreference='Stop'
if($Portable){
    & "$PSScriptRoot/native/build.ps1"
    return
}
Push-Location $PSScriptRoot
try {
    if(!(Test-Path renderer/node_modules)){
        npm ci --prefix renderer --ignore-scripts
        if($LASTEXITCODE){throw 'npm ci 失败'}
    }
    npm run build --prefix renderer
    if($LASTEXITCODE){throw '前端构建失败'}
    $options=@('publish','src','-c','Release')
    if($SingleFile){
        $options+=@('-o','standalone','-r','win-x64','--self-contained','true',
            '-p:PublishSingleFile=true','-p:IncludeAllContentForSelfExtract=true',
            '-p:EnableCompressionInSingleFile=true','-p:DebugType=None',
            '-p:CopyDocumentationFilesFromPackages=false')
    } else { $options+=@('-o','release') }
    if($NoRestore){$options+='--no-restore'}
    dotnet @options
    if($LASTEXITCODE){throw '桌面端构建失败'}
} finally { Pop-Location }
