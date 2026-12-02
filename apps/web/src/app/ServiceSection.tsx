import { makeT, useLocale } from '../i18n/index.ts'
import type { MessageKey } from '../i18n/messages.ts'

/** 聯絡方式還沒公開前，先用 GitHub 留言（不放收款碼、不放假評價）。 */
export const CONTACT_URL = 'https://github.com/Ya-MiC/ymzz-bead-atlas/issues/new?title=%E5%AE%9A%E5%88%B6%E5%9B%BE%E7%BA%B8'

/** 參考價來自本人 2026-11-30 定價表（陶朱_商業／0.1.1／精修定價），以溝通確認為準。 */
const TIERS: Array<{ name: MessageKey; body: MessageKey; price: string }> = [
  { name: 'service.t1', body: 'service.t1.body', price: '¥19' },
  { name: 'service.t2', body: 'service.t2.body', price: '¥79–99' },
  { name: 'service.t3', body: 'service.t3.body', price: '¥49' },
]

export function ServiceSection() {
  const t = makeT(useLocale())
  return (
    <section id="service" className="panel service" aria-labelledby="service-title">
      <div className="service-head">
        <h2 id="service-title">{t('service.title')}</h2>
        <p className="lead">{t('service.lead')}</p>
      </div>
      <ul className="cards">
        {TIERS.map((tier) => (
          <li key={tier.name} className="card">
            <h3>{t(tier.name)}</h3>
            <p>{t(tier.body)}</p>
            <p className="price">{t('service.price', { price: tier.price })}</p>
          </li>
        ))}
      </ul>
      <p className="caption">{t('service.note')}</p>
      <div className="actions">
        <a className="btn btn-primary" href={CONTACT_URL} target="_blank" rel="noreferrer noopener" data-testid="contact-maker">
          {t('service.github')}
        </a>
        <span className="caption">{t('service.contactSoon')}</span>
      </div>
      <div className="about">
        <h3>{t('about.title')}</h3>
        <p className="caption">
          {t('about.body')}{' '}
          <a href="https://github.com/Ya-MiC/ymzz-bead-atlas" target="_blank" rel="noreferrer noopener">
            {t('about.source')}
          </a>
        </p>
      </div>
    </section>
  )
}
