import { makeT, useLocale } from '../i18n/index.ts'

interface Props {
  onUpload: () => void
  onSample: () => void
}

/** 首屏：一句話說清楚是什麼、兩個入口（上傳照片／試試範例），右邊是真實的前後對照圖。 */
export function Hero({ onUpload, onSample }: Props) {
  const t = makeT(useLocale())
  return (
    <section className="hero" aria-labelledby="hero-title">
      <div className="hero-copy">
        <p className="hero-kicker">{t('hero.kicker')}</p>
        <h1 id="hero-title">{t('hero.title')}</h1>
        <p className="lead">{t('hero.lead')}</p>
        <div className="actions hero-actions">
          <button type="button" className="btn btn-primary btn-lg" onClick={onUpload} data-testid="hero-upload">
            {t('hero.upload')}
          </button>
          <button type="button" className="btn btn-lg" onClick={onSample} data-testid="hero-sample">
            {t('hero.sample')}
          </button>
        </div>
      </div>
      <figure className="hero-visual">
        <img className="hero-before" src="./samples/cat.svg" alt="" width="160" height="160" />
        <span className="hero-arrow" aria-hidden="true">→</span>
        <img className="hero-after" src="./samples/cat-pattern.png" alt={t('hero.previewAlt')} width="320" height="320" />
      </figure>
      <ol className="how" aria-label={t('how.title')}>
        {(['1', '2', '3'] as const).map((n) => (
          <li key={n} className="how-step">
            <span className="step-dot" aria-hidden="true">
              {n}
            </span>
            <span>
              <strong>{t(`how.${n}.title`)}</strong>
              <span className="caption">{t(`how.${n}.body`)}</span>
            </span>
          </li>
        ))}
      </ol>
    </section>
  )
}
