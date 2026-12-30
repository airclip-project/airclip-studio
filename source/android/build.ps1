param([string]$ToolsRoot = (Join-Path $PSScriptRoot '../android-tools'))
$ErrorActionPreference='Stop'
$jdk=(Get-ChildItem (Join-Path $ToolsRoot 'jdk') -Directory | Select-Object -First 1).FullName
$tools=(Get-ChildItem (Join-Path $ToolsRoot 'build-tools') -Recurse -Filter aapt2.exe | Select-Object -First 1).DirectoryName
$jar=(Resolve-Path (Join-Path $ToolsRoot 'platform/android-35/android.jar')).Path
$env:JAVA_HOME=$jdk
$env:PATH="$jdk/bin;$env:PATH"
$build=Join-Path $PSScriptRoot 'build'
$classes=Join-Path $build 'classes'
$dex=Join-Path $build 'dex'
New-Item -ItemType Directory -Force $classes,$dex | Out-Null
function Invoke-BuildStep([string]$exe,[string[]]$arguments) {
    & $exe @arguments
    if($LASTEXITCODE -ne 0){throw "Build step failed: $exe"}
}
$sources=@(Get-ChildItem (Join-Path $PSScriptRoot 'src') -Recurse -Filter *.java | ForEach-Object FullName)
Invoke-BuildStep "$jdk/bin/javac.exe" (@('-encoding','UTF-8','-source','8','-target','8','-classpath',$jar,'-d',$classes) + $sources)
$classFiles=@(Get-ChildItem $classes -Recurse -Filter *.class | ForEach-Object FullName)
Invoke-BuildStep "$jdk/bin/java.exe" (@('-cp',"$tools/lib/d8.jar",'com.android.tools.r8.D8','--lib',$jar,'--min-api','26','--output',$dex) + $classFiles)
$base=Join-Path $build 'base.apk'
$resources=Join-Path $build 'resources.zip'
Invoke-BuildStep "$tools/aapt2.exe" @('compile','--dir',(Join-Path $PSScriptRoot 'res'),'-o',$resources)
Invoke-BuildStep "$tools/aapt2.exe" @('link','-I',$jar,'--manifest',(Join-Path $PSScriptRoot 'AndroidManifest.xml'),'-R',$resources,'-o',$base)
Add-Type -AssemblyName System.IO.Compression.FileSystem
$zip=[IO.Compression.ZipFile]::Open($base,[IO.Compression.ZipArchiveMode]::Update)
try{[IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip,(Join-Path $dex 'classes.dex'),'classes.dex') | Out-Null}finally{$zip.Dispose()}
$aligned=Join-Path $build 'aligned.apk'
Invoke-BuildStep "$tools/zipalign.exe" @('-f','4',$base,$aligned)
$key=Join-Path $PSScriptRoot 'airclip-test-key.jks'
if(!(Test-Path $key)){
    Invoke-BuildStep "$jdk/bin/keytool.exe" @('-genkeypair','-keystore',$key,'-storepass','android','-keypass','android','-alias','airclip','-keyalg','RSA','-keysize','2048','-validity','10000','-dname','CN=AirClip Test')
}
$apk=Join-Path $build 'AirClip-Android-1.6.0.apk'
Invoke-BuildStep "$jdk/bin/java.exe" @('-jar',"$tools/lib/apksigner.jar",'sign','--ks',$key,'--ks-key-alias','airclip','--ks-pass','pass:android','--key-pass','pass:android','--out',$apk,$aligned)
Invoke-BuildStep "$jdk/bin/java.exe" @('-jar',"$tools/lib/apksigner.jar",'verify','--verbose',$apk)
