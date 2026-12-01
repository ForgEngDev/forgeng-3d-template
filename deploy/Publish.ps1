param([switch]$UseExistingRelease)
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
function Invoke-Checked {
  param([string]$Command, [string[]]$Arguments)
  & $Command @Arguments
  if ($LASTEXITCODE -ne 0) { throw "$Command failed with exit code $LASTEXITCODE" }
}
$projectRoot = Split-Path -Parent $PSScriptRoot
Push-Location -LiteralPath $projectRoot
try {
  if (-not $UseExistingRelease) {
    Invoke-Checked -Command 'npm' -Arguments @('test')
    Invoke-Checked -Command 'npm' -Arguments @('run','package:release')
  }
  $release = Get-Content -LiteralPath '.releases/latest.json' -Raw | ConvertFrom-Json
  $releaseId = $release.releaseId
  if ($releaseId -notmatch '^\d{8}T\d{6}Z-[0-9a-f]{12}$') { throw 'Invalid release ID' }
  $payload = "/home/forge/buildings-deployments/$releaseId"
  [System.IO.File]::WriteAllText((Join-Path $projectRoot '.releases/request.json'), ($release | ConvertTo-Json -Depth 8), (New-Object System.Text.UTF8Encoding($false)))
  Invoke-Checked -Command 'ssh' -Arguments @('-o','BatchMode=yes','forgeng.dev',"mkdir -p $payload")
  Invoke-Checked -Command 'scp' -Arguments @(".releases/$releaseId.tar.gz","forgeng.dev:$payload/release.tar.gz")
  Invoke-Checked -Command 'scp' -Arguments @('deploy/release.py','deploy/activate.sh','.releases/request.json',"forgeng.dev:$payload/")
  $releaseDirectory = "/home/forge/aleksandar.pro/current/public-projects/buildings/releases/$releaseId"
  $stage = "if test -d $releaseDirectory; then action=restage; else action=stage; fi; " +
    "docker run --rm --network none -v /home/forge/aleksandar.pro/current/public-projects:/site " +
    "-v /home/forge/play.forgeng.dev:/config -v ${payload}:/payload python:3.12-alpine python /payload/release.py " + '$action'
  Invoke-Checked -Command 'ssh' -Arguments @('-o','BatchMode=yes','forgeng.dev',$stage)
  Invoke-Checked -Command 'ssh' -Arguments @('-o','BatchMode=yes','forgeng.dev',"sh $payload/activate.sh $releaseId")
  Invoke-Checked -Command 'node' -Arguments @('tools/verify-deployment.mjs')
  Invoke-Checked -Command 'scp' -Arguments @("forgeng.dev:$payload/staged.json",'.releases/deployed.json')
  Write-Host 'Published: https://play.forgeng.dev/buildings/current/'
} finally {
  Pop-Location
}
