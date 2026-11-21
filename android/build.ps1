param(
    [string] $Sdk = $env:ANDROID_SDK_ROOT,
    [string] $Jdk = $env:JAVA_HOME
)

$ErrorActionPreference = 'Stop'
if (-not $Sdk) { $Sdk = $env:ANDROID_HOME }
if (-not $Sdk -or -not $Jdk) {
    throw 'Provide an Android SDK path (-Sdk) and a JDK path (-Jdk).'
}

function Invoke-BuildTool([string] $ToolPath, [string[]] $ToolArguments) {
    & $ToolPath @ToolArguments
    if ($LASTEXITCODE -ne 0) { throw "$(Split-Path $ToolPath -Leaf) exited with code $LASTEXITCODE." }
}

$workspace = Split-Path $PSScriptRoot -Parent
Invoke-BuildTool 'node' @((Join-Path $workspace 'tools/build.js'))
$web = Join-Path $workspace 'dist'
$tools = Join-Path $Sdk 'build-tools/30.0.2'
$androidJar = Join-Path $Sdk 'platforms/android-30/android.jar'
$manifest = Join-Path $PSScriptRoot 'AndroidManifest.xml'
$source = Join-Path $PSScriptRoot 'java/com/cornercafe/prototype/MainActivity.java'
$resources = Join-Path $PSScriptRoot 'res'
$output = Join-Path $workspace 'build_android'
$key = Join-Path $PSScriptRoot '.debug/debug.keystore'
$tempParent = [IO.Path]::GetFullPath([IO.Path]::GetTempPath())
$scratch = Join-Path $tempParent ('corner-cafe-apk-' + [guid]::NewGuid().ToString('N'))

foreach ($required in $androidJar, $tools, (Join-Path $Jdk 'bin/javac.exe'), (Join-Path $web 'index.html')) {
    if (-not (Test-Path -LiteralPath $required)) { throw "Missing required build input: $required" }
}

$previousJavaHome = $env:JAVA_HOME
$env:JAVA_HOME = $Jdk
try {
    $classes = Join-Path $scratch 'classes'
    New-Item -ItemType Directory -Path $classes, $output -Force | Out-Null
    $compiledResources = Join-Path $scratch 'resources.zip'
    $baseApk = Join-Path $scratch 'base.apk'
    $unsignedApk = Join-Path $scratch 'aligned.apk'
    $signedApk = Join-Path $scratch 'signed.apk'
    $jar = Join-Path $scratch 'classes.jar'
    $dex = Join-Path $scratch 'classes.dex'

    Invoke-BuildTool (Join-Path $tools 'aapt2.exe') @('compile', '--dir', $resources, '-o', $compiledResources)
    Invoke-BuildTool (Join-Path $tools 'aapt2.exe') @('link', '-o', $baseApk, '-I', $androidJar,
        '--manifest', $manifest, $compiledResources)
    Invoke-BuildTool (Join-Path $Jdk 'bin/javac.exe') @('-encoding', 'UTF-8', '-source', '8', '-target', '8',
        '-classpath', $androidJar, '-d', $classes, $source)
    Invoke-BuildTool (Join-Path $Jdk 'bin/jar.exe') @('cf', $jar, '-C', $classes, '.')
    Invoke-BuildTool (Join-Path $tools 'd8.bat') @('--release', '--min-api', '29', '--lib', $androidJar,
        '--output', $scratch, $jar)

    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $archive = [IO.Compression.ZipFile]::Open($baseApk, [IO.Compression.ZipArchiveMode]::Update)
    try {
        [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile($archive, $dex, 'classes.dex')
        foreach ($asset in (Get-ChildItem -LiteralPath $web -Recurse -File)) {
            $relative = $asset.FullName.Substring($web.Length + 1).Replace('\', '/')
            [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile($archive, $asset.FullName, "assets/$relative")
        }
    } finally {
        $archive.Dispose()
    }
    Invoke-BuildTool (Join-Path $tools 'zipalign.exe') @('-f', '4', $baseApk, $unsignedApk)

    if (-not (Test-Path -LiteralPath $key)) {
        New-Item -ItemType Directory -Path (Split-Path $key -Parent) -Force | Out-Null
        Invoke-BuildTool (Join-Path $Jdk 'bin/keytool.exe') @('-genkeypair', '-storetype', 'JKS',
            '-keystore', $key, '-storepass', 'android', '-keypass', 'android', '-alias', 'androiddebugkey',
            '-dname', 'CN=Corner Cafe Test Build', '-keyalg', 'RSA', '-keysize', '2048', '-validity', '10950')
    }

    Invoke-BuildTool (Join-Path $tools 'apksigner.bat') @('sign', '--ks', $key, '--ks-pass', 'pass:android',
        '--ks-key-alias', 'androiddebugkey', '--key-pass', 'pass:android', '--v4-signing-enabled', 'false',
        '--out', $signedApk, $unsignedApk)
    Invoke-BuildTool (Join-Path $tools 'apksigner.bat') @('verify', $signedApk)
    $apk = Join-Path $output 'Corner-Cafe.apk'
    Copy-Item -LiteralPath $signedApk -Destination $apk -Force
    Get-Item -LiteralPath $apk
} finally {
    $env:JAVA_HOME = $previousJavaHome
    if (Test-Path -LiteralPath $scratch) {
        $resolvedScratch = (Resolve-Path -LiteralPath $scratch).Path
        $isTemp = $resolvedScratch.StartsWith($tempParent, [StringComparison]::OrdinalIgnoreCase)
        $isBuild = (Split-Path $resolvedScratch -Leaf).StartsWith('corner-cafe-apk-')
        if ($isTemp -and $isBuild) {
            Remove-Item -LiteralPath $resolvedScratch -Recurse -Force
        }
    }
}

