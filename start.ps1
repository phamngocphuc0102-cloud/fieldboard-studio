$ErrorActionPreference = 'Stop'
$env:PATH = "C:\Users\phamn\.local\nodejs;$env:PATH"
Set-Location $PSScriptRoot

if (-not (Test-Path "node_modules")) {
  Write-Host "Installing dependencies..."
  & npm.cmd install
}

if (-not (Test-Path ".next")) {
  Write-Host "Building application..."
  & npm.cmd run build
}

Write-Host "Starting FieldBoard on http://localhost:3000 ..."
Start-Job -ScriptBlock {
  Start-Sleep -Seconds 2
  Start-Process "http://localhost:3000"
} | Out-Null

& npm.cmd run start
