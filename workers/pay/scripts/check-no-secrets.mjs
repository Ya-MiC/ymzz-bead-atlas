#!/usr/bin/env node
// Fails if any tracked file under workers/pay (or the given paths) contains what looks like real key material:
// a PEM block with a base64 body, or a long base64 run typical of RSA keys. Placeholders like "<base64>" pass.
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

const roots = process.argv.slice(2).length ? process.argv.slice(2) : ['workers/pay', 'docs']
const files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '--', ...roots], { encoding: 'utf8' })
  .split('\n')
  .filter((f) => f && !f.includes('node_modules/') && !f.endsWith('package-lock.json'))
const pem = /-----BEGIN [A-Z ]*PRIVATE KEY-----\s*(?:\\n)?\s*[A-Za-z0-9+/]{40,}/
const longB64 = /[A-Za-z0-9+/]{300,}={0,2}/
const bad = []
for (const f of files) {
  let t
  try {
    t = readFileSync(f, 'utf8')
  } catch {
    continue
  }
  if (pem.test(t)) bad.push(`${f}: PEM private key body`)
  else if (longB64.test(t)) bad.push(`${f}: long base64 run (key material?)`)
}
if (bad.length) {
  console.error('possible secrets found:\n' + bad.join('\n'))
  process.exit(1)
}
console.log(`no key material in ${files.length} files`)
