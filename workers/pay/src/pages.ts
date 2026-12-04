/** Minimal pages served by the Worker itself: buy page and the return page (return_url). No secrets, no buyer data. */
const head = (title: string) => `<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title>
<style>body{font:16px/1.6 system-ui,sans-serif;max-width:40rem;margin:2rem auto;padding:0 1rem;color:#222}
.tag{display:inline-block;padding:.1rem .5rem;border-radius:.3rem;background:#fde68a}button{font:inherit;padding:.5rem 1rem}
textarea{width:100%;min-height:6rem;font:13px ui-monospace,monospace}</style></head><body>`

export function buyPage(env: string, price: string): string {
  const sandbox = env === 'sandbox'
  return `${head('購買 Beads, Yours 官方便利包')}
<h1>Beads, Yours 官方便利包</h1>
${sandbox ? '<p class="tag">沙箱環境：付款用支付寶沙箱買家帳號，不是真實交易，不會扣真實的錢。</p>' : ''}
<p>買斷價 ¥${price}。軟體本身以 AGPL-3.0 開源，這裡買的是官方安裝包、更新與便利包的授權碼。</p>
<p><button id="buy">用支付寶付款 ¥${price}</button></p>
<p id="msg" role="status"></p>
<script>
document.getElementById('buy').onclick = async () => {
  const msg = document.getElementById('msg'); msg.textContent = '建立訂單中…'
  const r = await fetch('/api/orders', { method: 'POST' })
  const j = await r.json().catch(() => ({}))
  if (!r.ok) { msg.textContent = '無法建立訂單：' + (j.error || r.status); return }
  sessionStorage.setItem('bead-order', JSON.stringify({ no: j.outTradeNo, token: j.orderToken }))
  const box = document.createElement('div'); box.innerHTML = j.payForm; document.body.appendChild(box)
  const f = box.querySelector('form'); if (f) f.submit()
}
</script></body></html>`
}

export function returnPage(env: string): string {
  return `${head('付款結果')}
<h1>付款結果</h1>
${env === 'sandbox' ? '<p class="tag">沙箱環境，不是真實交易。</p>' : ''}
<p id="msg" role="status">查詢中…</p>
<textarea id="lic" readonly hidden></textarea>
<script>
(async () => {
  const msg = document.getElementById('msg')
  const saved = JSON.parse(sessionStorage.getItem('bead-order') || 'null')
  const no = new URLSearchParams(location.search).get('out_trade_no') || (saved && saved.no)
  if (!no || !saved || saved.no !== no) { msg.textContent = '找不到這個瀏覽器建立的訂單。前台回跳不代表付款成功，結果以伺服器查詢為準。'; return }
  const h = { authorization: 'Bearer ' + saved.token }
  for (let i = 0; i < 10; i++) {
    let r = await fetch('/api/orders/' + encodeURIComponent(no), { headers: h })
    let j = await r.json().catch(() => ({}))
    if (j.status !== 'PAID') { await fetch('/api/orders/' + encodeURIComponent(no) + '/sync', { method: 'POST', headers: h }); r = await fetch('/api/orders/' + encodeURIComponent(no), { headers: h }); j = await r.json().catch(() => ({})) }
    if (j.status === 'PAID' && j.license) { msg.textContent = '已付款。你的授權碼：'; const t = document.getElementById('lic'); t.hidden = false; t.value = j.license; return }
    msg.textContent = '尚未確認付款（' + (j.status || r.status) + '），稍候自動重試…'
    await new Promise((s) => setTimeout(s, 3000))
  }
})()
</script></body></html>`
}
