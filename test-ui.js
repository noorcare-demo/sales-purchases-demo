const base = process.env.BASE || 'http://127.0.0.1:3111';
let sid = '';
async function call(path, opts = {}) {
  const res = await fetch(base + path, {
    method: opts.method || 'GET',
    headers: Object.assign({ 'Content-Type': 'application/json', cookie: sid ? 'sid=' + sid : '' }, opts.headers || {}),
    body: opts.body ? JSON.stringify(opts.body) : undefined
  });
  const sc = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
  sc.forEach(c => { const m = c.match(/^sid=([^;]+)/); if (m && m[1]) sid = m[1]; });
  const ct = res.headers.get('content-type') || '';
  if (ct.includes('json')) return { status: res.status, data: await res.json() };
  return { status: res.status, data: Buffer.from(await res.arrayBuffer()), ct };
}
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const fail = (m) => { console.log('FAIL', m); process.exitCode = 1; };
(async () => {
  await call('/api/login', { method: 'POST', body: { username: 'admin', password: 'admin123' } });
  const boot = (await call('/api/bootstrap')).data;
  const puppeteer = require('puppeteer-core');
  const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none'] });
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.setViewport({ width: 1440, height: 950, deviceScaleFactor: 1 });
  await page.setCookie({ name: 'sid', value: sid, domain: '127.0.0.1', path: '/' });

  // ---- 1. inline add customer inside the sales invoice ----
  await page.goto(base + '/#/sales/new', { waitUntil: 'networkidle2' });
  await page.waitForSelector('#i-cust-add', { timeout: 8000 });
  await page.screenshot({ path: '/tmp/ui-invoice-form.png' });
  await page.click('#i-cust-add');
  await page.waitForSelector('#qc-name', { timeout: 5000 });
  await page.type('#qc-name', 'سارة أحمد عبد الله');
  await page.type('#qc-phone', '01099887766');
  await page.select('#qc-ptype', 'wholesale');
  await sleep(200);
  await page.screenshot({ path: '/tmp/ui-inline-customer-modal.png' });
  await page.click('#qc-save');
  await sleep(1400);
  const picked = await page.evaluate(() => {
    const sel = document.querySelector('#i-cust');
    const opt = sel.options[sel.selectedIndex];
    return { value: sel.value, text: opt ? opt.textContent : '', ptype: document.querySelector('#i-ptype').value };
  });
  console.log('after inline add -> selected customer:', JSON.stringify(picked));
  if (!picked.value || !picked.text.includes('سارة')) fail('customer was not selected in the invoice');
  if (picked.ptype !== 'wholesale') fail('price type not applied from the new customer');
  await page.screenshot({ path: '/tmp/ui-inline-customer.png' });

  // ---- 2. save the invoice, then a return from the invoice ----
  const p1 = boot.products.find(p => p.type !== 'service');
  await page.select('#l-body .lrow .l-prod', p1.id + '|' + p1.variants[0].id);
  await page.evaluate(() => { const q = document.querySelector('#l-body .lrow .l-qty'); q.value = 4; q.dispatchEvent(new Event('input', { bubbles: true })); });
  await sleep(400);
  await page.click('#i-save');
  await sleep(1800);
  const hashAfterSave = await page.evaluate(() => location.hash);
  console.log('hash after invoice save', hashAfterSave);
  if (!hashAfterSave.startsWith('#/sales/')) fail('invoice did not save');

  await page.click('#d-ret');
  await page.waitForSelector('.r-qty', { timeout: 5000 });
  await sleep(300);
  await page.screenshot({ path: '/tmp/ui-return-modal.png' });
  await page.evaluate(() => { const q = document.querySelector('.r-qty:not([disabled])'); q.value = 2; q.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.click('#r-save');
  await sleep(1800);
  const hashAfterReturn = await page.evaluate(() => location.hash);
  console.log('hash after return save', hashAfterReturn);
  if (!hashAfterReturn.startsWith('#/returns/sale/')) fail('return did not open its document');
  await sleep(500);
  await page.screenshot({ path: '/tmp/ui-return-detail.png' });

  // second return attempt: UI must cap at what is left
  const saleHash = '#/sales/' + hashAfterSave.split('/')[2];
  await page.evaluate((h) => { location.hash = h; }, saleHash);
  await sleep(1200);
  await page.click('#d-ret');
  await page.waitForSelector('.r-qty', { timeout: 5000 });
  const caps = await page.evaluate(() => Array.from(document.querySelectorAll('.r-qty')).map(i => ({ max: i.max, disabled: i.disabled })));
  console.log('return modal caps after returning 2 of 4:', JSON.stringify(caps));
  await page.click('.modal-bg [data-close]');
  await sleep(400);

  // ---- 3. returns list ----
  await page.goto(base + '/#/returns', { waitUntil: 'networkidle2' });
  await sleep(1000);
  await page.screenshot({ path: '/tmp/ui-returns.png' });

  // ---- 4. inline add supplier inside the purchase invoice ----
  await page.goto(base + '/#/purchases/new', { waitUntil: 'networkidle2' });
  await page.waitForSelector('#pi-sup-add', { timeout: 8000 });
  await page.click('#pi-sup-add');
  await page.waitForSelector('#qs-name', { timeout: 5000 });
  await page.type('#qs-name', 'مورد جديد من الفاتورة');
  await page.type('#qs-phone', '01233445566');
  await page.screenshot({ path: '/tmp/ui-inline-supplier-modal.png' });
  await page.click('#qs-save');
  await sleep(1400);
  const supPicked = await page.evaluate(() => {
    const sel = document.querySelector('#pi-sup');
    return { value: sel.value, text: sel.options[sel.selectedIndex].textContent };
  });
  console.log('after inline add -> selected supplier:', JSON.stringify(supPicked));
  if (!supPicked.value) fail('supplier was not selected in the purchase invoice');
  await page.screenshot({ path: '/tmp/ui-inline-supplier.png' });

  // ---- 5. purchase return from a purchase invoice (invoice created through the UI) ----
  await page.select('#pl-body .prow .p-prod', p1.id + '|' + p1.variants[1].id);
  await page.evaluate(() => {
    const tr = document.querySelector('#pl-body .prow');
    const q = tr.querySelector('.p-qty'); q.value = 8; q.dispatchEvent(new Event('input', { bubbles: true }));
    const c = tr.querySelector('.p-cost'); c.value = 110; c.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await page.click('#ex-add');
  await page.evaluate(() => {
    const tr = document.querySelector('#ex-body .exrow');
    tr.querySelector('.ex-name').value = 'نقل';
    const a = tr.querySelector('.ex-amt'); a.value = 80; a.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await page.evaluate(() => { const pd = document.querySelector('#pi-paid'); pd.value = 200; pd.dispatchEvent(new Event('input', { bubbles: true })); });
  await sleep(400);
  await page.screenshot({ path: '/tmp/ui-purchase-form.png' });
  await page.click('#pi-save');
  await sleep(1800);
  const hashPur = await page.evaluate(() => location.hash);
  console.log('hash after purchase save', hashPur);
  if (!hashPur.startsWith('#/purchases/')) fail('purchase did not save');
  await page.click('#d-ret');
  await page.waitForSelector('.pr-qty', { timeout: 5000 });
  await page.evaluate(() => { const q = document.querySelector('.pr-qty:not([disabled])'); q.value = 3; q.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.screenshot({ path: '/tmp/ui-purchase-return-modal.png' });
  await page.click('#pr-save');
  await sleep(1800);
  const hashPR = await page.evaluate(() => location.hash);
  console.log('hash after purchase return', hashPR);
  if (!hashPR.startsWith('#/returns/purchase/')) fail('purchase return did not open its document');
  await sleep(500);
  await page.screenshot({ path: '/tmp/ui-purchase-return-detail.png' });

  console.log('page errors:', errors.length ? errors.join(' | ') : 'none');
  await browser.close();
  console.log('UI DONE');
})().catch(e => { console.error('FAIL', e); process.exit(1); });
