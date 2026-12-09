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
const fail = (m) => { console.log('FAIL', m); process.exitCode = 1; };
(async () => {
  let r = await call('/api/login', { method: 'POST', body: { username: 'admin', password: 'admin123' } });
  if (r.status !== 200) throw new Error('login ' + r.status);
  const boot = (await call('/api/bootstrap')).data;

  // 1. inline customer creation (same endpoint the invoice button calls)
  r = await call('/api/customers', { method: 'POST', body: { name: 'عميل من الفاتورة', phone: '01000000001', priceType: 'wholesale', openingBalance: 0 } });
  console.log('inline customer', r.status, r.data.name || r.data.error);
  const cust = r.data;

  const p1 = boot.products.find(p => p.type !== 'service');
  const v1 = p1.variants[0], v2 = p1.variants[1];
  const stockBefore = { [v1.id]: v1.stock, [v2.id]: v2.stock };

  // 2. sale with 2 lines
  r = await call('/api/sales', { method: 'POST', body: {
    customerId: cust.id, date: '2026-12-09', priceType: 'wholesale',
    lines: [
      { productId: p1.id, variantId: v1.id, name: p1.name, size: v1.size, qty: 5, price: v1.wholesalePrice, cost: v1.cost },
      { productId: p1.id, variantId: v2.id, name: p1.name, size: v2.size, qty: 2, price: v2.wholesalePrice, cost: v2.cost }
    ],
    payment: { amount: 100, method: 'نقدي' }
  }});
  console.log('sale', r.status, r.data.number, 'total', r.data.total, 'remaining', r.data.remaining);
  const sale = r.data;

  // 3. partial return of line 0 (qty 2) credit
  r = await call('/api/sale-returns', { method: 'POST', body: { saleId: sale.id, date: '2026-12-09', refundMethod: 'credit', lines: [{ index: 0, qty: 2 }] } });
  console.log('sale return', r.status, r.data.number, 'total', r.data.total, 'saleRemaining', r.data.saleRemaining);
  const ret1 = r.data;
  if (r.status !== 200) fail('sale return failed');

  // stock back up by 2
  let b2 = (await call('/api/bootstrap')).data;
  let pNow = b2.products.find(p => p.id === p1.id);
  const stockAfter1 = pNow.variants.find(v => v.id === v1.id).stock;
  const expect1 = stockBefore[v1.id] - 5 + 2;
  console.log('stock', v1.size, stockBefore[v1.id], '-> after selling 5 and returning 2 ->', stockAfter1, stockAfter1 === expect1 ? 'OK' : 'MISMATCH (expected ' + expect1 + ')');

  // 4. over-return must be rejected (4 more on a 5-qty line that already returned 2)
  r = await call('/api/sale-returns', { method: 'POST', body: { saleId: sale.id, lines: [{ index: 0, qty: 4 }] } });
  console.log('over-return rejected', r.status, r.data.error || 'NO ERROR');
  if (r.status !== 400) fail('over-return was accepted');

  // 5. return remaining 3
  r = await call('/api/sale-returns', { method: 'POST', body: { saleId: sale.id, lines: [{ index: 0, qty: 3 }] } });
  console.log('return remaining', r.status, r.data.number || r.data.error, 'saleRemaining', r.data.saleRemaining);
  if (r.status !== 200) fail('second return failed');

  // 6. line fully returned -> another return on that line rejected
  r = await call('/api/sale-returns', { method: 'POST', body: { saleId: sale.id, lines: [{ index: 0, qty: 1 }] } });
  console.log('fully-returned line rejected', r.status, r.data.error || 'NO ERROR');
  if (r.status !== 400) fail('return on exhausted line accepted');

  // 7. sale remaining reflects credit returns, customer balance too
  b2 = (await call('/api/bootstrap')).data;
  const sNow = b2.sales.find(x => x.id === sale.id);
  const cNow = b2.customers.find(x => x.id === cust.id);
  console.log('sale remaining now', sNow.remaining, 'returnedCredit', sNow.returnedCredit, 'customer balance', cNow.balance);
  if (Math.abs(sNow.remaining - (sale.total - 100 - sNow.returnedCredit)) > 0.02) fail('sale remaining not net of returns');

  // 7b. cash refund must NOT reduce the invoice remaining (money went back in cash)
  const c2 = (await call('/api/customers', { method: 'POST', body: { name: 'عميل استرداد نقدي', phone: '01000000002' } })).data;
  const sale2 = (await call('/api/sales', { method: 'POST', body: { customerId: c2.id, date: '2026-12-09', priceType: 'retail',
    lines: [{ productId: p1.id, variantId: v2.id, name: p1.name, size: v2.size, qty: 1, price: v2.retailPrice, cost: v2.cost }],
    payment: { amount: 0, method: 'آجل' } } })).data;
  const cr = await call('/api/sale-returns', { method: 'POST', body: { saleId: sale2.id, date: '2026-12-09', refundMethod: 'cash', lines: [{ index: 0, qty: 1 }] } });
  console.log('cash refund', cr.status, 'saleRemaining', cr.data.saleRemaining, 'invoice total', sale2.total);
  if (Math.abs(cr.data.saleRemaining - sale2.total) > 0.02) fail('cash refund wrongly reduced invoice remaining');

  // 8. return PDF
  r = await call('/api/sale-returns/' + ret1.id + '.pdf');
  console.log('return pdf', r.status, r.data.length, (r.data.slice(0, 4).toString() === '%PDF') ? 'PDF OK' : 'NOT PDF');

  // 9. purchase + purchase return + over-return
  const sup = boot.suppliers[0];
  r = await call('/api/purchases', { method: 'POST', body: {
    supplierId: sup.id, date: '2026-12-09',
    lines: [{ productId: p1.id, variantId: v1.id, name: p1.name, size: v1.size, qty: 6, cost: 100 }],
    extraCosts: [{ name: 'نقل', amount: 60 }], payment: { amount: 50, method: 'نقدي' }
  }});
  const pur = r.data;
  console.log('purchase', r.status, pur.number, 'total', pur.total, 'remaining', pur.remaining);
  r = await call('/api/purchase-returns', { method: 'POST', body: { purchaseId: pur.id, date: '2026-12-09', lines: [{ index: 0, qty: 9 }] } });
  console.log('purchase over-return rejected', r.status, r.data.error || 'NO ERROR');
  if (r.status !== 400) fail('purchase over-return accepted');
  r = await call('/api/purchase-returns', { method: 'POST', body: { purchaseId: pur.id, date: '2026-12-09', lines: [{ index: 0, qty: 2 }] } });
  console.log('purchase return', r.status, r.data.number, 'total', r.data.total, 'purchaseRemaining', r.data.purchaseRemaining);
  const pret = r.data;
  r = await call('/api/purchase-returns/' + pret.id + '.pdf');
  console.log('purchase return pdf', r.status, r.data.length);

  // 10. delete return restores stock
  b2 = (await call('/api/bootstrap')).data;
  const beforeDel = b2.products.find(p => p.id === p1.id).variants.find(v => v.id === v1.id).stock;
  r = await call('/api/purchase-returns/' + pret.id, { method: 'DELETE' });
  b2 = (await call('/api/bootstrap')).data;
  const afterDel = b2.products.find(p => p.id === p1.id).variants.find(v => v.id === v1.id).stock;
  console.log('delete purchase return', r.status, 'stock', beforeDel, '->', afterDel, afterDel === beforeDel + 2 ? 'OK' : 'MISMATCH');

  // 11. reports still fine with returns
  for (const key of ['pl', 'returns', 'sales-detail', 'customer-aging']) {
    const j = await call('/api/reports/' + key + '?from=2026-12-01&to=2026-12-31');
    console.log('report', key, j.status, j.data.rows ? j.data.rows.length + ' rows' : j.data.error);
  }
  const pl = (await call('/api/reports/pl?from=2026-12-01&to=2026-12-31')).data;
  console.log('PL summary', JSON.stringify(pl.summary));

  require('fs').writeFileSync('/tmp/sid-ret.txt', sid);
  console.log('API DONE');
})().catch(e => { console.error('FAIL', e); process.exit(1); });
