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
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
(async () => {
  await call('/api/login', { method: 'POST', body: { username: 'admin', password: 'admin123' } });
  let b = await call('/api/bootstrap');
  const sale = b.sales.find(s => (s.lines || []).some(l => l.qty > 1));
  let ret = null;
  if (sale && !b.saleReturns.length) {
    const idx = sale.lines.findIndex(l => l.qty > 1);
    ret = await call('/api/sale-returns', { method: 'POST', body: { saleId: sale.id, date: '2026-12-09', refundMethod: 'credit', lines: [{ index: idx, qty: 1 }] } });
    console.log('live sale return', JSON.stringify({ number: ret.number, total: ret.total, saleRemaining: ret.saleRemaining }));
  } else {
    ret = b.saleReturns[0];
    console.log('existing return', ret && ret.number);
  }
  const pur = b.purchases[0];
  let pret = null;
  if (pur && !b.purchaseReturns.length) {
    const pidx = pur.lines.findIndex(l => l.qty > 2);
    pret = await call('/api/purchase-returns', { method: 'POST', body: { purchaseId: pur.id, date: '2026-12-09', lines: [{ index: pidx, qty: 2 }] } });
    console.log('live purchase return', JSON.stringify({ number: pret.number, total: pret.total, purchaseRemaining: pret.purchaseRemaining }));
  } else {
    pret = b.purchaseReturns[0];
    console.log('existing purchase return', pret && pret.number);
  }
  b = await call('/api/bootstrap');
  console.log('counts', { sales: b.sales.length, saleReturns: b.saleReturns.length, purchaseReturns: b.purchaseReturns.length, customers: b.customers.length });

  const puppeteer = require('puppeteer-core');
  const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none'] });
  const page = await browser.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push(String(e)));
  await page.setViewport({ width: 1440, height: 950, deviceScaleFactor: 1 });
  await page.setCookie({ name: 'sid', value: sid, domain: 'sales-purchases-demo.onrender.com', path: '/' });

  // inline add customer on the live invoice form
  await page.goto(base + '/#/sales/new', { waitUntil: 'networkidle2' });
  await page.waitForSelector('#i-cust-add', { timeout: 20000 });
  await sleep(500);
  await page.click('#i-cust-add');
  await page.waitForSelector('#qc-name', { timeout: 8000 });
  await page.type('#qc-name', 'شركة المستقبل للتجارة');
  await page.type('#qc-phone', '01277554433');
  await page.select('#qc-ptype', 'wholesale');
  await sleep(300);
  await page.click('#qc-save');
  await sleep(2500);
  const picked = await page.evaluate(() => {
    const sel = document.querySelector('#i-cust');
    const o = sel.options[sel.selectedIndex];
    return { value: sel.value, text: o ? o.textContent : '', ptype: document.querySelector('#i-ptype').value };
  });
  console.log('live inline customer ->', JSON.stringify(picked));
  await page.screenshot({ path: '/tmp/live2-inline-customer.png' });

  // returns list
  await page.goto(base + '/#/returns', { waitUntil: 'networkidle2' });
  await sleep(1500);
  await page.screenshot({ path: '/tmp/live2-returns.png' });

  // return document
  if (ret && ret.id) {
    await page.goto(base + '/#/returns/sale/' + ret.id, { waitUntil: 'networkidle2' });
    await sleep(1500);
    await page.screenshot({ path: '/tmp/live2-return-detail.png' });
  }
  // sale detail showing the returns section
  if (sale) {
    await page.goto(base + '/#/sales/' + sale.id, { waitUntil: 'networkidle2' });
    await sleep(1500);
    await page.screenshot({ path: '/tmp/live2-sale-with-return.png' });
  }
  console.log('page errors:', errs.length ? errs.join(' | ') : 'none');
  await browser.close();
  console.log('LIVE2 DONE');
})().catch(e => { console.error('FAIL', e); process.exit(1); });
