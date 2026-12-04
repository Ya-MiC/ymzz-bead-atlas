# Test for install.ps1: Windows PowerShell 5.1 / PowerShell 7 on Windows (CI: installers.yml) and pwsh on Linux.
# Does not download @deepseek-ai/dsh or talk to registry.npmjs.org (that npm install took ~15 min on
# Windows pwsh and hung past the 20-minute job limit on Windows PowerShell 5.1). Instead:
#   - a loopback npm registry serves a tiny @ymzz/bead-atlas tarball whose SHA-512 must match the packument;
#   - a mock `dsh` (and `pnpm`) on PATH so the installer never npm-installs those tools.
# SHA-512 enforcement is unchanged: a wrong pin, and a packument whose integrity does not match the
# bytes, must refuse. The mock records the verified integrity in the profile lockfile, as real dsh/pnpm would.
param([Parameter(Mandatory)][string]$Installer)
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version 3.0
$ProgressPreference = 'SilentlyContinue'

$onWindows = [System.IO.Path]::DirectorySeparatorChar -eq '\'
$root = Join-Path ([System.IO.Path]::GetTempPath()) ('bead-plugin-test-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $root | Out-Null

$pkgName = '@ymzz/bead-atlas'
$pkgVersion = '1.0.0-ci'
$savedPath = $env:PATH
$savedHome = $env:BEAD_ATLAS_HOME
$savedDsh = $env:DSH_HOME
$savedReg = $env:BEAD_ATLAS_REGISTRY
$savedVer = $env:BEAD_ATLAS_VERSION
$savedPin = $env:BEAD_ATLAS_SHA512
$savedIntegrity = $env:BEAD_ATLAS_TEST_INTEGRITY
$regProc = $null

function Get-Sha512Integrity([string]$Path) {
    $sha = [System.Security.Cryptography.SHA512]::Create()
    try {
        $bytes = [System.IO.File]::ReadAllBytes($Path)
        return 'sha512-' + [Convert]::ToBase64String($sha.ComputeHash($bytes))
    } finally { $sha.Dispose() }
}
function Start-NodeHidden([string[]]$ArgumentList, [string]$StdOut, [string]$StdErr) {
    $p = @{
        FilePath = 'node'
        ArgumentList = $ArgumentList
        PassThru = $true
        RedirectStandardOutput = $StdOut
        RedirectStandardError = $StdErr
    }
    # -WindowStyle is a no-op / unsupported on some non-Windows pwsh builds.
    if ($onWindows) { $p.WindowStyle = 'Hidden' }
    return Start-Process @p
}

try {
    $pkgDir = Join-Path $root 'pkg'
    New-Item -ItemType Directory -Path $pkgDir | Out-Null
    Set-Content -LiteralPath (Join-Path $pkgDir 'package.json') -Encoding ASCII -Value (@'
{"name":"@ymzz/bead-atlas","version":"1.0.0-ci","description":"CI fixture","license":"MIT"}
'@)
    Set-Content -LiteralPath (Join-Path $pkgDir 'index.js') -Encoding ASCII -Value 'module.exports = {};'
    Push-Location -LiteralPath $pkgDir
    try {
        & npm pack --silent --ignore-scripts --progress=false
        if ($LASTEXITCODE -ne 0) { throw 'npm pack of the fixture failed' }
    } finally { Pop-Location }
    $tgz = Get-ChildItem -LiteralPath $pkgDir -Filter '*.tgz' | Select-Object -First 1
    if (-not $tgz) { throw 'npm pack produced no tarball' }
    $integrity = Get-Sha512Integrity $tgz.FullName

    $mockBin = Join-Path $root 'mock-bin'
    New-Item -ItemType Directory -Path $mockBin | Out-Null
    $mockJs = Join-Path $mockBin 'dsh-mock.cjs'
    Set-Content -LiteralPath $mockJs -Encoding ASCII -Value @'
const fs = require('fs');
const os = require('os');
const path = require('path');
const args = process.argv.slice(2);
if (args[0] === '--version') { process.stdout.write('0.0.0-mock\n'); process.exit(0); }
if (args[0] !== 'plugin') { process.stderr.write('dsh-mock: unsupported: ' + args.join(' ') + '\n'); process.exit(2); }
const pi = args.indexOf('--profile');
if (pi < 0 || !args[pi + 1] || !args[pi + 2]) { process.stderr.write('dsh-mock: need --profile\n'); process.exit(2); }
const profile = args[pi + 1];
const action = args[pi + 2];
const spec = args[pi + 3] || '';
const home = process.env.DSH_HOME || path.join(os.homedir(), '.dsh');
const dir = path.join(home, 'profiles', profile);
fs.mkdirSync(dir, { recursive: true });
const pjPath = path.join(dir, 'package.json');
const lockPath = path.join(dir, 'pnpm-lock.yaml');
let pj = { name: 'dsh-profile-' + profile, private: true, dependencies: {} };
if (fs.existsSync(pjPath)) {
  try { pj = JSON.parse(fs.readFileSync(pjPath, 'utf8')); } catch (e) { /* start fresh */ }
  if (!pj.dependencies) pj.dependencies = {};
}
function parseSpec(s) {
  if (s.charAt(0) === '@') {
    const at = s.lastIndexOf('@');
    if (at > 0) return { name: s.slice(0, at), version: s.slice(at + 1) };
    return { name: s, version: '' };
  }
  const parts = s.split('@');
  return { name: parts[0], version: parts[1] || '' };
}
if (action === 'add') {
  const p = parseSpec(spec);
  const integrity = process.env.BEAD_ATLAS_TEST_INTEGRITY;
  if (!integrity) { process.stderr.write('dsh-mock: BEAD_ATLAS_TEST_INTEGRITY is not set\n'); process.exit(2); }
  pj.dependencies[p.name] = p.version || 'latest';
  fs.writeFileSync(pjPath, JSON.stringify(pj, null, 2) + '\n');
  fs.writeFileSync(lockPath, 'lockfileVersion: "9.0"\npackages:\n  "' + p.name + '@' + p.version + '":\n    resolution: {integrity: ' + integrity + '}\n');
  process.exit(0);
}
if (action === 'remove') {
  const p = parseSpec(spec);
  delete pj.dependencies[p.name];
  fs.writeFileSync(pjPath, JSON.stringify(pj, null, 2) + '\n');
  fs.writeFileSync(lockPath, 'lockfileVersion: "9.0"\npackages: {}\n');
  process.exit(0);
}
process.stderr.write('dsh-mock: unsupported plugin action ' + action + '\n');
process.exit(2);
'@
    if ($onWindows) {
        Set-Content -LiteralPath (Join-Path $mockBin 'dsh.cmd') -Encoding ASCII -Value "@echo off`r`nnode `"%~dp0dsh-mock.cjs`" %*"
        Set-Content -LiteralPath (Join-Path $mockBin 'pnpm.cmd') -Encoding ASCII -Value "@echo off`r`necho pnpm-mock`r`nexit /b 0"
    } else {
        $dshSh = Join-Path $mockBin 'dsh'
        $pnpmSh = Join-Path $mockBin 'pnpm'
        Set-Content -LiteralPath $dshSh -Encoding ASCII -Value @'
#!/bin/sh
exec node "$(dirname "$0")/dsh-mock.cjs" "$@"
'@
        Set-Content -LiteralPath $pnpmSh -Encoding ASCII -Value @'
#!/bin/sh
echo pnpm-mock
exit 0
'@
        & chmod 755 $dshSh
        & chmod 755 $pnpmSh
    }

    $serverJs = Join-Path $root 'registry.cjs'
    $portFile = Join-Path $root 'port'
    $regOut = Join-Path $root 'registry.out'
    $regErr = Join-Path $root 'registry.err'
    Set-Content -LiteralPath $serverJs -Encoding ASCII -Value @'
const http = require('http');
const fs = require('fs');
const path = require('path');
const tgz = process.argv[2];
const name = process.argv[3];
const version = process.argv[4];
const integrity = process.argv[5];
const portFile = process.argv[6];
const tarballName = path.basename(tgz);
let port = 0;
const server = http.createServer((req, res) => {
  const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
  if (urlPath === '/' + name || urlPath === '/' + name + '/') {
    const body = JSON.stringify({
      name,
      'dist-tags': { latest: version },
      versions: {
        [version]: {
          name,
          version,
          dist: (integrity === 'NONE'
            ? { tarball: 'http://127.0.0.1:' + port + '/' + name + '/-/' + tarballName }
            : { tarball: 'http://127.0.0.1:' + port + '/' + name + '/-/' + tarballName, integrity })
        }
      }
    });
    res.writeHead(200, { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) });
    res.end(body);
    return;
  }
  if (urlPath === '/' + name + '/-/' + tarballName) {
    const buf = fs.readFileSync(tgz);
    res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': buf.length });
    res.end(buf);
    return;
  }
  res.writeHead(404, { 'Content-Type': 'text/plain' });
  res.end('not found');
});
server.listen(0, '127.0.0.1', () => {
  port = server.address().port;
  fs.writeFileSync(portFile, String(port));
});
'@
    $regProc = Start-NodeHidden @($serverJs, $tgz.FullName, $pkgName, $pkgVersion, $integrity, $portFile) $regOut $regErr
    $deadline = (Get-Date).AddSeconds(15)
    while (-not (Test-Path -LiteralPath $portFile)) {
        Start-Sleep -Milliseconds 50
        if ($regProc.HasExited) {
            $errText = ''
            if (Test-Path -LiteralPath $regErr) { $errText = Get-Content -Raw -LiteralPath $regErr }
            throw "local npm registry exited $($regProc.ExitCode): $errText"
        }
        if ((Get-Date) -gt $deadline) { throw 'local npm registry did not start' }
    }
    $regPort = (Get-Content -Raw -LiteralPath $portFile).Trim()
    $registry = "http://127.0.0.1:$regPort/"

    $prefix = Join-Path $root 'home'
    $dshHome = Join-Path $root 'dsh'
    $profileJson = Join-Path $dshHome 'profiles/web/package.json'
    $launcherName = if ($onWindows) { 'bin/bead-atlas.cmd' } else { 'bin/bead-atlas' }

    $env:PATH = $mockBin + [System.IO.Path]::PathSeparator + $env:PATH
    $env:BEAD_ATLAS_HOME = $prefix
    $env:DSH_HOME = $dshHome
    $env:BEAD_ATLAS_REGISTRY = $registry
    $env:BEAD_ATLAS_VERSION = $pkgVersion
    $env:BEAD_ATLAS_TEST_INTEGRITY = $integrity
    Remove-Item Env:BEAD_ATLAS_SHA512 -ErrorAction SilentlyContinue

    Write-Output '--- 1. install via irm | iex form (local registry, mock dsh)'
    Get-Content -Raw -LiteralPath $Installer | Invoke-Expression
    if (-not (Test-Path -LiteralPath (Join-Path $prefix $launcherName))) { throw 'launcher missing' }
    $pj = Get-Content -Raw -LiteralPath $profileJson
    if ($pj -notmatch [regex]::Escape($pkgName)) { throw 'plugin not in profile' }

    Write-Output '--- 2. checks'
    $lock = Get-Content -Raw -LiteralPath (Join-Path $dshHome 'profiles/web/pnpm-lock.yaml')
    if ($lock -notlike "*$integrity*") { throw 'profile lockfile does not record the verified SHA-512' }

    Write-Output '--- 3. pinned wrong checksum must refuse'
    $env:BEAD_ATLAS_SHA512 = 'sha512-WRONG'
    $failed = $false
    # Do not redirect the installer to $null: that can deadlock npm (npm pack / npm view)
    # the same way piping npm to Out-Null can hang Windows PowerShell 5.1.
    try { & $Installer } catch { $failed = $true; Write-Output "refused: $($_.Exception.Message)" }
    Remove-Item Env:BEAD_ATLAS_SHA512
    if (-not $failed) { throw 'accepted a wrong pin' }

    Write-Output '--- 4. packument with no sha512 integrity must refuse'
    # A lying sha512 in the packument would hang inside npm pack itself (npm retries the
    # download until timeout). Missing integrity is refused by the installer before pack.
    $badPortFile = Join-Path $root 'port-bad'
    $badOut = Join-Path $root 'registry-bad.out'
    $badErr = Join-Path $root 'registry-bad.err'
    $badProc = Start-NodeHidden @($serverJs, $tgz.FullName, $pkgName, $pkgVersion, 'NONE', $badPortFile) $badOut $badErr
    try {
        $badDeadline = (Get-Date).AddSeconds(15)
        while (-not (Test-Path -LiteralPath $badPortFile)) {
            Start-Sleep -Milliseconds 50
            if ($badProc.HasExited) { throw "no-integrity registry exited $($badProc.ExitCode)" }
            if ((Get-Date) -gt $badDeadline) { throw 'no-integrity registry did not start' }
        }
        $badPort = (Get-Content -Raw -LiteralPath $badPortFile).Trim()
        $env:BEAD_ATLAS_REGISTRY = "http://127.0.0.1:$badPort/"
        $missing = $false
        try { & $Installer } catch { $missing = $true; Write-Output "refused (no integrity): $($_.Exception.Message)" }
        if (-not $missing) { throw 'accepted a packument with no sha512 integrity' }
    } finally {
        if ($badProc -and -not $badProc.HasExited) { Stop-Process -Id $badProc.Id -Force -ErrorAction SilentlyContinue }
        $env:BEAD_ATLAS_REGISTRY = $registry
    }

    Write-Output '--- 5. uninstall via scriptblock form'
    & ([scriptblock]::Create((Get-Content -Raw -LiteralPath $Installer))) -Uninstall
    if (Test-Path -LiteralPath $prefix) { throw 'prefix still exists' }
    $pj = Get-Content -Raw -LiteralPath $profileJson
    if ($pj -match [regex]::Escape($pkgName)) { throw 'plugin still in profile' }
    Write-Output 'ALL INSTALL.PS1 CHECKS PASSED'
} finally {
    if ($regProc -and -not $regProc.HasExited) { Stop-Process -Id $regProc.Id -Force -ErrorAction SilentlyContinue }
    $env:PATH = $savedPath
    if ($null -eq $savedHome) { Remove-Item Env:BEAD_ATLAS_HOME -ErrorAction SilentlyContinue } else { $env:BEAD_ATLAS_HOME = $savedHome }
    if ($null -eq $savedDsh) { Remove-Item Env:DSH_HOME -ErrorAction SilentlyContinue } else { $env:DSH_HOME = $savedDsh }
    if ($null -eq $savedReg) { Remove-Item Env:BEAD_ATLAS_REGISTRY -ErrorAction SilentlyContinue } else { $env:BEAD_ATLAS_REGISTRY = $savedReg }
    if ($null -eq $savedVer) { Remove-Item Env:BEAD_ATLAS_VERSION -ErrorAction SilentlyContinue } else { $env:BEAD_ATLAS_VERSION = $savedVer }
    if ($null -eq $savedPin) { Remove-Item Env:BEAD_ATLAS_SHA512 -ErrorAction SilentlyContinue } else { $env:BEAD_ATLAS_SHA512 = $savedPin }
    if ($null -eq $savedIntegrity) { Remove-Item Env:BEAD_ATLAS_TEST_INTEGRITY -ErrorAction SilentlyContinue } else { $env:BEAD_ATLAS_TEST_INTEGRITY = $savedIntegrity }
    Remove-Item -LiteralPath $root -Recurse -Force -ErrorAction SilentlyContinue
}
