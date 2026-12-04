<#
Beads, Yours (@ymzz/bead-atlas) - DSH plugin installer for Windows (PowerShell 5.1+ or PowerShell 7).

  irm https://raw.githubusercontent.com/Ya-MiC/ymzz-bead-atlas/main/scripts/install/install.ps1 | iex
  # uninstall:
  & ([scriptblock]::Create((irm https://raw.githubusercontent.com/Ya-MiC/ymzz-bead-atlas/main/scripts/install/install.ps1))) -Uninstall

What it does (nothing else):
  1. checks Node.js >= 24.9 and npm (it never installs Node, Python or system packages);
  2. resolves the plugin version on the npm registry and downloads that exact tarball;
  3. verifies the tarball SHA-512 against the registry record (and against $env:BEAD_ATLAS_SHA512
     when you pin one), and stops on mismatch;
  4. uses an existing `dsh` on PATH, or installs DeepSeek Harness (@deepseek-ai/dsh) into
     %LOCALAPPDATA%\ymzz-bead-atlas (no administrator rights);
  5. makes sure `pnpm` is on PATH (DSH runs it to install plugins): uses yours, or installs pnpm into
     the same private folder with npm (no administrator rights, never touches a global pnpm);
  6. runs `dsh plugin --profile web add @ymzz/bead-atlas@<version>` and checks that the profile
     lockfile records the same SHA-512;
  7. writes a launcher `bead-atlas.cmd` that runs `dsh web` (the plugin is in DSH's left sidebar).
It reports Python / Pillow status but does not install them.

Environment overrides: BEAD_ATLAS_VERSION (default latest), BEAD_ATLAS_SHA512, BEAD_ATLAS_DSH_VERSION
(default 0.2.2-rc.5), BEAD_ATLAS_PROFILE (default web), BEAD_ATLAS_HOME, BEAD_ATLAS_REGISTRY.
#>
[CmdletBinding()]
param(
    [switch]$Uninstall
)

function Install-BeadAtlas {
    [CmdletBinding()]
    param([switch]$Uninstall)

    Set-StrictMode -Version 3.0
    $ErrorActionPreference = 'Stop'

    $pkg = '@ymzz/bead-atlas'
    $versionSpec = if ($env:BEAD_ATLAS_VERSION) { $env:BEAD_ATLAS_VERSION } else { 'latest' }
    $dshVersion = if ($env:BEAD_ATLAS_DSH_VERSION) { $env:BEAD_ATLAS_DSH_VERSION } else { '0.2.2-rc.5' }
    $pnpmVersion = if ($env:BEAD_ATLAS_PNPM_VERSION) { $env:BEAD_ATLAS_PNPM_VERSION } else { '11.28.5' }
    $dshProfile = if ($env:BEAD_ATLAS_PROFILE) { $env:BEAD_ATLAS_PROFILE } else { 'web' }
    $registry = if ($env:BEAD_ATLAS_REGISTRY) { $env:BEAD_ATLAS_REGISTRY } else { 'https://registry.npmjs.org/' }
    $onWindows = [System.IO.Path]::DirectorySeparatorChar -eq '\'
    $userHome = [Environment]::GetFolderPath('UserProfile')
    if ($env:BEAD_ATLAS_HOME) {
        $prefix = $env:BEAD_ATLAS_HOME
    } elseif ($onWindows) {
        $prefix = Join-Path $env:LOCALAPPDATA 'ymzz-bead-atlas'
    } else {
        $dataHome = if ($env:XDG_DATA_HOME) { $env:XDG_DATA_HOME } else { Join-Path $userHome '.local/share' }
        $prefix = Join-Path $dataHome 'ymzz-bead-atlas'
    }
    $runtimeDir = Join-Path $prefix 'dsh-runtime'
    $binDir = Join-Path $prefix 'bin'
    $toolsDir = Join-Path $prefix 'tools'
    $toolsBin = Join-Path $toolsDir 'node_modules/.bin'
    $privateDsh = Join-Path $runtimeDir ('node_modules/.bin/' + $(if ($onWindows) { 'dsh.cmd' } else { 'dsh' }))

    function Write-Step([string]$Text) { Write-Host ''; Write-Host "==> $Text" -ForegroundColor Cyan }
    function Exit-Install([string]$Text) { throw "[bead-atlas] $Text" }
    # Windows PowerShell 5.1 turns anything a native program writes to stderr (npm/pnpm warnings) into a
    # terminating error under $ErrorActionPreference = 'Stop'. Run native programs with 'Continue' and
    # check $LASTEXITCODE ourselves.
    function Invoke-Native([scriptblock]$Block) {
        $saved = $ErrorActionPreference
        $ErrorActionPreference = 'Continue'
        try { & $Block } finally { $ErrorActionPreference = $saved }
    }
    function Use-PrivatePnpm {
        if (Test-Path -LiteralPath $toolsBin) { $env:PATH = $toolsBin + [System.IO.Path]::PathSeparator + $env:PATH }
    }

    if ($dshProfile -notmatch '^[A-Za-z0-9._-]+$') { Exit-Install 'BEAD_ATLAS_PROFILE must be letters, digits, dot, dash or underscore.' }

    # GitHub's Windows runners (and some company images) are elevated. Still install into the
    # current user's folder; do not refuse, because the script never writes under Program Files.
    if ($onWindows) {
        $principal = New-Object Security.Principal.WindowsPrincipal([Security.Principal.WindowsIdentity]::GetCurrent())
        if ($principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
            Write-Host "You are running as administrator. Installation continues into your user folder ($prefix); elevated rights are not used. A normal (non-administrator) PowerShell window is preferred." -ForegroundColor Yellow
        }
    }

    # On Windows call npm.cmd so a restrictive execution policy on npm.ps1 does not matter.
    $npm = if ($onWindows) { 'npm.cmd' } else { 'npm' }

    function Find-Dsh {
        if (Test-Path -LiteralPath $privateDsh) { return $privateDsh }
        $cmd = Get-Command -Name $(if ($onWindows) { 'dsh.cmd' } else { 'dsh' }) -ErrorAction SilentlyContinue
        if ($cmd) { return $cmd.Source }
        return $null
    }

    if ($Uninstall) {
        Write-Step "Uninstalling $pkg from DSH profile '$dshProfile'"
        $dsh = Find-Dsh
        if ($dsh) {
            Use-PrivatePnpm
            Invoke-Native { & $dsh plugin --profile $dshProfile remove $pkg }
            if ($LASTEXITCODE -ne 0) { Write-Host "(plugin was not installed in profile '$dshProfile')" }
        } else {
            Write-Host 'dsh not found; nothing to remove from a profile.'
        }
        if (Test-Path -LiteralPath $prefix) {
            Remove-Item -LiteralPath $prefix -Recurse -Force
            Write-Host "Removed $prefix"
        }
        Write-Host ''
        Write-Host 'Done. Your DSH data ($env:DSH_HOME, default ~\.dsh) was left untouched.'
        return
    }

    Write-Step 'Checking Node.js and npm'
    if (-not (Get-Command node -ErrorAction SilentlyContinue)) { Exit-Install 'Node.js 24.9 or newer is required: https://nodejs.org/ (LTS 24).' }
    if (-not (Get-Command $npm -ErrorAction SilentlyContinue)) { Exit-Install 'npm was not found (it ships with Node.js).' }
    $nodeVersion = (& node -p 'process.versions.node').Trim()
    $parts = $nodeVersion.Split('.')
    $major = [int]$parts[0]; $minor = [int]$parts[1]
    if (-not ($major -gt 24 -or ($major -eq 24 -and $minor -ge 9))) { Exit-Install "Node.js $nodeVersion is too old; DSH and this plugin need >= 24.9.0." }
    Write-Host "Node.js $nodeVersion, npm $((& $npm --version).Trim())"

    $tmp = Join-Path ([System.IO.Path]::GetTempPath()) ('bead-atlas-' + [guid]::NewGuid().ToString('N'))
    New-Item -ItemType Directory -Path $tmp | Out-Null
    try {
        Write-Step "Resolving $pkg@$versionSpec on $registry"
        $version = (Invoke-Native { & $npm view "$pkg@$versionSpec" version --registry $registry 2>$null } | Select-Object -Last 1)
        if ($version) { $version = $version.Trim().Trim("'", '"') }
        if (-not $version -or $version -notmatch '^[0-9A-Za-z.+-]+$') { Exit-Install "Could not resolve $pkg@$versionSpec (network or registry problem)." }
        $integrity = (Invoke-Native { & $npm view "$pkg@$version" dist.integrity --registry $registry 2>$null } | Select-Object -Last 1)
        if ($integrity) { $integrity = $integrity.Trim().Trim("'", '"') }
        if (-not $integrity -or -not $integrity.StartsWith('sha512-')) { Exit-Install "Registry returned no sha512 integrity for $pkg@$version." }
        Write-Host "version   $version"
        Write-Host "integrity $integrity"
        if ($env:BEAD_ATLAS_SHA512 -and $env:BEAD_ATLAS_SHA512 -ne $integrity) { Exit-Install 'Registry integrity does not match your pinned BEAD_ATLAS_SHA512.' }

        Write-Step 'Downloading and verifying the tarball'
        Push-Location -LiteralPath $tmp
        # Do not pipe npm to Out-Null: Windows PowerShell 5.1 can deadlock on npm.cmd's stdout.
        try { Invoke-Native { & $npm pack "$pkg@$version" --registry $registry --silent --progress=false } } finally { Pop-Location }
        if ($LASTEXITCODE -ne 0) { Exit-Install 'Download failed.' }
        $tgz = Get-ChildItem -LiteralPath $tmp -Filter '*.tgz' | Select-Object -First 1
        if (-not $tgz) { Exit-Install 'Download produced no tarball.' }
        $sha = [System.Security.Cryptography.SHA512]::Create()
        try { $bytes = [System.IO.File]::ReadAllBytes($tgz.FullName); $actual = 'sha512-' + [Convert]::ToBase64String($sha.ComputeHash($bytes)) } finally { $sha.Dispose() }
        if ($actual -ne $integrity) { Exit-Install "SHA-512 mismatch: got $actual, expected $integrity. Nothing was installed." }
        Write-Host "SHA-512 OK ($($tgz.Name))"
    } finally {
        Remove-Item -LiteralPath $tmp -Recurse -Force -ErrorAction SilentlyContinue
    }

    Write-Step 'Locating DeepSeek Harness (dsh)'
    $dsh = Find-Dsh
    if (-not $dsh) {
        Write-Host "dsh not found; installing @deepseek-ai/dsh@$dshVersion into $runtimeDir (no administrator rights needed)"
        New-Item -ItemType Directory -Force -Path $runtimeDir | Out-Null
        $manifest = Join-Path $runtimeDir 'package.json'
        if (-not (Test-Path -LiteralPath $manifest)) { Set-Content -LiteralPath $manifest -Value '{ "name": "bead-atlas-dsh-runtime", "private": true }' -Encoding ASCII }
        Invoke-Native { & $npm install --prefix $runtimeDir "@deepseek-ai/dsh@$dshVersion" --registry $registry --no-fund --no-audit --loglevel=error --progress=false }
        if ($LASTEXITCODE -ne 0) { Exit-Install 'Installing DSH failed.' }
        $dsh = $privateDsh
        if (-not (Test-Path -LiteralPath $dsh)) { Exit-Install 'DSH installed but its dsh command is missing.' }
    }
    Write-Host "dsh: $dsh ($((Invoke-Native { & $dsh --version }) -join ' '))"

    Write-Step 'Making sure pnpm is available (DSH runs it to install plugins)'
    $pnpmCmd = Get-Command -Name $(if ($onWindows) { 'pnpm.cmd' } else { 'pnpm' }) -ErrorAction SilentlyContinue
    if ($pnpmCmd) {
        Write-Host "pnpm on PATH: $($pnpmCmd.Source)"
    } else {
        Write-Host "pnpm not found; installing pnpm@$pnpmVersion into $toolsDir (no administrator rights needed)"
        New-Item -ItemType Directory -Force -Path $toolsDir | Out-Null
        $toolsManifest = Join-Path $toolsDir 'package.json'
        if (-not (Test-Path -LiteralPath $toolsManifest)) { Set-Content -LiteralPath $toolsManifest -Value '{ "name": "bead-atlas-tools", "private": true }' -Encoding ASCII }
        Invoke-Native { & $npm install --prefix $toolsDir "pnpm@$pnpmVersion" --registry $registry --no-fund --no-audit --loglevel=error --progress=false }
        if ($LASTEXITCODE -ne 0) { Exit-Install 'Installing pnpm failed.' }
        Use-PrivatePnpm
        if (-not (Get-Command -Name $(if ($onWindows) { 'pnpm.cmd' } else { 'pnpm' }) -ErrorAction SilentlyContinue)) { Exit-Install 'pnpm installed but is not runnable.' }
    }

    Write-Step "Adding the plugin to DSH profile '$dshProfile'"
    Invoke-Native { & $dsh plugin --profile $dshProfile add "$pkg@$version" }
    if ($LASTEXITCODE -ne 0) { Exit-Install 'dsh plugin add failed.' }

    $dshHome = if ($env:DSH_HOME) { $env:DSH_HOME } else { Join-Path $userHome '.dsh' }
    $lock = Join-Path $dshHome "profiles/$dshProfile/pnpm-lock.yaml"
    if (Test-Path -LiteralPath $lock) {
        if (Select-String -LiteralPath $lock -SimpleMatch -Pattern $integrity -Quiet) {
            Write-Host 'Profile lockfile records the same SHA-512: OK'
        } else {
            Exit-Install "Profile lockfile ($lock) does not record the verified SHA-512. Run with -Uninstall and report this."
        }
    } else {
        Write-Host "(profile lockfile not found at $lock; skipped lockfile check)"
    }

    New-Item -ItemType Directory -Force -Path $binDir | Out-Null
    if ($onWindows) {
        $launcher = Join-Path $binDir 'bead-atlas.cmd'
        Set-Content -LiteralPath $launcher -Encoding ASCII -Value @("@echo off", "rem Starts DeepSeek Harness with the Beads, Yours plugin (profile: $dshProfile).", "if exist `"$toolsBin`" set `"PATH=$toolsBin;%PATH%`"", "`"$dsh`" web %*")
    } else {
        $launcher = Join-Path $binDir 'bead-atlas'
        Set-Content -LiteralPath $launcher -Encoding ASCII -Value @('#!/bin/sh', "[ -d `"$toolsBin`" ] && PATH=`"${toolsBin}:`$PATH`" && export PATH", "exec `"$dsh`" web `"`$@`"")
        & chmod 755 $launcher
    }

    Write-Step 'Python engine check (the plugin runs a local Python converter)'
    $py = $null
    foreach ($c in @('python', 'python3', 'py')) {
        $found = Get-Command $c -ErrorAction SilentlyContinue
        if ($found) { $py = $found.Source; break }
    }
    # Single quotes inside the Python: Windows PowerShell 5.1 strips embedded " when calling a native exe.
    $check = "import sys,PIL;v=tuple(int(x) for x in PIL.__version__.split('.')[:2]);sys.exit(0 if sys.version_info>=(3,10) and v>=(12,1) else 1)"
    if (-not $py) {
        Write-Host 'WARNING: Python 3.10+ not found. Install it from https://www.python.org/ (tick "Add python.exe to PATH"), then:' -ForegroundColor Yellow
        Write-Host '  python -m pip install --user "Pillow>=12.1"'
    } else {
        # 5.1 also turns native stderr into a terminating error under $ErrorActionPreference = Stop.
        Invoke-Native { & $py -c $check 2>$null | Out-Null }
        if ($LASTEXITCODE -eq 0) {
            Write-Host "$((Invoke-Native { & $py --version 2>&1 }) -join ' ') with Pillow: OK"
        } else {
            Write-Host "WARNING: $py needs Python >= 3.10 and Pillow >= 12.1. Fix with:" -ForegroundColor Yellow
            Write-Host "  `"$py`" -m pip install --user `"Pillow>=12.1`""
            Write-Host "(The plugin panel also shows this and has a 'Re-check' button.)"
        }
    }

    Write-Host ''
    Write-Host "Installed Beads, Yours $version into DSH profile '$dshProfile'." -ForegroundColor Green
    Write-Host "Start it:   $launcher   (same as: `"$dsh`" web)"
    Write-Host "Then open the browser link it prints; 'Bead Atlas' is in the left sidebar."
    Write-Host 'Uninstall:  & ([scriptblock]::Create((irm https://raw.githubusercontent.com/Ya-MiC/ymzz-bead-atlas/main/scripts/install/install.ps1))) -Uninstall'
    Write-Host "            (or: `"$dsh`" plugin --profile $dshProfile remove $pkg)"
    Write-Host 'License and commercial use: https://github.com/Ya-MiC/ymzz-bead-atlas#license'
}

# Everything runs inside the function, so a partially downloaded script does nothing.
Install-BeadAtlas -Uninstall:$Uninstall
