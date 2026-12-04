/** Starts this Worker in the real Workers runtime (workerd via `wrangler dev --local`) with local D1/KV state. */
import { spawn, spawnSync, type ChildProcess } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const root = resolve(import.meta.dirname, '../..')
const wrangler = join(root, 'node_modules/.bin/wrangler')

async function freePort(): Promise<number> {
  return new Promise((ok, bad) => {
    const s = createServer()
    s.once('error', bad)
    s.listen(0, '127.0.0.1', () => {
      const a = s.address()
      s.close(() => ok(typeof a === 'object' && a ? a.port : 0))
    })
  })
}

export interface Running {
  base: string
  logs: () => string
  stop: () => Promise<void>
}

/** vars are written to a private temp env file (0600) outside the repo and deleted on stop. */
export async function startWorker(vars: Record<string, string>): Promise<Running> {
  const dir = mkdtempSync(join(tmpdir(), 'bead-pay-'))
  const envFile = join(dir, 'vars.env')
  // dotenv rules: single quotes are literal (JSON is fine); multi-line values (PEM) go in double quotes with \n.
  const q = (v: string) => {
    if (v.includes('\n')) {
      if (v.includes('"')) throw new Error('multi-line value with a double quote is not supported')
      return `"${v.replace(/\n/g, '\\n')}"`
    }
    if (v.includes("'")) throw new Error('single-line value with a single quote is not supported')
    return `'${v}'`
  }
  writeFileSync(envFile, Object.entries(vars).map(([k, v]) => `${k}=${q(v)}`).join('\n') + '\n', { mode: 0o600 })
  const state = join(dir, 'state')
  const mig = spawnSync(wrangler, ['d1', 'migrations', 'apply', 'DB', '--local', '--persist-to', state], {
    cwd: root,
    encoding: 'utf8',
    env: { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false' },
  })
  if (mig.status !== 0) throw new Error(`migrations failed: ${mig.stdout}\n${mig.stderr}`)
  const port = await freePort()
  const inspector = await freePort()
  let out = ''
  const child: ChildProcess = spawn(
    wrangler,
    ['dev', '--local', '--ip', '127.0.0.1', '--port', String(port), '--inspector-port', String(inspector), '--persist-to', state, '--env-file', envFile, '--show-interactive-dev-session=false'],
    { cwd: root, env: { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false' }, stdio: ['ignore', 'pipe', 'pipe'] },
  )
  child.stdout!.on('data', (d) => (out += d))
  child.stderr!.on('data', (d) => (out += d))
  const base = `http://127.0.0.1:${port}`
  const deadline = Date.now() + 60_000
  for (;;) {
    try {
      const r = await fetch(`${base}/healthz`)
      if (r.ok) break
    } catch {
      // not up yet
    }
    if (child.exitCode !== null || Date.now() > deadline) {
      rmSync(dir, { recursive: true, force: true })
      throw new Error(`wrangler dev did not start:\n${out}`)
    }
    await new Promise((s) => setTimeout(s, 300))
  }
  return {
    base,
    logs: () => out,
    stop: async () => {
      child.kill('SIGTERM')
      await new Promise((s) => setTimeout(s, 300))
      rmSync(dir, { recursive: true, force: true })
    },
  }
}
