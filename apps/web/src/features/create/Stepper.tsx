import { makeT, useLocale } from '../../i18n/index.ts'
import type { MessageKey } from '../../i18n/messages.ts'

const STEPS: MessageKey[] = ['steps.1', 'steps.2', 'steps.3', 'steps.4']

/** 四步進度：選照片 → 裁切和尺寸 → 生成圖紙 → 列印和備料。current 從 1 開始。 */
export function Stepper({ current }: { current: number }) {
  const t = makeT(useLocale())
  return (
    <ol className="stepper" aria-label={t('steps.label')} data-testid="stepper" data-step={current}>
      {STEPS.map((k, i) => {
        const n = i + 1
        const state = n < current ? 'done' : n === current ? 'current' : 'todo'
        return (
          <li key={k} className="step" data-state={state} aria-current={state === 'current' ? 'step' : undefined}>
            <span className="step-dot" aria-hidden="true">
              {state === 'done' ? '✓' : n}
            </span>
            <span className="step-label">{t(k)}</span>
            {state === 'done' ? <span className="visually-hidden">（{t('steps.done')}）</span> : null}
          </li>
        )
      })}
    </ol>
  )
}
