param([ValidateSet('web', 'android', 'ios', 'lan')][string]$Platform = 'web')
$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
$atlasNode = (Get-Command node -ErrorAction Stop).Source
$env:PATH = (Split-Path $atlasNode) + ';' + $env:PATH
if (-not (Test-Path -LiteralPath 'node_modules/expo/bin/cli')) {
    $atlasPnpm = Join-Path (Split-Path (Split-Path $atlasNode)) 'node_modules/pnpm/bin/pnpm.cjs'
    if (Test-Path -LiteralPath $atlasPnpm) {
        & $atlasNode $atlasPnpm install --frozen-lockfile
    } else {
        npm install
    }
    if ($LASTEXITCODE -ne 0) { throw 'Dependency installation failed.' }
}
if ($Platform -eq 'lan') {
    & $atlasNode node_modules/expo/bin/cli start --go --lan --port 8083
} else {
    & $atlasNode node_modules/expo/bin/cli start "--$Platform"
}
