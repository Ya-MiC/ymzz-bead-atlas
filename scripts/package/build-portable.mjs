#!/usr/bin/env node
/**
 * Builds the packaged "Beads, Yours for DeepSeek Harness" app folder:
 *   <out>/node/                  official Node.js runtime (sha256-pinned, re-checked against nodejs.org SHASUMS256.txt)
 *   <out>/python/                Windows only: official embeddable Python + Pillow wheel (hash-pinned)
 *   <out>/app/dsh-runtime/       @deepseek-ai/dsh (MIT) installed with the bundled npm
 *   <out>/app/plugin/*.tgz       this repository's npm package (the DSH plugin), sha256 in MANIFEST.json
 *   <out>/Bead Atlas.cmd | bead-atlas   launcher: first run adds the plugin to a private DSH profile, then `dsh web`
 *   <out>/LICENSE, NOTICE.md, THIRD-PARTY-RUNTIMES.md, MANIFEST.json, README.txt
 *
 * Usage: node scripts/package/build-portable.mjs --target win-x64|linux-x64 --plugin <tgz> --out <dir>
 * Must run on the same OS as the target (CI builds win-x64 on windows-latest). No network access other
 * than nodejs.org, python.org, pypi.org and the npm registry. Never signs or uploads anything.
 */
import { createHash } from 'node:crypto'
import { copyFileSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync, chmodSync, renameSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'

const here = dirname(fileURLToPath(import.meta.url))
const repo = resolve(here, '../..')
const pins = JSON.parse(readFileSync(join(here, 'pins.json'), 'utf8'))
const { values } = parseArgs({ options: { target: { type: 'string' }, plugin: { type: 'string' }, out: { type: 'string' }, cache: { type: 'string' } } })
const target = values.target
if (target !== 'win-x64' && target !== 'linux-x64') fail('--target must be win-x64 or linux-x64')
const hostTarget = `${process.platform === 'win32' ? 'win' : process.platform}-${process.arch}`
if (hostTarget !== target) fail(`build ${target} on a ${target} machine (this is ${hostTarget}); CI uses windows-latest for win-x64`)
if (!values.plugin || !existsSync(values.plugin)) fail('--plugin <path to the npm pack tarball> is required')
if (!values.out) fail('--out <dir> is required')
const out = resolve(values.out)
const cache = resolve(values.cache ?? join(repo, '.cache', 'package'))
const isWin = target === 'win-x64'
const pluginPkg = JSON.parse(readFileSync(join(repo, 'package.json'), 'utf8'))

function fail(msg) { console.error(`build-portable: ${msg}`); process.exit(1) }
function log(msg) { console.log(`==> ${msg}`) }
function sha256(file) { return createHash('sha256').update(readFileSync(file)).digest('hex') }
function run(cmd, args, opts = {}) { execFileSync(cmd, args, { stdio: 'inherit', shell: false, ...opts }) }

async function download(url, dest, expected) {
  mkdirSync(dirname(dest), { recursive: true })
  if (!existsSync(dest)) {
    log(`download ${url}`)
    const res = await fetch(url)
    if (!res.ok) fail(`HTTP ${res.status} for ${url}`)
    writeFileSync(dest + '.part', Buffer.from(await res.arrayBuffer()))
    renameSync(dest + '.part', dest)
  }
  const got = sha256(dest)
  if (got !== expected) { rmSync(dest, { force: true }); fail(`sha256 mismatch for ${basename(dest)}: got ${got}, pinned ${expected}`) }
  log(`sha256 OK ${basename(dest)}`)
  return dest
}

function extract(archive, into) {
  mkdirSync(into, { recursive: true })
  // Windows 10+ ships bsdtar as tar.exe, which reads .zip; Linux tar reads .tar.xz.
  run('tar', ['-xf', archive, '-C', into])
}

function onlyChild(dir) {
  const entries = readdirSync(dir)
  if (entries.length !== 1) fail(`expected one folder in ${dir}, found ${entries.length}`)
  return join(dir, entries[0])
}

rmSync(out, { recursive: true, force: true })
mkdirSync(out, { recursive: true })
const manifest = { product: 'Beads, Yours for DeepSeek Harness', target, plugin: { name: pluginPkg.name, version: pluginPkg.version }, components: {} }

// 1. Node.js
const nodePin = pins.node[target]
const nodeBase = `https://nodejs.org/dist/v${pins.node.version}/`
const sums = await (await fetch(nodeBase + 'SHASUMS256.txt')).text()
const listed = sums.split('\n').find((l) => l.trim().endsWith('  ' + nodePin.file))?.split(/\s+/)[0]
if (listed !== nodePin.sha256) fail(`nodejs.org SHASUMS256.txt lists ${listed} for ${nodePin.file}, pinned ${nodePin.sha256}`)
const nodeArchive = await download(nodeBase + nodePin.file, join(cache, nodePin.file), nodePin.sha256)
const tmpNode = join(out, '.node-extract')
extract(nodeArchive, tmpNode)
renameSync(onlyChild(tmpNode), join(out, 'node'))
rmSync(tmpNode, { recursive: true, force: true })
manifest.components.node = { version: pins.node.version, file: nodePin.file, sha256: nodePin.sha256, license: 'MIT and others (node/LICENSE)' }
const nodeBin = isWin ? join(out, 'node') : join(out, 'node', 'bin')
const npmCli = isWin ? join(out, 'node', 'node_modules', 'npm', 'bin', 'npm-cli.js') : join(out, 'node', 'lib', 'node_modules', 'npm', 'bin', 'npm-cli.js')
const nodeExe = isWin ? join(nodeBin, 'node.exe') : join(nodeBin, 'node')
const env = { ...process.env, PATH: nodeBin + (isWin ? ';' : ':') + process.env.PATH, npm_config_update_notifier: 'false', npm_config_fund: 'false', npm_config_audit: 'false' }

// 2. Python (Windows only: embeddable Python + hash-pinned Pillow wheel)
if (isWin) {
  const py = pins.python[target]
  const pyZip = await download(py.url, join(cache, basename(py.url)), py.sha256)
  const pyDir = join(out, 'python')
  extract(pyZip, pyDir)
  const pth = join(pyDir, py.pth)
  if (!existsSync(pth)) fail(`${py.pth} not found in the embeddable zip`)
  // Enable site-packages for the bundled Pillow (the embeddable distribution ships with `import site` commented out).
  const lines = readFileSync(pth, 'utf8').split(/\r?\n/).filter((l) => l.trim() !== '' && l.trim() !== '#import site')
  writeFileSync(pth, [...lines, 'Lib\\site-packages', 'import site', ''].join('\r\n'))
  log('install Pillow into the bundled Python (hash-checked wheel)')
  run(process.env.PYTHON ?? 'python', ['-m', 'pip', 'install', '--disable-pip-version-check', '--no-compile', '--target', join(pyDir, 'Lib', 'site-packages'),
    '--platform', 'win_amd64', '--python-version', '3.14', '--implementation', 'cp', '--only-binary=:all:', '--require-hashes', '-r', join(here, 'requirements-win-x64.txt')])
  manifest.components.python = { version: pins.python.version, url: py.url, sha256: py.sha256, license: 'PSF-2.0 (python/LICENSE.txt)', pillow: '13.0.0 (MIT-CMU)' }
}

// 3. DeepSeek Harness runtime
const runtime = join(out, 'app', 'dsh-runtime')
mkdirSync(runtime, { recursive: true })
writeFileSync(join(runtime, 'package.json'), JSON.stringify({ name: 'bead-atlas-dsh-runtime', private: true }, null, 2) + '\n')
log(`npm install @deepseek-ai/dsh@${pins.dsh} pnpm@${pins.pnpm}`)
run(nodeExe, [npmCli, 'install', '--prefix', runtime, `@deepseek-ai/dsh@${pins.dsh}`, `pnpm@${pins.pnpm}`, '--omit=dev', '--no-audit', '--no-fund', '--loglevel=error'], { env })
const dshBin = join(runtime, 'node_modules', '@deepseek-ai', 'dsh', 'lib', 'bin.js')
if (!existsSync(dshBin)) fail('dsh did not install (lib/bin.js missing)')
// DSH shells out to `pnpm` from PATH to add plugins, so the app carries its own (launchers put it on PATH).
if (!existsSync(join(runtime, 'node_modules', '.bin', isWin ? 'pnpm.cmd' : 'pnpm'))) fail('pnpm did not install (node_modules/.bin/pnpm missing)')
manifest.components.pnpm = { version: pins.pnpm, license: 'MIT (app/dsh-runtime/node_modules/pnpm)' }
manifest.components.dsh = { version: pins.dsh, license: 'MIT (app/dsh-runtime/node_modules/@deepseek-ai/dsh)' }

// 4. Plugin tarball
const pluginDir = join(out, 'app', 'plugin')
mkdirSync(pluginDir, { recursive: true })
const pluginFile = `ymzz-bead-atlas-${pluginPkg.version}.tgz`
copyFileSync(values.plugin, join(pluginDir, pluginFile))
manifest.plugin.file = `app/plugin/${pluginFile}`
manifest.plugin.sha256 = sha256(join(pluginDir, pluginFile))

// 5. Launchers. DSH_HOME is private to this app, so an existing ~/.dsh is never touched.
if (isWin) {
  writeFileSync(join(out, 'Bead Atlas.cmd'), [
    '@echo off',
    'setlocal',
    'rem Beads, Yours for DeepSeek Harness - launcher. Data lives in %LOCALAPPDATA%\\BeadAtlas (not in this folder).',
    'set "APPDIR=%~dp0"',
    'set "PATH=%APPDIR%node;%APPDIR%python;%APPDIR%app\\dsh-runtime\\node_modules\\.bin;%PATH%"',
    'if not defined BEAD_ATLAS_DSH_HOME set "BEAD_ATLAS_DSH_HOME=%LOCALAPPDATA%\\BeadAtlas\\dsh-home"',
    'set "DSH_HOME=%BEAD_ATLAS_DSH_HOME%"',
    `set "MARKER=%DSH_HOME%\\bead-atlas-${pluginPkg.version}.installed"`,
    'if not exist "%MARKER%" (',
    '  echo First start: adding the Beads, Yours plugin to DeepSeek Harness ^(needs internet once^)...',
    `  "%APPDIR%node\\node.exe" "%APPDIR%app\\dsh-runtime\\node_modules\\@deepseek-ai\\dsh\\lib\\bin.js" plugin --profile web add "%APPDIR%app\\plugin\\${pluginFile}"`,
    '  if errorlevel 1 ( echo Could not add the plugin. Check your internet connection and start again. & pause & exit /b 1 )',
    '  type nul > "%MARKER%"',
    ')',
    'echo Starting DeepSeek Harness. Your browser opens; "Bead Atlas" is in the left sidebar. Close this window to quit.',
    '"%APPDIR%node\\node.exe" "%APPDIR%app\\dsh-runtime\\node_modules\\@deepseek-ai\\dsh\\lib\\bin.js" web %*',
    '',
  ].join('\r\n'))
} else {
  const launcher = join(out, 'bead-atlas')
  writeFileSync(launcher, [
    '#!/bin/sh',
    '# Beads, Yours for DeepSeek Harness - launcher. Data lives in ${XDG_DATA_HOME:-~/.local/share}/BeadAtlas.',
    'set -eu',
    'APPDIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)',
    'PATH="$APPDIR/node/bin:$APPDIR/app/dsh-runtime/node_modules/.bin:$PATH"; export PATH',
    'DSH_HOME=${BEAD_ATLAS_DSH_HOME:-${XDG_DATA_HOME:-$HOME/.local/share}/BeadAtlas/dsh-home}; export DSH_HOME',
    `MARKER="$DSH_HOME/bead-atlas-${pluginPkg.version}.installed"`,
    'if [ ! -f "$MARKER" ]; then',
    '  echo "First start: adding the Beads, Yours plugin to DeepSeek Harness (needs internet once)..."',
    `  "$APPDIR/node/bin/node" "$APPDIR/app/dsh-runtime/node_modules/@deepseek-ai/dsh/lib/bin.js" plugin --profile web add "$APPDIR/app/plugin/${pluginFile}" </dev/null`,
    '  mkdir -p "$DSH_HOME" && : > "$MARKER"',
    'fi',
    'exec "$APPDIR/node/bin/node" "$APPDIR/app/dsh-runtime/node_modules/@deepseek-ai/dsh/lib/bin.js" web "$@"',
    '',
  ].join('\n'))
  chmodSync(launcher, 0o755)
}

// 6. Legal files and readme
for (const f of ['LICENSE', 'NOTICE.md']) copyFileSync(join(repo, f), join(out, f))
if (existsSync(join(repo, 'COMMERCIAL-LICENSE.md'))) copyFileSync(join(repo, 'COMMERCIAL-LICENSE.md'), join(out, 'COMMERCIAL-LICENSE.md'))
cpSync(join(here, 'THIRD-PARTY-RUNTIMES.md'), join(out, 'THIRD-PARTY-RUNTIMES.md'))
writeFileSync(join(out, 'README.txt'), [
  `Beads, Yours for DeepSeek Harness ${pluginPkg.version} (${target})`,
  '',
  isWin ? 'Start: double-click "Bead Atlas.cmd" (or the Start menu shortcut).' : 'Start: ./bead-atlas',
  'The first start adds the plugin to a private DeepSeek Harness profile (internet needed once).',
  'Your browser then opens DeepSeek Harness; "Bead Atlas" is in the left sidebar.',
  isWin ? 'Python and Pillow are bundled in python\\.' : 'Needs Python 3.10+ with Pillow >= 12.1 on PATH (python3 -m pip install --user "Pillow>=12.1").',
  '',
  'Data: ' + (isWin ? '%LOCALAPPDATA%\\BeadAtlas' : '~/.local/share/BeadAtlas') + ' (delete it to reset).',
  'Licenses: LICENSE, NOTICE.md, THIRD-PARTY-RUNTIMES.md. Checksums: MANIFEST.json.',
  'Source: https://github.com/Ya-MiC/ymzz-bead-atlas',
  '',
].join(isWin ? '\r\n' : '\n'))
writeFileSync(join(out, 'MANIFEST.json'), JSON.stringify(manifest, null, 2) + '\n')
log(`done: ${out}`)
