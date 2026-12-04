import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  b64url,
  BEAD_KEYRING_SCHEMA,
  BEAD_PREFIX,
  BEAD_PRODUCT,
  importSigningKey,
  parseKeyring,
  publicKeyOf,
  signLicense,
  verifyLicense,
  type Claims,
  type Keyring,
} from '../../src/license.ts'
import { ed25519Pem } from '../helpers.ts'

const ring = (entries: Array<{ kid: string; x: string; status?: 'active' | 'retired' | 'revoked' }>): Keyring => ({
  schema: BEAD_KEYRING_SCHEMA,
  product: BEAD_PRODUCT,
  keys: entries.map((e) => ({ kid: e.kid, alg: 'Ed25519', publicKey: e.x, status: e.status ?? 'active' })),
  revokedKids: [],
  revokedLicenseIds: [],
})
const claims = (kid: string, extra: Partial<Claims> = {}): Claims => ({ v: 1, kid, prod: BEAD_PRODUCT, lid: 'Ltest1', ord: 'BA20261204ABCDEF', iat: 1764800000, ...extra })

test('sign and verify (production kid)', async () => {
  const k = ed25519Pem()
  const tok = await signLicense(await importSigningKey(k.pem), claims('bead-2026-12-a'))
  assert.ok(tok.startsWith(BEAD_PREFIX))
  const c = await verifyLicense(ring([{ kid: 'bead-2026-12-a', x: k.x }]), tok)
  assert.equal(c.ord, 'BA20261204ABCDEF')
  assert.equal(await publicKeyOf(k.pem), k.x)
})

test('envelope is byte-compatible with ymz-atlas PR-A (ATLAS2. prefix, same claims, same signed bytes)', async () => {
  const k = ed25519Pem()
  const c = { v: 1 as const, kid: 'k1', prod: 'ymz-atlas', lid: 'L1', ord: 'TESTORDER123456', iat: 1764800000 }
  const tok = await signLicense(await importSigningKey(k.pem), c, 'ATLAS2.')
  const kr = { ...ring([{ kid: 'k1', x: k.x }]), schema: 'ymz.atlas.license-keyring/1', product: 'ymz-atlas' }
  assert.deepEqual(await verifyLicense(kr, tok, { prefix: 'ATLAS2.', product: 'ymz-atlas' }), c)
  const [p] = tok.slice('ATLAS2.'.length).split('.')
  assert.equal(p, b64url(new TextEncoder().encode(JSON.stringify(c))))
  // a Bead token is never accepted as an Atlas token and vice versa
  await assert.rejects(verifyLicense(kr, tok.replace('ATLAS2.', BEAD_PREFIX), { prefix: 'ATLAS2.', product: 'ymz-atlas' }), /malformed/)
})

test('rejects tampered payload, wrong key, unknown kid, revoked kid / license, wrong product, legacy codes', async () => {
  const k = ed25519Pem()
  const other = ed25519Pem()
  const key = await importSigningKey(k.pem)
  const tok = await signLicense(key, claims('kid-a'))
  const [p, s] = tok.slice(BEAD_PREFIX.length).split('.') as [string, string]
  const forged = b64url(new TextEncoder().encode(JSON.stringify(claims('kid-a', { ord: 'BA-FREE' }))))
  await assert.rejects(verifyLicense(ring([{ kid: 'kid-a', x: k.x }]), `${BEAD_PREFIX}${forged}.${s}`), /bad-signature/)
  await assert.rejects(verifyLicense(ring([{ kid: 'kid-a', x: other.x }]), tok), /bad-signature/)
  await assert.rejects(verifyLicense(ring([{ kid: 'kid-b', x: k.x }]), tok), /unknown-kid/)
  await assert.rejects(verifyLicense(ring([{ kid: 'kid-a', x: k.x, status: 'revoked' }]), tok), /revoked-kid/)
  await assert.rejects(verifyLicense({ ...ring([{ kid: 'kid-a', x: k.x }]), revokedKids: ['kid-a'] }, tok), /revoked-kid/)
  await assert.rejects(verifyLicense({ ...ring([{ kid: 'kid-a', x: k.x }]), revokedLicenseIds: ['Ltest1'] }, tok), /revoked-license/)
  await assert.rejects(verifyLicense(ring([]), tok), /no-keys/)
  const wrongProd = await signLicense(key, claims('kid-a', { prod: 'ymz-atlas' }))
  await assert.rejects(verifyLicense(ring([{ kid: 'kid-a', x: k.x }]), wrongProd), /wrong-product/)
  await assert.rejects(verifyLicense(ring([{ kid: 'kid-a', x: k.x }]), 'ATLAS-1234-5678-9ABC-DEF0-1234'), /malformed/)
  await assert.rejects(verifyLicense(ring([{ kid: 'kid-a', x: k.x }]), `${BEAD_PREFIX}${p}`), /malformed/)
})

test('sandbox licenses are refused unless allowSandbox (production app never accepts them)', async () => {
  const k = ed25519Pem()
  const tok = await signLicense(await importSigningKey(k.pem), claims('sandbox-2026-12-a', { env: 'sandbox' }))
  const kr = ring([{ kid: 'sandbox-2026-12-a', x: k.x }])
  await assert.rejects(verifyLicense(kr, tok), /sandbox-license/)
  assert.equal((await verifyLicense(kr, tok, { allowSandbox: true })).env, 'sandbox')
})

test('keyring parsing: public keys only, schema/product checked', () => {
  const k = ed25519Pem()
  const kr = parseKeyring(JSON.stringify(ring([{ kid: 'a', x: k.x }])))
  assert.equal(kr.keys.length, 1)
  assert.throws(() => parseKeyring(JSON.stringify({ ...ring([]), product: 'ymz-atlas' })), /bad-keyring/)
  assert.throws(() => parseKeyring(JSON.stringify(ring([{ kid: 'a', x: 'AAAA' }]))), /bad-keyring/)
  assert.equal(parseKeyring(undefined).keys.length, 0)
})

test('signing key must be Ed25519 PKCS#8 PEM', async () => {
  await assert.rejects(importSigningKey('not a key'), /PKCS#8/)
  await assert.rejects(importSigningKey('-----BEGIN PRIVATE KEY-----\nAAAA\n-----END PRIVATE KEY-----'), /not a valid/)
  // one-line secret with literal \n (how .dev.vars / wrangler secret often hold it)
  const k = ed25519Pem()
  await importSigningKey(k.pem.replace(/\n/g, '\\n'))
})
