import { useRef, useState } from 'react'
import { addImportedProject, importByproj } from '@ymzz/bead-local-vault'
import { getVault } from './vaultClient.ts'

export function ImportButton({ onImported }: { onImported: (id: string) => void }) {
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)

  const onFile = async (file: File | undefined) => {
    if (!file) return
    setBusy(true)
    setMsg(null)
    try {
      const imported = await importByproj(new Uint8Array(await file.arrayBuffer()))
      const saved = await addImportedProject(await getVault(), imported)
      setMsg({ ok: true, text: `已导入「${saved.title}」` })
      onImported(saved.id)
    } catch (e) {
      setMsg({ ok: false, text: `没有导入：${e instanceof Error ? e.message : String(e)}` })
    } finally {
      setBusy(false)
      if (input.current) input.current.value = ''
    }
  }

  return (
    <div className="actions">
      <label className="btn">
        {busy ? '正在导入…' : '导入 .byproj'}
        <input ref={input} type="file" accept=".byproj,application/zip" className="visually-hidden" disabled={busy} onChange={(e) => void onFile(e.target.files?.[0])} data-testid="import-input" />
      </label>
      {msg ? (
        <span className={msg.ok ? 'caption' : 'state state-error'} role={msg.ok ? 'status' : 'alert'}>
          {msg.text}
        </span>
      ) : null}
    </div>
  )
}
