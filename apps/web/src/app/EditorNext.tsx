import { useState } from 'react'
import { makeT, useLocale } from '../i18n/index.ts'
import { Stepper } from '../features/create/Stepper.tsx'

interface Props {
  onPrint: () => void
  /** 目前作品的購物清單文字 */
  getList: () => string
}

/** 生成後的下一步：列印圖紙、複製購物清單、找作者精修。 */
export function EditorNext({ onPrint, getList }: Props) {
  const t = makeT(useLocale())
  const [note, setNote] = useState('')
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(getList())
      setNote(t('editor.next.copied'))
    } catch {
      setNote(t('editor.next.copyFail'))
    }
  }
  return (
    <div className="next-bar" data-testid="next-bar">
      <Stepper current={4} />
      <div className="next-row">
        <div className="next-copy">
          <strong>{t('editor.next.title')}</strong>
          <span className="caption">{t('editor.next.body')}</span>
        </div>
        <div className="actions">
          <button type="button" className="btn btn-primary" onClick={onPrint} data-testid="next-print">
            {t('editor.next.print')}
          </button>
          <button type="button" className="btn" onClick={() => void copy()} data-testid="next-list">
            {t('editor.next.list')}
          </button>
          <a className="nav-link" href="#service">
            {t('editor.next.service')}
          </a>
        </div>
      </div>
      {note ? (
        <p className="caption" role="status" data-testid="next-note">
          {note}
        </p>
      ) : null}
    </div>
  )
}
