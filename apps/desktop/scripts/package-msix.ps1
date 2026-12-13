<#
.SYNOPSIS
  Pack, sign, and (optionally) install the desktop app as an MSIX using the
  Windows SDK MakeAppx/SignTool directly — no .Package (wapproj) project or
  DesktopBridge workload required.

.DESCRIPTION
  The layout directory must already contain AppxManifest.xml plus the Release
  payload (the manual loose-AppX layout). This script:
    1. Finds or creates a code-signing cert whose subject matches the
       manifest Publisher (stored in CurrentUser\My, trusted for the
       current user).
    2. Packs the layout with MakeAppx and signs it.
    3. With -Install, installs/upgrades via Add-AppxPackage.

  One-time machine trust (admin, for sideloading on this machine): import the
  exported .cer into Cert:\LocalMachine\TrustedPeople. The -TrustMachineCert
  switch does this via an elevated prompt, or run manually:
    Import-Certificate -FilePath <cer> -CertStoreLocation Cert:\LocalMachine\TrustedPeople

.EXAMPLE
  .\package-msix.ps1 -LayoutDir D:\ai-upcycler-target\desktop-layout -Install
#>
param(
  [Parameter(Mandatory = $true)][string]$LayoutDir,
  [string]$OutputMsix = '',
  [string]$CertSubject = '',
  [switch]$Install,
  [switch]$TrustMachineCert
)

$ErrorActionPreference = 'Stop'

$manifestPath = Join-Path $LayoutDir 'AppxManifest.xml'
if (-not (Test-Path $manifestPath)) { throw "Layout dir has no AppxManifest.xml: $LayoutDir" }
[xml]$manifest = Get-Content $manifestPath
$publisher = $manifest.Package.Identity.Publisher
if (-not $CertSubject) { $CertSubject = $publisher }
if (-not $OutputMsix) {
  $OutputMsix = Join-Path $LayoutDir 'AiUpcyclerDesktop.msix'
}

$kitsBin = 'C:\Program Files (x86)\Windows Kits\10\bin'
$makeappxDir = Get-ChildItem $kitsBin -Directory |
  Where-Object { Test-Path (Join-Path $_.FullName 'x64\makeappx.exe') } |
  Sort-Object Name -Descending | Select-Object -First 1
if (-not $makeappxDir) { throw "makeappx.exe not found under $kitsBin" }
$makeappx = Join-Path $makeappxDir.FullName 'x64\makeappx.exe'
$signtool = Join-Path $makeappxDir.FullName 'x64\signtool.exe'

$cert = Get-ChildItem Cert:\CurrentUser\My |
  Where-Object { $_.Subject -eq $CertSubject -and $_.HasPrivateKey } |
  Sort-Object NotAfter -Descending | Select-Object -First 1
if (-not $cert) {
  $cert = New-SelfSignedCertificate -Type Custom -Subject $CertSubject `
    -KeyUsage DigitalSignature -FriendlyName 'AiUpcyclerDesktop dev signing' `
    -CertStoreLocation 'Cert:\CurrentUser\My' `
    -TextExtension @('2.5.29.37={text}1.3.6.1.5.5.7.3.3', '2.5.29.19={text}')
  Write-Host "Created signing cert $($cert.Thumbprint)"
}
$cerPath = Join-Path $LayoutDir 'dev-signing.cer'
Export-Certificate -Cert $cert -FilePath $cerPath | Out-Null
Import-Certificate -FilePath $cerPath -CertStoreLocation 'Cert:\CurrentUser\TrustedPeople' | Out-Null

if ($TrustMachineCert) {
  $pwsh = (Get-Command pwsh -ErrorAction SilentlyContinue).Source
  if (-not $pwsh) { $pwsh = Join-Path $PSHOME 'pwsh.exe' }
  Start-Process $pwsh -Verb RunAs -Wait -ArgumentList '-NoProfile', '-Command',
    "Import-Certificate -FilePath `"$cerPath`" -CertStoreLocation Cert:\LocalMachine\TrustedPeople | Out-Null"
}

& $makeappx pack /d $LayoutDir /p $OutputMsix /o
if ($LASTEXITCODE -ne 0) { throw "makeappx pack failed ($LASTEXITCODE)" }
& $signtool sign /fd SHA256 /sha1 $cert.Thumbprint $OutputMsix
if ($LASTEXITCODE -ne 0) { throw "signtool sign failed ($LASTEXITCODE)" }
Write-Host "Signed MSIX: $OutputMsix (thumbprint $($cert.Thumbprint))"

if ($Install) {
  Add-AppxPackage -Path $OutputMsix -ForceApplicationShutdown -ErrorAction Stop
  Write-Host 'Installed. Launch with a single backslash, e.g.:'
  Write-Host '  explorer "shell:AppsFolder\AiUpcyclerDesktop_mh2jd6520dhr4!App"'
}
