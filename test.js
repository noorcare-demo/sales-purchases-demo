const base = 'http://127.0.0.1:3000';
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
(async () => {
  let r = await call('/api/login', { method: 'POST', body: { username: 'admin', password: 'admin123' } });
  console.log('login', r.status, r.data.user && r.data.user.name);
  const boot = (await call('/api/bootstrap')).data;
  console.log('bootstrap', boot.products.length, 'products', boot.customers.length, 'customers', boot.sales.length, 'sales');
  const cust = boot.customers[1], p1 = boot.products[0], p2 = boot.products[2];
  r = await call('/api/sales', { method: 'POST', body: {
    customerId: cust.id, date: '2026-12-08', priceType: 'wholesale',
    lines: [
      { productId: p1.id, variantId: p1.variants[1].id, name: p1.name, size: p1.variants[1].size, qty: 3, price: p1.variants[1].wholesalePrice, cost: p1.variants[1].cost },
      { productId: p2.id, variantId: p2.variants[0].id, name: p2.name, size: p2.variants[0].size, qty: 1, price: p2.variants[0].wholesalePrice, cost: p2.variants[0].cost }
    ],
    payment: { amount: 500, method: 'نقدي' }
  }});
  console.log('sale', r.status, r.data.number || r.data.error, r.data.total, 'paid', r.data.paid);
  const saleId = r.data.id;
  const sup = boot.suppliers[0];
  r = await call('/api/purchases', { method: 'POST', body: {
    supplierId: sup.id, date: '2026-12-07',
    lines: [{ productId: p1.id, variantId: p1.variants[3].id, name: p1.name, size: p1.variants[3].size, qty: 10, cost: 120 }],
    extraCosts: [{ name: 'نقل', amount: 150 }, { name: 'عمالة', amount: 50 }],
    payment: { amount: 300, method: 'نقدي' }
  }});
  console.log('purchase', r.status, r.data.number || r.data.error, r.data.total);
  r = await call('/api/expenses', { method: 'POST', body: { accountId: boot.accounts[0].id, amount: 1200, date: '2026-12-05', beneficiary: 'الموظفين', method: 'نقدي', notes: 'رواتب نوفمبر' } });
  console.log('expense', r.status, r.data.number || r.data.error);
  r = await call('/api/receipts', { method: 'POST', body: { customerId: cust.id, amount: 1000, method: 'تحويل بنكي', date: '2026-12-08' } });
  console.log('receipt', r.status, r.data.number || r.data.error, JSON.stringify(r.data.allocations));
  const dash = (await call('/api/dashboard')).data;
  console.log('dashboard salesMonth', dash.salesMonth, 'net', dash.netProfit, 'custDebt', dash.custDebt);
  for (const key of ['pl','sales-detail','stock','customer-aging','journal']) {
    const j = await call('/api/reports/' + key + '?from=2026-12-01&to=2026-12-31');
    console.log('report', key, j.status, j.data.rows ? j.data.rows.length + ' rows' : j.data.error);
    const pdfr = await call('/api/reports/' + key + '.pdf?from=2026-12-01&to=2026-12-31');
    console.log('  pdf', pdfr.status, pdfr.data.length);
    const xlsr = await call('/api/reports/' + key + '.xlsx?from=2026-12-01&to=2026-12-31');
    console.log('  xlsx', xlsr.status, xlsr.data.length);
  }
  const inv = await call('/api/sales/' + saleId + '.pdf');
  console.log('invoice pdf', inv.status, inv.data.length);
  const tpl = await call('/api/template/customers.xlsx');
  console.log('template', tpl.status, tpl.data.length);
  const st = await call('/api/statement/customer/' + cust.id);
  console.log('statement', st.status, st.data.rows.length, 'rows');
  require('fs').writeFileSync('/tmp/sid.txt', sid);
  // screenshots
  const puppeteer = require('puppeteer-core');
  const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none'] });
  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 950, deviceScaleFactor: 1 });
  await page.setCookie({ name: 'sid', value: sid, domain: '127.0.0.1', path: '/' });
  const shots = [
    ['dashboard', '/#/dashboard'], ['products', '/#/products'], ['sale-new', '/#/sales/new'],
    ['sales', '/#/sales'], ['reports', '/#/reports'], ['report-pl', '/#/reports/pl'],
    ['settings', '/#/settings'], ['users', '/#/users'], ['sale-detail', '/#/sales/' + saleId],
    ['customers', '/#/customers'], ['purchases', '/#/purchases'], ['expenses', '/#/expenses']
  ];
  for (const [name, path] of shots) {
    await page.goto(base + path, { waitUntil: 'networkidle2' });
    await new Promise(r => setTimeout(r, 900));
    await page.screenshot({ path: '/tmp/shot-' + name + '.png', fullPage: false });
    console.log('shot', name);
  }
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await browser.close();
  console.log('done');
})().catch(e => { console.error('FAIL', e); process.exit(1); });
