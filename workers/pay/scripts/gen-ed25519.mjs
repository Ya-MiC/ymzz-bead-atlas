#!/usr/bin/env node
/**
 * Generates an Ed25519 license signing key pair ON THE OWNER'S MACHINE.
 *   node scripts/gen-ed25519.mjs <kid> [out-dir]
 * Writes <out-dir>/<kid>.private.pem (mode 0600, gitignored) and prints ONLY the public keyring entry.
 * Then:  npx wrangler secret put LICENSE_ED25519_PRIVATE_KEY < <out-dir>/<kid>.private.pem
 * Keep the .pem offline (password manager / USB). Never paste it into chat, Git, issues or logs.
 * Sandbox keys: kid must start with "sandbox-"; never put a sandbox key into the app's keyring.
 */
import { generateKeyPairSync } from 'node:crypto'
import { existsSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const kid = process.argv[2]
if (!kid || !/^[a-z0-9][a-z0-9._-]{2,63}$/.test(kid)) {
  console.error('usage: node scripts/gen-ed25519.mjs <kid> [out-dir]   (kid: lowercase, e.g. bead-2026-12-a or sandbox-2026-12-a)')
  process.exit(1)
}
const outDir = resolve(process.argv[3] ?? '.')
const file = join(outDir, `${kid}.private.pem`)
if (existsSync(file)) {
  console.error(`refusing to overwrite ${file}`)
  process.exit(1)
}
const { publicKey, privateKey } = generateKeyPairSync('ed25519')
writeFileSync(file, privateKey.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600, flag: 'wx' })
const x = publicKey.export({ format: 'jwk' }).x
console.log(`private key written to ${file} (keep it offline; do not commit)`)
console.log('keyring entry (public, safe to commit):')
console.log(JSON.stringify({ kid, alg: 'Ed25519', publicKey: x, status: 'active', addedAt: new Date().toISOString().slice(0, 10) }))
