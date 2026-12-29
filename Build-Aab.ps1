param(
    [string]$StageDirectory = 'C:\Temp\channel-atlas-aab',
    [int]$VersionCode = 1
)
$ErrorActionPreference = 'Stop'
$atlasRoot = $PSScriptRoot
$atlasStage = [IO.Path]::GetFullPath($StageDirectory)
$atlasSigning = Join-Path $atlasRoot '.signing'
$atlasRelease = Join-Path $atlasRoot 'artifacts\releases'
if ($VersionCode -lt 1) { throw 'VersionCode must be a positive integer.' }
if (-not (Test-Path -LiteralPath (Join-Path $atlasSigning 'channel-atlas-upload.jks')) -or -not (Test-Path -LiteralPath (Join-Path $atlasSigning 'key-password.txt'))) {
    throw 'Restore the existing .signing upload-key backup before building. Do not generate a different key for an update.'
}
if ($atlasStage -eq [IO.Path]::GetPathRoot($atlasStage) -or $atlasStage -eq $atlasRoot) { throw 'Use a dedicated short staging directory.' }
$atlasNode = (Get-Command node -ErrorAction Stop).Source
$atlasRuntime = Split-Path (Split-Path (Split-Path $atlasNode))
$atlasPnpm = Join-Path $atlasRuntime 'node\node_modules\pnpm\bin\pnpm.cjs'
if (-not (Test-Path -LiteralPath $atlasPnpm)) { throw 'The bundled pnpm runtime was not found.' }
if (-not $env:JAVA_HOME) {
    $atlasJdk = Get-ChildItem -LiteralPath (Join-Path $env:USERPROFILE '.gradle\jdks') -Directory | Where-Object { Test-Path -LiteralPath (Join-Path $_.FullName 'bin\java.exe') } | Select-Object -First 1
    if (-not $atlasJdk) { throw 'Set JAVA_HOME to an installed JDK 17 or later.' }
    $env:JAVA_HOME = $atlasJdk.FullName
}
if (-not $env:ANDROID_HOME) { $env:ANDROID_HOME = Join-Path $env:LOCALAPPDATA 'Android\Sdk' }
$env:PATH = "$env:JAVA_HOME\bin;$(Split-Path $atlasNode);$(Join-Path $atlasRuntime 'bin\fallback');$env:PATH"
$env:NODE_ENV = 'production'
$env:CI = '1'
New-Item -ItemType Directory -Force -Path $atlasStage,$atlasRelease | Out-Null
foreach ($atlasFile in @('package.json','pnpm-lock.yaml','app.json','app.config.ts','tsconfig.json','index.ts','App.tsx')) {
    Copy-Item -LiteralPath (Join-Path $atlasRoot $atlasFile) -Destination $atlasStage -Force
}
foreach ($atlasDir in @('src','assets','data')) {
    & robocopy (Join-Path $atlasRoot $atlasDir) (Join-Path $atlasStage $atlasDir) /E /NFL /NDL /NJH /NJS /NP | Out-Null
    if ($LASTEXITCODE -gt 7) { throw "Could not copy $atlasDir into the build workspace." }
}
$atlasConfigFile = Join-Path $atlasStage 'app.json'
$atlasConfig = Get-Content -LiteralPath $atlasConfigFile -Raw | ConvertFrom-Json
$atlasConfig.expo.android.versionCode = $VersionCode
$atlasConfig | ConvertTo-Json -Depth 30 | Set-Content -LiteralPath $atlasConfigFile
Push-Location -LiteralPath $atlasStage
try {
    & $atlasNode $atlasPnpm install --frozen-lockfile --node-linker=hoisted
    if ($LASTEXITCODE -ne 0) { throw 'Dependency installation failed.' }
    & $atlasNode node_modules/expo/bin/cli prebuild --platform android --no-install
    if ($LASTEXITCODE -ne 0) { throw 'Android prebuild failed.' }
    & $atlasNode (Join-Path $atlasRoot 'scripts\configure-android-release.cjs') $atlasStage $atlasSigning
    if ($LASTEXITCODE -ne 0) { throw 'Release signing configuration failed.' }
    $atlasSdk = $env:ANDROID_HOME.Replace('\','/')
    [IO.File]::WriteAllText((Join-Path $atlasStage 'android\local.properties'), "sdk.dir=$atlasSdk`n", [Text.UTF8Encoding]::new($false))
    Push-Location -LiteralPath (Join-Path $atlasStage 'android')
    try {
        & .\gradlew.bat :app:bundleRelease --no-daemon --max-workers=2 --console=plain 2>&1 | Tee-Object -FilePath (Join-Path $atlasRelease 'aab-build.log')
        if ($LASTEXITCODE -ne 0) { throw 'Android bundle build failed; see artifacts/releases/aab-build.log.' }
    } finally { Pop-Location }
    $atlasVersion = $atlasConfig.expo.version
    $atlasOutput = Join-Path $atlasRelease "Channel-Atlas-$atlasVersion-$VersionCode.aab"
    Copy-Item -LiteralPath (Join-Path $atlasStage 'android\app\build\outputs\bundle\release\app-release.aab') -Destination $atlasOutput -Force
    Write-Output "Signed release bundle: $atlasOutput"
} finally { Pop-Location }
