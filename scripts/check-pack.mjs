#!/usr/bin/env node
/**
 * npm 套件體檢：用 `npm pack --dry-run --json` 看真正會被發佈的內容。
 * - 只能有白名單內的路徑（不會夾帶 apps/、packages/、tests/、node_modules、.github、金鑰）
 * - 必須有 package.json、README、LICENSE、NOTICE、插件 lib、Python 引擎
 * - 大小預算：壓縮後 ≤ 160 KB、解壓後 ≤ 600 KB、檔案 ≤ 45 個（0.1.1 實測 96 KB／324 KB／31 個）
 * 先 `pnpm run build` 再執行。
 */
import { execFileSync } from 'node:child_process'

const BUDGET = { packed: 160 * 1024, unpacked: 600 * 1024, files: 45 }
const ALLOW = [
  /^package\.json$/, /^README\.md$/, /^LICENSE$/, /^NOTICE\.md$/, /^COMMERCIAL-LICENSE\.md$/, /^LICENSES\/MIT\.txt$/, /^requirements\.txt$/,
  /^docs\/DSH-PLUGIN\.md$/, /^dsh-plugin\/(icon\.svg|cordis\.patch\.yml)$/, /^dsh-plugin\/lib\/(index|client)\.js$/,
  /^locale\/[a-z-]+\.json$/, /^scripts\/(convert\.py|brands\.json)$/, /^scripts\/data\/[A-Za-z_]+\.csv$/, /^scripts\/presets\/[a-z0-9-]+\.json$/,
]
const REQUIRED = ['package.json', 'README.md', 'LICENSE', 'NOTICE.md', 'COMMERCIAL-LICENSE.md', 'dsh-plugin/lib/index.js', 'dsh-plugin/lib/client.js', 'scripts/convert.py', 'scripts/brands.json']
const SECRET = /(^|\/)(\.env|.*\.pem|.*\.key|id_rsa|\.npmrc)$/i

// Windows: npm is npm.cmd, which Node 24 refuses to spawn without a shell (EINVAL; ENOENT for plain 'npm').
// The arguments are fixed literals, so shell: true is safe here.
const win = process.platform === 'win32'
const out = execFileSync(win ? 'npm.cmd' : 'npm', ['pack', '--dry-run', '--json', '--ignore-scripts'], { encoding: 'utf8', shell: win })
// npm ≤11 prints an array of packages; npm 12 prints an object keyed by package name.
const parsed = JSON.parse(out)
const info = Array.isArray(parsed) ? parsed[0] : (parsed.files ? parsed : Object.values(parsed)[0])
if (!info || !Array.isArray(info.files)) throw new Error('unexpected `npm pack --json` output shape')
const paths = info.files.map((f) => f.path)
const problems = []
for (const p of paths) {
  if (SECRET.test(p)) problems.push(`secret-looking file: ${p}`)
  if (!ALLOW.some((re) => re.test(p))) problems.push(`not on the allow-list: ${p}`)
}
for (const r of REQUIRED) if (!paths.includes(r)) problems.push(`missing: ${r}`)
if (info.size > BUDGET.packed) problems.push(`packed ${info.size} B > ${BUDGET.packed} B`)
if (info.unpackedSize > BUDGET.unpacked) problems.push(`unpacked ${info.unpackedSize} B > ${BUDGET.unpacked} B`)
if (paths.length > BUDGET.files) problems.push(`${paths.length} files > ${BUDGET.files}`)

console.log(`${info.name}@${info.version}: ${paths.length} files, packed ${info.size} B, unpacked ${info.unpackedSize} B`)
if (problems.length) {
  console.error('PACK CHECK FAILED\n - ' + problems.join('\n - '))
  process.exit(1)
}
console.log('pack check ok')
