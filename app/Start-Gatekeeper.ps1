param([ValidateRange(1024,65535)][int]$Port=3140,[switch]$Rebuild)
$ErrorActionPreference="Stop"
Push-Location $PSScriptRoot
try {
 if (!(Test-Path "node_modules/next/dist/bin/next")) {
  npm.cmd ci
  if ($LASTEXITCODE) {throw "Dependency installation failed"}
 }
 if ($Rebuild -or !(Test-Path ".next/BUILD_ID")) {
  node node_modules/next/dist/bin/next build
  if ($LASTEXITCODE) {throw "Build failed"}
 }
 Write-Host "Gatekeeper will be available at http://127.0.0.1:$Port/inbox"
 node node_modules/next/dist/bin/next start -H 127.0.0.1 -p $Port
 if ($LASTEXITCODE) {throw "Server stopped. Check the port and build."}
} finally { Pop-Location }
