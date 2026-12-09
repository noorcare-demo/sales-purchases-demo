const base = process.env.BASE || 'http://127.0.0.1:3112';
let sid = '';
async function call(path, opts = {}) {
  const res = await fetch(base + path, { method: opts.method || 'GET', headers: Object.assign({ 'Content-Type': 'application/json', cookie: sid ? 'sid=' + sid : '' }, opts.headers || {}), body: opts.body ? JSON.stringify(opts.body) : undefined });
  const sc = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
  sc.forEach(c => { const m = c.match(/^sid=([^;]+)/); if (m && m[1]) sid = m[1]; });
  const ct = res.headers.get('content-type') || '';
  if (ct.includes('json')) return { status: res.status, data: await res.json() };
  return { status: res.status, data: Buffer.from(await res.arrayBuffer()), ct };
}
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
(async () => {
  const lr = await call('/api/login', { method: 'POST', body: { username: 'admin', password: 'admin123' } });
  console.log('login', lr.status);
  const boot = (await call('/api/bootstrap')).data;
  console.log('counts', { users: boot.users.length, accounts: boot.accounts.length, products: boot.products.length, customers: boot.customers.length, suppliers: boot.suppliers.length, sales: boot.sales.length, expenses: boot.expenses.length });
  // add one expense to prove the chart of accounts works on an empty DB
  const e = await call('/api/expenses', { method: 'POST', body: { accountId: boot.accounts[0].id, amount: 250, date: new Date().toISOString().slice(0, 10), beneficiary: 'اختبار', method: 'نقدي' } });
  console.log('expense on empty db', e.status, e.data.number || e.data.error);
  const puppeteer = require('puppeteer-core');
  const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none'] });
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', err => errors.push(err.message));
  await page.setViewport({ width: 1440, height: 950, deviceScaleFactor: 1 });
  await page.setCookie({ name: 'sid', value: sid, domain: '127.0.0.1', path: '/' });
  for (const [name, path] of [['clean-dashboard', '/#/dashboard'], ['clean-products', '/#/products'], ['clean-sales', '/#/sales'], ['clean-expenses', '/#/expenses'], ['clean-settings', '/#/settings'], ['clean-users', '/#/users']]) {
    await page.goto(base + path, { waitUntil: 'networkidle2' });
    await sleep(800);
    await page.screenshot({ path: '/tmp/' + name + '.png' });
    console.log('shot', name);
  }
  console.log('page errors:', errors.length ? errors.join(' | ') : 'none');
  await browser.close();
})().catch(e => { console.error('FAIL', e); process.exit(1); });
