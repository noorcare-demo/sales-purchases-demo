const base = 'https://sales-purchases-demo.onrender.com';
let sid = '';
async function call(p, o = {}) {
  const res = await fetch(base + p, {
    method: o.method || 'GET',
    headers: Object.assign({ 'Content-Type': 'application/json', cookie: sid ? 'sid=' + sid : '' }, o.headers || {}),
    body: o.body ? JSON.stringify(o.body) : undefined
  });
  (res.headers.getSetCookie ? res.headers.getSetCookie() : []).forEach(c => { const m = c.match(/^sid=([^;]+)/); if (m && m[1]) sid = m[1]; });
  const ct = res.headers.get('content-type') || '';
  return ct.includes('json') ? await res.json() : await res.text();
}
(async () => {
  await call('/api/login', { method: 'POST', body: { username: 'admin', password: 'admin123' } });
  let b = await call('/api/bootstrap');
  if (b.sales && b.sales.length) { console.log('already seeded', b.sales.length); }
  else {
    const C = b.customers, P = b.products, S = b.suppliers;
    const mk = (ci, lines, date, pay, pt) => call('/api/sales', { method: 'POST', body: { customerId: C[ci].id, date, priceType: pt || 'retail', lines, payment: { amount: pay, method: 'نقدي' } } });
    const L = (p, vi, qty, price) => { const v = (p.variants || [])[vi]; return { productId: p.id, variantId: v ? v.id : null, name: p.name, size: v ? v.size : '', qty, price, cost: v ? v.cost : 0 }; };
    await mk(0, [L(P[0], 1, 2, P[0].variants[1].retailPrice), L(P[4], 0, 1, P[4].retailPrice)], '2026-12-02', 700);
    await mk(1, [L(P[0], 0, 6, P[0].variants[0].wholesalePrice), L(P[1], 1, 4, P[1].variants[1].wholesalePrice)], '2026-12-04', 2000, 'wholesale');
    await mk(2, [L(P[2], 0, 1, P[2].variants[0].retailPrice), L(P[5], 0, 1, P[5].retailPrice)], '2026-12-07', 0);
    await mk(0, [L(P[3], 1, 1, P[3].variants[1].retailPrice)], '2026-12-08', P[3].variants[1].retailPrice);
    await call('/api/purchases', { method: 'POST', body: { supplierId: S[0].id, date: '2026-12-03', lines: [{ productId: P[0].id, variantId: P[0].variants[2].id, name: P[0].name, size: 'L', qty: 20, cost: 125 }, { productId: P[1].id, variantId: P[1].variants[0].id, name: P[1].name, size: '30', qty: 12, cost: 285 }], extraCosts: [{ name: 'نقل', amount: 400 }, { name: 'عمالة', amount: 150 }], payment: { amount: 2000, method: 'تحويل بنكي' } } });
    await call('/api/expenses', { method: 'POST', body: { accountId: b.accounts[0].id, amount: 3500, date: '2026-12-05', beneficiary: 'رواتب الموظفين', method: 'نقدي', notes: 'رواتب شهر نوفمبر' } });
    await call('/api/expenses', { method: 'POST', body: { accountId: b.accounts[1].id, amount: 640, date: '2026-12-06', beneficiary: 'شركة الكهرباء', method: 'نقدي' } });
    await call('/api/revenues', { method: 'POST', body: { accountId: b.accounts[6].id, amount: 900, date: '2026-12-06', source: 'خدمة تطريز لعميل خارجي', method: 'نقدي' } });
    await call('/api/receipts', { method: 'POST', body: { customerId: C[1].id, amount: 1500, method: 'تحويل بنكي', date: '2026-12-08' } });
    b = await call('/api/bootstrap');
    console.log('seeded: sales', b.sales.length, 'purchases', b.purchases.length);
  }
  require('fs').writeFileSync('/tmp/live-sid.txt', sid);
  const puppeteer = require('puppeteer-core');
  const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 950 });
  await page.setCookie({ name: 'sid', value: sid, domain: 'sales-purchases-demo.onrender.com', path: '/' });
  const errs = [];
  page.on('pageerror', e => errs.push(String(e)));
  const shots = [['live-dashboard', '/#/dashboard'], ['live-sales', '/#/sales'], ['live-sale-form', '/#/sales/new'], ['live-report', '/#/reports/sales-detail'], ['live-products', '/#/products'], ['live-purchase-form', '/#/purchases/new']];
  for (const [n, p] of shots) {
    await page.goto(base + p, { waitUntil: 'networkidle2' });
    await new Promise(r => setTimeout(r, 1200));
    await page.screenshot({ path: '/tmp/' + n + '.png' });
    console.log('shot', n);
  }
  console.log('page errors:', errs.length ? errs.slice(0, 3) : 'none');
  await browser.close();
})().catch(e => { console.error('FAIL', e.message); process.exit(1); });
