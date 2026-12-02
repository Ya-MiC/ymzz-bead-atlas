# Test for install.ps1: Windows PowerShell 5.1 / PowerShell 7 on Windows (CI: installers.yml) and pwsh on Linux (box container).
param([Parameter(Mandatory)][string]$Installer)
$ErrorActionPreference = 'Stop'
$onWindows = [System.IO.Path]::DirectorySeparatorChar -eq '\'
$prefix = if ($onWindows) { Join-Path $env:LOCALAPPDATA 'ymzz-bead-atlas' } else { Join-Path $HOME '.local/share/ymzz-bead-atlas' }
$launcherName = if ($onWindows) { 'bin/bead-atlas.cmd' } else { 'bin/bead-atlas' }
Write-Output '--- 1. install via irm | iex form'
Get-Content -Raw -LiteralPath $Installer | Invoke-Expression
Write-Output '--- 2. checks'
if (-not (Test-Path (Join-Path $prefix $launcherName))) { throw 'launcher missing' }
$profileJson = Get-Content -Raw (Join-Path $HOME '.dsh/profiles/web/package.json')
if ($profileJson -notmatch '"@ymzz/bead-atlas"') { throw 'plugin not in profile' }
Write-Output '--- 3. pinned wrong checksum must refuse'
$env:BEAD_ATLAS_SHA512 = 'sha512-WRONG'
$failed = $false
try { & $Installer *> $null } catch { $failed = $true; Write-Output "refused: $($_.Exception.Message)" }
Remove-Item Env:BEAD_ATLAS_SHA512
if (-not $failed) { throw 'accepted a wrong pin' }
Write-Output '--- 4. uninstall via scriptblock form'
& ([scriptblock]::Create((Get-Content -Raw -LiteralPath $Installer))) -Uninstall
if (Test-Path $prefix) { throw 'prefix still exists' }
$profileJson = Get-Content -Raw (Join-Path $HOME '.dsh/profiles/web/package.json')
if ($profileJson -match '"@ymzz/bead-atlas"') { throw 'plugin still in profile' }
Write-Output 'ALL INSTALL.PS1 CHECKS PASSED'
