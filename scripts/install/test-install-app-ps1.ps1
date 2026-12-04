# Test for install-app.ps1 (served as /install.ps1): Windows PowerShell 5.1 / PowerShell 7 on Windows
# (CI: installers.yml) and pwsh on Linux. Uses a fake local "release" folder, no network.
param([Parameter(Mandatory)][string]$Installer)
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version 3.0

$root = Join-Path ([System.IO.Path]::GetTempPath()) ('bead-app-test-' + [guid]::NewGuid().ToString('N'))
$release = Join-Path $root 'release'
$appHome = Join-Path $root 'app'
$dlDir = Join-Path $root 'downloads'
New-Item -ItemType Directory -Path $release, $dlDir -Force | Out-Null

function Get-Sha([string]$Path) { (Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash.ToLowerInvariant() }
function Write-ChecksumFile([hashtable]$Lines) {
    $text = ($Lines.GetEnumerator() | ForEach-Object { "$($_.Value)  $($_.Key)" }) -join "`n"
    [System.IO.File]::WriteAllText((Join-Path $release 'SHA256SUMS'), $text + "`n")
}
function Invoke-Refused([string]$What, [scriptblock]$Block) {
    $failed = $false
    try { & $Block *> $null } catch { $failed = $true; Write-Output "refused ($What): $($_.Exception.Message.Split("`n")[0])" }
    if (-not $failed) { throw "accepted: $What" }
}

try {
    # fake portable zip with a launcher, and a fake setup exe
    $payload = Join-Path $root 'payload'
    New-Item -ItemType Directory -Path $payload | Out-Null
    Set-Content -LiteralPath (Join-Path $payload 'Bead Atlas.cmd') -Value '@echo off' -Encoding ASCII
    $zip = Join-Path $release 'BeadAtlas-portable-win-x64.zip'
    Compress-Archive -Path (Join-Path $payload '*') -DestinationPath $zip
    $exe = Join-Path $release 'BeadAtlas-Setup-win-x64.exe'
    [System.IO.File]::WriteAllBytes($exe, [byte[]](77, 90, 0, 1, 2, 3))
    $good = @{ 'BeadAtlas-portable-win-x64.zip' = (Get-Sha $zip); 'BeadAtlas-Setup-win-x64.exe' = (Get-Sha $exe) }
    Write-ChecksumFile $good

    $env:BEAD_ATLAS_RELEASE_BASE = $release
    $env:BEAD_ATLAS_APP_HOME = $appHome
    $env:BEAD_ATLAS_DOWNLOAD_DIR = $dlDir

    Write-Output '--- 1. portable install via irm | iex form (correct SHA256SUMS)'
    Get-Content -Raw -LiteralPath $Installer | Invoke-Expression
    if (-not (Test-Path -LiteralPath (Join-Path $appHome 'Bead Atlas.cmd'))) { throw 'launcher missing after install' }
    if (-not (Test-Path -LiteralPath (Join-Path $appHome '.bead-atlas-portable'))) { throw 'marker missing after install' }

    Write-Output '--- 2. -DownloadOnly -Kind setup keeps only a verified file'
    & ([scriptblock]::Create((Get-Content -Raw -LiteralPath $Installer))) -Kind setup -DownloadOnly
    $saved = Join-Path $dlDir 'BeadAtlas-Setup-win-x64.exe'
    if (-not (Test-Path -LiteralPath $saved)) { throw 'verified exe not saved' }
    if ((Get-Sha $saved) -ne $good['BeadAtlas-Setup-win-x64.exe']) { throw 'saved exe hash differs' }
    Remove-Item -LiteralPath $saved

    Write-Output '--- 3. uninstall via scriptblock form'
    & ([scriptblock]::Create((Get-Content -Raw -LiteralPath $Installer))) -Uninstall
    if (Test-Path -LiteralPath $appHome) { throw 'app folder still exists after uninstall' }

    Write-Output '--- 4. NEGATIVE: SHA256SUMS lists a different hash -> refuse, nothing installed, nothing saved'
    $bad = @{ 'BeadAtlas-portable-win-x64.zip' = ('0' * 64); 'BeadAtlas-Setup-win-x64.exe' = ('f' * 64) }
    Write-ChecksumFile $bad
    Invoke-Refused 'portable checksum mismatch' { & $Installer }
    if (Test-Path -LiteralPath $appHome) { throw 'installed despite checksum mismatch' }
    Invoke-Refused 'setup checksum mismatch (download-only)' { & $Installer -Kind setup -DownloadOnly }
    if (Test-Path -LiteralPath (Join-Path $dlDir 'BeadAtlas-Setup-win-x64.exe')) { throw 'saved a file despite checksum mismatch' }

    Write-Output '--- 5. NEGATIVE: the file was tampered after SHA256SUMS was written'
    Write-ChecksumFile $good
    $bytes = [System.IO.File]::ReadAllBytes($zip)
    $bytes[$bytes.Length - 1] = $bytes[$bytes.Length - 1] -bxor 0xFF
    [System.IO.File]::WriteAllBytes($zip, $bytes)
    Invoke-Refused 'tampered zip' { & $Installer }
    if (Test-Path -LiteralPath $appHome) { throw 'installed a tampered zip' }

    Write-Output '--- 6. NEGATIVE: no SHA256SUMS line for the asset / duplicate lines'
    [System.IO.File]::WriteAllText((Join-Path $release 'SHA256SUMS'), "$(('a' * 64))  something-else.zip`n")
    Invoke-Refused 'missing line' { & $Installer -Kind setup -DownloadOnly }
    $h = $good['BeadAtlas-Setup-win-x64.exe']
    [System.IO.File]::WriteAllText((Join-Path $release 'SHA256SUMS'), "$h  BeadAtlas-Setup-win-x64.exe`n$h  BeadAtlas-Setup-win-x64.exe`n")
    Invoke-Refused 'duplicate line' { & $Installer -Kind setup -DownloadOnly }

    Write-Output '--- 7. NEGATIVE: pinned BEAD_ATLAS_SHA256 disagrees with SHA256SUMS'
    Write-ChecksumFile $good
    $env:BEAD_ATLAS_SHA256 = ('1' * 64)
    Invoke-Refused 'wrong pin' { & $Installer -Kind setup -DownloadOnly }
    $env:BEAD_ATLAS_SHA256 = $good['BeadAtlas-Setup-win-x64.exe']
    & $Installer -Kind setup -DownloadOnly *> $null
    if (-not (Test-Path -LiteralPath (Join-Path $dlDir 'BeadAtlas-Setup-win-x64.exe'))) { throw 'correct pin was refused' }
    Remove-Item Env:BEAD_ATLAS_SHA256

    Write-Output '--- 8. NEGATIVE: plain http to a non-loopback host is refused'
    $env:BEAD_ATLAS_RELEASE_BASE = 'http://example.com/release/'
    Invoke-Refused 'plain http' { & $Installer -DownloadOnly }

    Write-Output '--- 9. a folder this installer did not create is never deleted'
    $env:BEAD_ATLAS_RELEASE_BASE = $release
    New-Item -ItemType Directory -Path $appHome | Out-Null
    Set-Content -LiteralPath (Join-Path $appHome 'keep.txt') -Value 'user data'
    Invoke-Refused 'foreign folder uninstall' { & $Installer -Uninstall }
    if (-not (Test-Path -LiteralPath (Join-Path $appHome 'keep.txt'))) { throw 'deleted a folder it did not create' }

    Write-Output 'ALL INSTALL-APP.PS1 CHECKS PASSED'
} finally {
    foreach ($n in 'BEAD_ATLAS_RELEASE_BASE', 'BEAD_ATLAS_APP_HOME', 'BEAD_ATLAS_DOWNLOAD_DIR', 'BEAD_ATLAS_SHA256') {
        if (Test-Path "Env:$n") { Remove-Item "Env:$n" }
    }
    if (Test-Path -LiteralPath $root) { Remove-Item -LiteralPath $root -Recurse -Force -ErrorAction SilentlyContinue }
}
