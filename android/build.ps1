param(
    [string] $Sdk = $env:ANDROID_SDK_ROOT,
    [string] $Jdk = $env:JAVA_HOME,
    [string] $BuildToolsVersion = '30.0.2'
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
$web = Join-Path $workspace 'dist'
$tools = Join-Path $Sdk "build-tools/$BuildToolsVersion"
$androidJar = Join-Path $Sdk 'platforms/android-30/android.jar'
$manifest = Join-Path $PSScriptRoot 'AndroidManifest.xml'
$source = Join-Path $PSScriptRoot 'java/com/cornercafe/prototype/MainActivity.java'
$resources = Join-Path $PSScriptRoot 'res'
$output = Join-Path $workspace 'build_android'
$key = Join-Path $PSScriptRoot '.debug/debug.keystore'

$windowsHost = $PSVersionTable.PSEdition -eq 'Desktop' -or $IsWindows
$binaryExtension = if ($windowsHost) { '.exe' } else { '' }
$launcherExtension = if ($windowsHost) { '.bat' } else { '' }
$aapt2 = Join-Path $tools "aapt2$binaryExtension"
$zipalign = Join-Path $tools "zipalign$binaryExtension"
$d8 = Join-Path $tools "d8$launcherExtension"
$apksigner = Join-Path $tools "apksigner$launcherExtension"
$javac = Join-Path $Jdk "bin/javac$binaryExtension"
$jarTool = Join-Path $Jdk "bin/jar$binaryExtension"
$keytool = Join-Path $Jdk "bin/keytool$binaryExtension"

foreach ($required in $androidJar, $aapt2, $zipalign, $d8, $apksigner, $javac, $jarTool, $keytool) {
    if (-not (Test-Path -LiteralPath $required -PathType Leaf)) { throw "Missing required build input: $required" }
}

Invoke-BuildTool 'node' @((Join-Path $workspace 'tools/build.js'))
$tempParent = [IO.Path]::GetFullPath([IO.Path]::GetTempPath())
$scratch = Join-Path $tempParent ('corner-cafe-apk-' + [guid]::NewGuid().ToString('N'))
$previousJavaHome = $env:JAVA_HOME
$env:JAVA_HOME = $Jdk
try {
    $classes = Join-Path $scratch 'classes'
    New-Item -ItemType Directory -Path $classes, $output -Force | Out-Null
    $gameAssets = Join-Path $scratch 'game'
    Invoke-BuildTool 'node' @((Join-Path $PSScriptRoot 'prepare-game.js'), (Join-Path $web 'game'), $gameAssets)
    $compiledResources = Join-Path $scratch 'resources.zip'
    $baseApk = Join-Path $scratch 'base.apk'
    $unsignedApk = Join-Path $scratch 'aligned.apk'
    $signedApk = Join-Path $scratch 'signed.apk'
    $jar = Join-Path $scratch 'classes.jar'
    $dex = Join-Path $scratch 'classes.dex'

    Invoke-BuildTool $aapt2 @('compile', '--dir', $resources, '-o', $compiledResources)
    Invoke-BuildTool $aapt2 @('link', '-o', $baseApk, '-I', $androidJar,
        '--manifest', $manifest, $compiledResources)
    Invoke-BuildTool $javac @('-encoding', 'UTF-8', '-source', '8', '-target', '8',
        '-classpath', $androidJar, '-d', $classes, $source)
    Invoke-BuildTool $jarTool @('cf', $jar, '-C', $classes, '.')
    Invoke-BuildTool $d8 @('--release', '--min-api', '29', '--lib', $androidJar,
        '--output', $scratch, $jar)

    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $archive = [IO.Compression.ZipFile]::Open($baseApk, [IO.Compression.ZipArchiveMode]::Update)
    try {
        [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile($archive, $dex, 'classes.dex')
        foreach ($asset in (Get-ChildItem -LiteralPath $gameAssets -Recurse -File)) {
            $relative = $asset.FullName.Substring($gameAssets.Length + 1).Replace([IO.Path]::DirectorySeparatorChar, '/')
            [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile($archive, $asset.FullName, "assets/game/$relative")
        }
    } finally {
        $archive.Dispose()
    }
    Invoke-BuildTool $zipalign @('-f', '4', $baseApk, $unsignedApk)

    if (-not (Test-Path -LiteralPath $key)) {
        New-Item -ItemType Directory -Path (Split-Path $key -Parent) -Force | Out-Null
        Invoke-BuildTool $keytool @('-genkeypair', '-storetype', 'JKS',
            '-keystore', $key, '-storepass', 'android', '-keypass', 'android', '-alias', 'androiddebugkey',
            '-dname', 'CN=Corner Cafe Test Build', '-keyalg', 'RSA', '-keysize', '2048', '-validity', '10950')
    }

    Invoke-BuildTool $apksigner @('sign', '--ks', $key, '--ks-pass', 'pass:android',
        '--ks-key-alias', 'androiddebugkey', '--key-pass', 'pass:android', '--v4-signing-enabled', 'false',
        '--out', $signedApk, $unsignedApk)
    Invoke-BuildTool $apksigner @('verify', $signedApk)
    $apk = Join-Path $output 'Corner-Cafe.apk'
    Copy-Item -LiteralPath $signedApk -Destination $apk -Force
    Get-Item -LiteralPath $apk
} finally {
    $env:JAVA_HOME = $previousJavaHome
    if (Test-Path -LiteralPath $scratch) {
        $resolvedScratch = (Resolve-Path -LiteralPath $scratch).Path
        $scratchItem = Get-Item -LiteralPath $resolvedScratch -Force
        $comparison = if ($windowsHost) { [StringComparison]::OrdinalIgnoreCase } else { [StringComparison]::Ordinal }
        if ([string]::Equals($resolvedScratch, $scratch, $comparison) -and
            -not ($scratchItem.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
            Remove-Item -LiteralPath $resolvedScratch -Recurse -Force
        }
    }
}

