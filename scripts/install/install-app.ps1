<#
Beads, Yours (Bead Atlas) - Windows app installer with mandatory SHA-256 check (PowerShell 5.1+ or PowerShell 7).

Served on the web preview as /install.ps1 (Cloudflare Pages / GitHub Pages copy this file there at build time):

  irm https://<preview-domain>/install.ps1 | iex
  # setup .exe instead of the portable .zip:
  & ([scriptblock]::Create((irm https://<preview-domain>/install.ps1))) -Kind setup
  # only download and verify, do not install:
  & ([scriptblock]::Create((irm https://<preview-domain>/install.ps1))) -DownloadOnly
  # uninstall:
  & ([scriptblock]::Create((irm https://<preview-domain>/install.ps1))) -Uninstall

What it does (nothing else):
  1. downloads SHA256SUMS from the GitHub Release (latest, or BEAD_ATLAS_APP_VERSION);
  2. downloads BeadAtlas-portable-win-x64.zip (default) or BeadAtlas-Setup-win-x64.exe (-Kind setup)
     into a private temporary folder;
  3. computes its SHA-256 and compares it with the SHA256SUMS line for that exact file name
     (and with $env:BEAD_ATLAS_SHA256 when you pin one). Any mismatch, a missing line or a duplicate
     line deletes the download and stops BEFORE anything is installed or run;
  4. portable: extracts into %LOCALAPPDATA%\Programs\BeadAtlas-portable (no administrator rights);
     setup: runs the verified installer silently for the current user (it is built with
     PrivilegesRequired=lowest, installs into %LOCALAPPDATA%\Programs\BeadAtlas).

Note: `irm | iex` cannot verify this script itself before it runs. To check the script first, download it,
compare its SHA-256 with install-scripts.sha256 on the same site (or SHA256SUMS of the Release), then run it.

Environment overrides: BEAD_ATLAS_APP_VERSION (e.g. 0.2.0; default latest), BEAD_ATLAS_SHA256 (pin),
BEAD_ATLAS_APP_HOME (portable folder), BEAD_ATLAS_DOWNLOAD_DIR (-DownloadOnly target),
BEAD_ATLAS_RELEASE_BASE (https URL, loopback http URL, or a local folder; used by tests and mirrors).
#>
[CmdletBinding()]
param(
    [ValidateSet('portable', 'setup')]
    [string]$Kind = 'portable',
    [switch]$DownloadOnly,
    [switch]$Uninstall
)

function Install-BeadAtlasApp {
    [CmdletBinding()]
    param(
        [string]$Kind = 'portable',
        [switch]$DownloadOnly,
        [switch]$Uninstall
    )

    Set-StrictMode -Version 3.0
    $ErrorActionPreference = 'Stop'
    $ProgressPreference = 'SilentlyContinue'

    $repo = 'https://github.com/Ya-MiC/ymzz-bead-atlas'
    $assets = @{
        portable = 'BeadAtlas-portable-win-x64.zip'
        setup    = 'BeadAtlas-Setup-win-x64.exe'
    }
    $onWindows = [System.IO.Path]::DirectorySeparatorChar -eq '\'
    $userHome = [Environment]::GetFolderPath('UserProfile')
    if ($env:BEAD_ATLAS_APP_HOME) {
        $prefix = $env:BEAD_ATLAS_APP_HOME
    } elseif ($onWindows) {
        $prefix = Join-Path (Join-Path $env:LOCALAPPDATA 'Programs') 'BeadAtlas-portable'
    } else {
        $prefix = Join-Path (Join-Path $userHome '.local/share') 'bead-atlas-app'
    }
    $marker = '.bead-atlas-portable'

    function Write-Step([string]$Text) { Write-Host ''; Write-Host "==> $Text" -ForegroundColor Cyan }
    function Exit-Install([string]$Text) { throw "[bead-atlas] $Text" }

    if ($Kind -ne 'portable' -and $Kind -ne 'setup') { Exit-Install "-Kind must be 'portable' or 'setup'." }

    # ---------- uninstall ----------
    if ($Uninstall) {
        Write-Step 'Uninstalling Beads, Yours (app)'
        $portableMarker = Join-Path $prefix $marker
        if (Test-Path -LiteralPath $portableMarker) {
            Remove-Item -LiteralPath $prefix -Recurse -Force
            Write-Host "Removed portable app: $prefix"
        } elseif (Test-Path -LiteralPath $prefix) {
            Exit-Install "$prefix exists but was not created by this installer (no $marker file); not touching it."
        } else {
            Write-Host "No portable app at $prefix"
        }
        if ($onWindows) {
            $unins = Join-Path (Join-Path (Join-Path $env:LOCALAPPDATA 'Programs') 'BeadAtlas') 'unins000.exe'
            if (Test-Path -LiteralPath $unins) {
                $p = Start-Process -FilePath $unins -ArgumentList '/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART' -Wait -PassThru
                if ($p.ExitCode -ne 0) { Exit-Install "Uninstaller exited with $($p.ExitCode)" }
                Write-Host 'Removed installed app (setup).'
            }
        }
        Write-Host 'Done.' -ForegroundColor Green
        return
    }

    # ---------- where to download from ----------
    if ($env:BEAD_ATLAS_RELEASE_BASE) {
        $base = $env:BEAD_ATLAS_RELEASE_BASE
    } elseif ($env:BEAD_ATLAS_APP_VERSION) {
        $ver = $env:BEAD_ATLAS_APP_VERSION.TrimStart('v')
        if ($ver -notmatch '^[0-9]+\.[0-9]+\.[0-9]+([-.][0-9A-Za-z.-]+)?$') { Exit-Install 'BEAD_ATLAS_APP_VERSION must look like 0.2.0' }
        $base = "$repo/releases/download/v$ver/"
    } else {
        $base = "$repo/releases/latest/download/"
    }
    $baseIsDir = $false
    if ($base -match '^https://') {
        if (-not $base.EndsWith('/')) { $base = $base + '/' }
    } elseif ($base -match '^http://(127\.0\.0\.1|localhost)(:[0-9]+)?/') {
        if (-not $base.EndsWith('/')) { $base = $base + '/' }
    } elseif (Test-Path -LiteralPath $base -PathType Container) {
        $baseIsDir = $true
    } else {
        Exit-Install "Release source must be an https:// URL, a loopback http:// URL, or an existing folder: $base"
    }

    if ($onWindows -and $PSVersionTable.PSVersion.Major -lt 6) {
        # Windows PowerShell 5.1 may default to TLS 1.0; GitHub needs TLS 1.2.
        [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
    }

    function Get-ReleaseFile([string]$Name, [string]$Dest) {
        if ($baseIsDir) {
            $src = Join-Path $base $Name
            if (-not (Test-Path -LiteralPath $src -PathType Leaf)) { Exit-Install "missing $Name in $base" }
            Copy-Item -LiteralPath $src -Destination $Dest -Force
        } else {
            try {
                Invoke-WebRequest -Uri ($base + $Name) -OutFile $Dest -UseBasicParsing
            } catch {
                Exit-Install "download failed: $($base + $Name) ($($_.Exception.Message))"
            }
        }
    }

    $assetName = $assets[$Kind]
    $work = Join-Path ([System.IO.Path]::GetTempPath()) ('bead-atlas-' + [guid]::NewGuid().ToString('N'))
    New-Item -ItemType Directory -Path $work | Out-Null
    try {
        # ---------- 1. SHA256SUMS ----------
        Write-Step "Downloading SHA256SUMS from $base"
        $sumsFile = Join-Path $work 'SHA256SUMS'
        Get-ReleaseFile 'SHA256SUMS' $sumsFile
        $hits = @()
        foreach ($line in (Get-Content -LiteralPath $sumsFile)) {
            $m = [regex]::Match($line, '^\s*([0-9A-Fa-f]{64})\s+\*?(.+?)\s*$')
            if ($m.Success -and $m.Groups[2].Value -ceq $assetName) { $hits += $m.Groups[1].Value.ToLowerInvariant() }
        }
        if ($hits.Count -eq 0) { Exit-Install "SHA256SUMS has no line for $assetName; refusing to install." }
        if ($hits.Count -gt 1) { Exit-Install "SHA256SUMS has $($hits.Count) lines for $assetName; refusing to install." }
        $expected = $hits[0]
        if ($env:BEAD_ATLAS_SHA256) {
            $pin = $env:BEAD_ATLAS_SHA256.Trim().ToLowerInvariant()
            if ($pin -notmatch '^[0-9a-f]{64}$') { Exit-Install 'BEAD_ATLAS_SHA256 must be 64 hex characters.' }
            if ($pin -ne $expected) { Exit-Install "pinned BEAD_ATLAS_SHA256 $pin does not match SHA256SUMS ($expected); refusing to install." }
        }

        # ---------- 2. download ----------
        Write-Step "Downloading $assetName"
        $file = Join-Path $work $assetName
        Get-ReleaseFile $assetName $file

        # ---------- 3. verify ----------
        Write-Step 'Verifying SHA-256'
        $actual = (Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash.ToLowerInvariant()
        if ($actual -ne $expected) {
            Remove-Item -LiteralPath $file -Force
            Exit-Install "SHA-256 mismatch for $assetName`n  expected $expected`n  actual   $actual`nThe download was deleted and nothing was installed."
        }
        Write-Host "SHA-256 OK  $actual  $assetName"

        # ---------- 4. install ----------
        if ($DownloadOnly) {
            if ($env:BEAD_ATLAS_DOWNLOAD_DIR) { $outDir = $env:BEAD_ATLAS_DOWNLOAD_DIR } else { $outDir = Join-Path $userHome 'Downloads' }
            if (-not (Test-Path -LiteralPath $outDir)) { New-Item -ItemType Directory -Path $outDir -Force | Out-Null }
            $dest = Join-Path $outDir $assetName
            Move-Item -LiteralPath $file -Destination $dest -Force
            Write-Host ''
            Write-Host "Verified file saved to: $dest" -ForegroundColor Green
            return
        }

        if ($Kind -eq 'setup') {
            if (-not $onWindows) { Exit-Install 'The setup .exe runs only on Windows; use -Kind portable or -DownloadOnly.' }
            Write-Step 'Running the verified installer (current user, silent)'
            $p = Start-Process -FilePath $file -ArgumentList '/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART', '/SP-' -Wait -PassThru
            if ($p.ExitCode -ne 0) { Exit-Install "Installer exited with $($p.ExitCode)" }
            Write-Host ''
            Write-Host 'Installed Beads, Yours. Start it from the Start menu: Bead Atlas.' -ForegroundColor Green
            return
        }

        Write-Step "Extracting into $prefix"
        if (Test-Path -LiteralPath $prefix) {
            if (-not (Test-Path -LiteralPath (Join-Path $prefix $marker))) {
                Exit-Install "$prefix already exists and was not created by this installer; move it away or set BEAD_ATLAS_APP_HOME."
            }
            Remove-Item -LiteralPath $prefix -Recurse -Force
        }
        New-Item -ItemType Directory -Path $prefix -Force | Out-Null
        Expand-Archive -LiteralPath $file -DestinationPath $prefix -Force
        Set-Content -LiteralPath (Join-Path $prefix $marker) -Value ("sha256=$actual`nfile=$assetName`nsource=$base") -Encoding ASCII
        $launcher = Join-Path $prefix 'Bead Atlas.cmd'
        if (-not (Test-Path -LiteralPath $launcher)) {
            $found = Get-ChildItem -LiteralPath $prefix -Recurse -Filter 'Bead Atlas.cmd' -ErrorAction SilentlyContinue | Select-Object -First 1
            if ($found) { $launcher = $found.FullName }
        }
        Write-Host ''
        Write-Host "Installed Beads, Yours (portable) into $prefix" -ForegroundColor Green
        Write-Host "Start it:   `"$launcher`""
        Write-Host 'Uninstall:  run the same one-line command with -Uninstall (see the download page).'
        Write-Host 'License: AGPL-3.0-only, commercial license available: https://github.com/Ya-MiC/ymzz-bead-atlas#license'
    } finally {
        if (Test-Path -LiteralPath $work) { Remove-Item -LiteralPath $work -Recurse -Force -ErrorAction SilentlyContinue }
    }
}

# Everything runs inside the function, so a partially downloaded script does nothing.
Install-BeadAtlasApp -Kind $Kind -DownloadOnly:$DownloadOnly -Uninstall:$Uninstall
