'use strict';
const { round2 } = require('./db');

const D = (x) => (x ? String(x).slice(0, 10) : '');
const inRange = (date, from, to) => {
  const d = D(date);
  if (from && d < from) return false;
  if (to && d > to) return false;
  return true;
};

function salePaid(s) { return round2((s.payments || []).reduce((a, p) => a + Number(p.amount || 0), 0)); }
function purchasePaid(p) { return round2((p.payments || []).reduce((a, p) => a + Number(p.amount || 0), 0)); }

function saleCost(s) {
  return round2((s.lines || []).reduce((a, l) => a + Number(l.qty || 0) * Number(l.cost || 0), 0));
}

function saleCreditReturned(db, saleId) {
  return round2((db.saleReturns || []).filter(r => r.saleId === saleId && r.refundMethod !== 'cash')
    .reduce((a, r) => a + Number(r.total || 0), 0));
}
function purchaseReturnedTotal(db, purchaseId) {
  return round2((db.purchaseReturns || []).filter(r => r.purchaseId === purchaseId)
    .reduce((a, r) => a + Number(r.total || 0), 0));
}
function saleRemaining(db, s) {
  // credit returns reduce what is still owed; never below zero (an over-return becomes a customer credit)
  return Math.max(0, round2(Number(s.total || 0) - salePaid(s) - saleCreditReturned(db, s.id)));
}
function purchaseRemaining(db, p) {
  return Math.max(0, round2(Number(p.total || 0) - purchasePaid(p) - purchaseReturnedTotal(db, p.id)));
}

function customerBalance(db, id) {
  const c = db.customers.find(x => x.id === id);
  if (!c) return 0;
  let bal = Number(c.openingBalance || 0);
  db.sales.filter(s => s.customerId === id).forEach(s => { bal += Number(s.total || 0) - salePaid(s); });
  db.receipts.filter(r => r.customerId === id).forEach(r => { bal -= Number(r.advance || 0); });
  db.saleReturns.filter(r => r.customerId === id && r.refundMethod === 'credit').forEach(r => { bal -= Number(r.total || 0); });
  return round2(bal);
}

function supplierBalance(db, id) {
  const s = db.suppliers.find(x => x.id === id);
  if (!s) return 0;
  let bal = Number(s.openingBalance || 0);
  db.purchases.filter(p => p.supplierId === id).forEach(p => { bal += Number(p.total || 0) - purchasePaid(p); });
  db.payments.filter(p => p.supplierId === id).forEach(p => { bal -= Number(p.advance || 0); });
  db.purchaseReturns.filter(r => r.supplierId === id).forEach(r => { bal -= Number(r.total || 0); });
  return round2(bal);
}

function variantLabel(p, v) { return v && v.size ? `${p.name} - ${v.size}` : p.name; }
function findProduct(db, pid) { return db.products.find(p => p.id === pid); }
function findVariant(db, pid, vid) {
  const p = findProduct(db, pid);
  if (!p) return null;
  return (p.variants || []).find(v => v.id === vid) || null;
}
function stockOf(db, pid, vid) {
  const p = findProduct(db, pid);
  if (!p) return 0;
  if (p.type === 'service') return null;
  if (vid) { const v = (p.variants || []).find(x => x.id === vid); return v ? Number(v.stock || 0) : 0; }
  return round2((p.variants || []).reduce((a, v) => a + Number(v.stock || 0), 0));
}

function plReport(db, q) {
  const from = q.from, to = q.to;
  const sales = db.sales.filter(s => inRange(s.date, from, to));
  const sRet = db.saleReturns.filter(s => inRange(s.date, from, to));
  const rows = [];
  const rev = round2(sales.reduce((a, s) => a + Number(s.total), 0));
  const ret = round2(sRet.reduce((a, s) => a + Number(s.total), 0));
  const cogs = round2(sales.reduce((a, s) => a + saleCost(s), 0) - sRet.reduce((a, s) => a + Number(s.cost || 0), 0));
  rows.push({ item: 'إجمالي المبيعات', amount: rev });
  rows.push({ item: '(-) مرتجعات المبيعات', amount: -ret });
  rows.push({ item: 'صافي المبيعات', amount: round2(rev - ret), bold: true });
  rows.push({ item: '(-) تكلفة المبيعات', amount: -cogs });
  rows.push({ item: 'إجمالي الربح', amount: round2(rev - ret - cogs), bold: true });
  const expenses = db.expenses.filter(e => inRange(e.date, from, to));
  const otherRev = db.revenues.filter(e => inRange(e.date, from, to));
  const byAcc = {};
  expenses.forEach(e => {
    const acc = db.accounts.find(a => a.id === e.accountId);
    const name = acc ? acc.name : 'غير محدد';
    byAcc[name] = round2((byAcc[name] || 0) + Number(e.amount || 0));
  });
  Object.keys(byAcc).forEach(k => rows.push({ item: 'مصروف: ' + k, amount: -byAcc[k] }));
  const expTotal = round2(expenses.reduce((a, e) => a + Number(e.amount || 0), 0));
  rows.push({ item: 'إجمالي المصروفات', amount: -expTotal, bold: true });
  const byRev = {};
  otherRev.forEach(e => {
    const acc = db.accounts.find(a => a.id === e.accountId);
    const name = acc ? acc.name : 'غير محدد';
    byRev[name] = round2((byRev[name] || 0) + Number(e.amount || 0));
  });
  Object.keys(byRev).forEach(k => rows.push({ item: 'إيراد: ' + k, amount: byRev[k] }));
  const revTotal = round2(otherRev.reduce((a, e) => a + Number(e.amount || 0), 0));
  rows.push({ item: 'إجمالي الإيرادات الأخرى', amount: revTotal, bold: true });
  const net = round2(rev - ret - cogs - expTotal + revTotal);
  rows.push({ item: 'صافي الربح / (الخسارة)', amount: net, bold: true });
  return {
    key: 'pl', title: 'قائمة الأرباح والخسائر',
    columns: [{ title: 'البيان', key: 'item', width: 3 }, { title: 'المبلغ', key: 'amount', width: 1.2, type: 'money' }],
    rows, summary: { revenue: rev, returns: ret, cogs, gross: round2(rev - ret - cogs), expenses: expTotal, otherRevenue: revTotal, net }
  };
}

function salesDetail(db, q) {
  const rows = [];
  db.sales.filter(s => inRange(s.date, q.from, q.to) && (!q.customerId || s.customerId === q.customerId))
    .sort((a, b) => a.date < b.date ? -1 : 1)
    .forEach(s => {
      const c = db.customers.find(x => x.id === s.customerId);
      s.lines.forEach((l, i) => {
        if (q.productId && l.productId !== q.productId) return;
        rows.push({
          date: D(s.date), number: s.number, customer: c ? c.name : '-', item: l.name + (l.size ? ' - ' + l.size : ''),
          qty: l.qty, price: l.price, discount: l.discount || 0, total: round2(l.qty * l.price - (l.discount || 0)),
          cost: round2(l.qty * (l.cost || 0)), profit: round2(l.qty * l.price - (l.discount || 0) - l.qty * (l.cost || 0)),
          invTotal: i === 0 ? s.total : '', paid: i === 0 ? salePaid(s) : ''
        });
      });
    });
  const tot = (k) => round2(rows.reduce((a, r) => a + Number(r[k] || 0), 0));
  return {
    key: 'sales-detail', title: 'تقرير المبيعات التفصيلي',
    columns: [
      { title: 'التاريخ', key: 'date', width: 0.9 }, { title: 'الفاتورة', key: 'number', width: 1.1 },
      { title: 'العميل', key: 'customer', width: 1.6 }, { title: 'الصنف', key: 'item', width: 1.9 },
      { title: 'الكمية', key: 'qty', width: 0.6, type: 'num' }, { title: 'السعر', key: 'price', width: 0.8, type: 'money' },
      { title: 'الخصم', key: 'discount', width: 0.7, type: 'money' }, { title: 'الإجمالي', key: 'total', width: 0.9, type: 'money' },
      { title: 'التكلفة', key: 'cost', width: 0.9, type: 'money' }, { title: 'الربح', key: 'profit', width: 0.9, type: 'money' }
    ],
    rows, totals: { item: 'الإجمالي', qty: tot('qty'), total: tot('total'), cost: tot('cost'), profit: tot('profit'), discount: tot('discount') }
  };
}

function purchasesDetail(db, q) {
  const rows = [];
  db.purchases.filter(p => inRange(p.date, q.from, q.to) && (!q.supplierId || p.supplierId === q.supplierId))
    .sort((a, b) => a.date < b.date ? -1 : 1)
    .forEach(p => {
      const sup = db.suppliers.find(x => x.id === p.supplierId);
      const extra = round2((p.extraCosts || []).reduce((a, e) => a + Number(e.amount || 0), 0));
      p.lines.forEach((l, i) => {
        rows.push({
          date: D(p.date), number: p.number, supplier: sup ? sup.name : '-', item: l.name + (l.size ? ' - ' + l.size : ''),
          qty: l.qty, cost: l.cost, line: round2(l.qty * l.cost),
          extra: i === 0 ? extra : '', invTotal: i === 0 ? p.total : '', paid: i === 0 ? purchasePaid(p) : ''
        });
      });
    });
  const tot = (k) => round2(rows.reduce((a, r) => a + Number(r[k] || 0), 0));
  return {
    key: 'purchases-detail', title: 'تقرير المشتريات التفصيلي',
    columns: [
      { title: 'التاريخ', key: 'date', width: 0.9 }, { title: 'الفاتورة', key: 'number', width: 1.1 },
      { title: 'المورد', key: 'supplier', width: 1.7 }, { title: 'الصنف', key: 'item', width: 2 },
      { title: 'الكمية', key: 'qty', width: 0.6, type: 'num' }, { title: 'سعر الشراء', key: 'cost', width: 0.9, type: 'money' },
      { title: 'إجمالي البند', key: 'line', width: 1, type: 'money' }, { title: 'مصاريف إضافية', key: 'extra', width: 1, type: 'money' }
    ],
    rows, totals: { item: 'الإجمالي', qty: tot('qty'), line: tot('line'), extra: tot('extra') }
  };
}

function stockReport(db, q) {
  const rows = [];
  db.products.forEach(p => {
    if (p.type === 'service') return;
    const vs = (p.variants && p.variants.length) ? p.variants : [{ id: null, size: '-', stock: 0, cost: p.cost, retailPrice: p.retailPrice, wholesalePrice: p.wholesalePrice }];
    vs.forEach(v => {
      const st = Number(v.stock || 0);
      const min = Number(p.minStock || db.settings.lowStockDefault || 0);
      const status = st <= 0 ? 'نافذ' : (st <= min ? 'منخفض' : 'متوفر');
      if (q.status === 'low' && !(st <= min)) return;
      if (q.status === 'out' && st > 0) return;
      rows.push({
        sku: p.sku, item: p.name, size: v.size || '-', qty: st, min,
        cost: Number(v.cost || p.cost || 0), value: round2(st * Number(v.cost || p.cost || 0)),
        retail: Number(v.retailPrice || p.retailPrice || 0), wholesale: Number(v.wholesalePrice || p.wholesalePrice || 0), status
      });
    });
  });
  const tot = (k) => round2(rows.reduce((a, r) => a + Number(r[k] || 0), 0));
  return {
    key: 'stock', title: 'تقرير المخزون الحالي',
    columns: [
      { title: 'الكود', key: 'sku', width: 1 }, { title: 'الصنف', key: 'item', width: 2 }, { title: 'المقاس', key: 'size', width: 0.7 },
      { title: 'الرصيد', key: 'qty', width: 0.7, type: 'num' }, { title: 'حد الطلب', key: 'min', width: 0.7, type: 'num' },
      { title: 'التكلفة', key: 'cost', width: 0.9, type: 'money' }, { title: 'قيمة المخزون', key: 'value', width: 1.1, type: 'money' },
      { title: 'قطاعي', key: 'retail', width: 0.9, type: 'money' }, { title: 'جملة', key: 'wholesale', width: 0.9, type: 'money' },
      { title: 'الحالة', key: 'status', width: 0.8 }
    ],
    rows, totals: { item: 'الإجمالي', qty: tot('qty'), value: tot('value') }
  };
}

function itemMovement(db, q) {
  const rows = [];
  db.movements.filter(m => (!q.productId || m.productId === q.productId) && inRange(m.date, q.from, q.to))
    .sort((a, b) => (a.date + a.id) < (b.date + b.id) ? -1 : 1)
    .forEach(m => {
      const p = findProduct(db, m.productId);
      const v = (p && p.variants || []).find(x => x.id === m.variantId);
      rows.push({
        date: D(m.date), item: p ? p.name : '-', size: (v && v.size) || m.size || '-',
        type: m.typeLabel || m.type, ref: m.ref || '-', in: m.qty > 0 ? m.qty : '', out: m.qty < 0 ? -m.qty : '',
        cost: m.cost || 0, note: m.note || ''
      });
    });
  const tot = (k) => round2(rows.reduce((a, r) => a + Number(r[k] || 0), 0));
  return {
    key: 'item-movement', title: 'حركة الأصناف',
    columns: [
      { title: 'التاريخ', key: 'date', width: 0.9 }, { title: 'الصنف', key: 'item', width: 1.8 }, { title: 'المقاس', key: 'size', width: 0.6 },
      { title: 'نوع الحركة', key: 'type', width: 1.1 }, { title: 'المستند', key: 'ref', width: 1.1 },
      { title: 'وارد', key: 'in', width: 0.6, type: 'num' }, { title: 'صادر', key: 'out', width: 0.6, type: 'num' },
      { title: 'التكلفة', key: 'cost', width: 0.8, type: 'money' }
    ],
    rows, totals: { item: 'الإجمالي', in: tot('in'), out: tot('out') }
  };
}

function customerStatement(db, q) {
  const c = db.customers.find(x => x.id === q.customerId);
  const rows = [];
  let bal = Number(c ? c.openingBalance || 0 : 0);
  if (bal) rows.push({ date: '', doc: 'رصيد افتتاحي', desc: 'رصيد سابق', debit: bal, credit: '', balance: bal });
  const items = [];
  db.sales.filter(s => s.customerId === q.customerId).forEach(s => {
    items.push({ date: s.date, doc: s.number, desc: 'فاتورة مبيعات', debit: Number(s.total) });
    (s.payments || []).forEach(p => items.push({ date: p.date || s.date, doc: s.number, desc: 'دفعة على الفاتورة (' + (p.method || 'نقدي') + ')', credit: Number(p.amount) }));
  });
  db.saleReturns.filter(r => r.customerId === q.customerId).forEach(r => items.push({ date: r.date, doc: r.number, desc: 'مرتجع مبيعات', credit: Number(r.total) }));
  db.receipts.filter(r => r.customerId === q.customerId).forEach(r => { if (Number(r.advance || 0) > 0.01) items.push({ date: r.date, doc: r.number, desc: 'سند قبض - دفعة مقدمة', credit: Number(r.advance) }); });
  items.filter(i => inRange(i.date, q.from, q.to)).sort((a, b) => a.date < b.date ? -1 : 1).forEach(i => {
    bal = round2(bal + Number(i.debit || 0) - Number(i.credit || 0));
    rows.push({ date: D(i.date), doc: i.doc, desc: i.desc, debit: i.debit || '', credit: i.credit || '', balance: bal });
  });
  const tot = (k) => round2(rows.reduce((a, r) => a + Number(r[k] || 0), 0));
  return {
    key: 'customer-statement', title: 'كشف حساب عميل: ' + (c ? c.name : ''),
    meta: [c ? 'الهاتف: ' + (c.phone || '-') : '', c ? 'النوع: ' + (c.priceType === 'wholesale' ? 'جملة' : 'قطاعي') : ''],
    columns: [
      { title: 'التاريخ', key: 'date', width: 0.9 }, { title: 'المستند', key: 'doc', width: 1.1 }, { title: 'البيان', key: 'desc', width: 2.4 },
      { title: 'مدين', key: 'debit', width: 1, type: 'money' }, { title: 'دائن', key: 'credit', width: 1, type: 'money' },
      { title: 'الرصيد', key: 'balance', width: 1.1, type: 'money' }
    ],
    rows, totals: { desc: 'إجمالي الحركة / الرصيد', debit: tot('debit'), credit: tot('credit'), balance: bal }
  };
}

function supplierStatement(db, q) {
  const s = db.suppliers.find(x => x.id === q.supplierId);
  const rows = [];
  let bal = Number(s ? s.openingBalance || 0 : 0);
  if (bal) rows.push({ date: '', doc: 'رصيد افتتاحي', desc: 'رصيد سابق', debit: '', credit: bal, balance: bal });
  const items = [];
  db.purchases.filter(p => p.supplierId === q.supplierId).forEach(p => {
    items.push({ date: p.date, doc: p.number, desc: 'فاتورة مشتريات', credit: Number(p.total) });
    (p.payments || []).forEach(x => items.push({ date: x.date || p.date, doc: p.number, desc: 'دفعة على الفاتورة (' + (x.method || 'نقدي') + ')', debit: Number(x.amount) }));
  });
  db.purchaseReturns.filter(r => r.supplierId === q.supplierId).forEach(r => items.push({ date: r.date, doc: r.number, desc: 'مرتجع مشتريات', debit: Number(r.total) }));
  db.payments.filter(p => p.supplierId === q.supplierId).forEach(p => { if (Number(p.advance || 0) > 0.01) items.push({ date: p.date, doc: p.number, desc: 'سند صرف - دفعة مقدمة', debit: Number(p.advance) }); });
  items.filter(i => inRange(i.date, q.from, q.to)).sort((a, b) => a.date < b.date ? -1 : 1).forEach(i => {
    bal = round2(bal + Number(i.credit || 0) - Number(i.debit || 0));
    rows.push({ date: D(i.date), doc: i.doc, desc: i.desc, debit: i.debit || '', credit: i.credit || '', balance: bal });
  });
  const tot = (k) => round2(rows.reduce((a, r) => a + Number(r[k] || 0), 0));
  return {
    key: 'supplier-statement', title: 'كشف حساب مورد: ' + (s ? s.name : ''),
    meta: [s ? 'الهاتف: ' + (s.phone || '-') : ''],
    columns: [
      { title: 'التاريخ', key: 'date', width: 0.9 }, { title: 'المستند', key: 'doc', width: 1.1 }, { title: 'البيان', key: 'desc', width: 2.4 },
      { title: 'مدين (سداد)', key: 'debit', width: 1, type: 'money' }, { title: 'دائن (علينا)', key: 'credit', width: 1, type: 'money' },
      { title: 'الرصيد', key: 'balance', width: 1.1, type: 'money' }
    ],
    rows, totals: { desc: 'إجمالي الحركة / الرصيد', debit: tot('debit'), credit: tot('credit'), balance: bal }
  };
}

function agingReport(db, q, side) {
  const rows = [];
  const today = new Date();
  if (side === 'customer') {
    db.customers.forEach(c => {
      let b = Number(c.openingBalance || 0);
      const details = [];
      db.sales.filter(s => s.customerId === c.id).forEach(s => {
        const rem = round2(Number(s.total) - salePaid(s));
        if (rem > 0.01) { b += rem; details.push({ date: s.date, amount: rem }); }
      });
      db.saleReturns.filter(r => r.customerId === c.id && r.refundMethod === 'credit').forEach(r => { b -= Number(r.total); });
      db.receipts.filter(r => r.customerId === c.id).forEach(r => { b -= Number(r.advance || 0); });
      if (Math.abs(b) < 0.01) return;
      const oldest = details.length ? details.reduce((a, d) => d.date < a ? d.date : a, details[0].date) : '';
      const days = oldest ? Math.floor((today - new Date(oldest)) / 86400000) : 0;
      rows.push({ name: c.name, phone: c.phone || '', balance: round2(b), oldest, days, bucket: days <= 30 ? '0-30' : days <= 60 ? '31-60' : days <= 90 ? '61-90' : 'أكثر من 90' });
    });
  } else {
    db.suppliers.forEach(s => {
      let b = Number(s.openingBalance || 0);
      db.purchases.filter(p => p.supplierId === s.id).forEach(p => { const rem = round2(Number(p.total) - purchasePaid(p)); if (rem > 0.01) b += rem; });
      db.purchaseReturns.filter(r => r.supplierId === s.id).forEach(r => { b -= Number(r.total); });
      db.payments.filter(p => p.supplierId === s.id).forEach(p => { b -= Number(p.advance || 0); });
      if (Math.abs(b) < 0.01) return;
      rows.push({ name: s.name, phone: s.phone || '', balance: round2(b), oldest: '', days: '', bucket: '-' });
    });
  }
  const tot = round2(rows.reduce((a, r) => a + Number(r.balance || 0), 0));
  return {
    key: side === 'customer' ? 'customer-aging' : 'supplier-aging',
    title: side === 'customer' ? 'أعمار الديون - العملاء' : 'أرصدة الموردين',
    columns: side === 'customer' ? [
      { title: 'العميل', key: 'name', width: 2.2 }, { title: 'الهاتف', key: 'phone', width: 1.2 },
      { title: 'الرصيد المستحق', key: 'balance', width: 1.2, type: 'money' }, { title: 'أقدم فاتورة', key: 'oldest', width: 1 },
      { title: 'عدد الأيام', key: 'days', width: 0.8, type: 'num' }, { title: 'الفئة', key: 'bucket', width: 0.9 }
    ] : [
      { title: 'المورد', key: 'name', width: 2.2 }, { title: 'الهاتف', key: 'phone', width: 1.2 },
      { title: 'الرصيد المستحق', key: 'balance', width: 1.2, type: 'money' }
    ],
    rows, totals: { name: 'الإجمالي', balance: tot }
  };
}

function expensesReport(db, q, kind) {
  const list = (kind === 'expense' ? db.expenses : db.revenues).filter(e => inRange(e.date, q.from, q.to));
  const rows = list.sort((a, b) => a.date < b.date ? -1 : 1).map(e => {
    const acc = db.accounts.find(a => a.id === e.accountId);
    return { date: D(e.date), number: e.number, account: acc ? acc.name : '-', party: e.beneficiary || e.source || '-', method: e.method || 'نقدي', amount: Number(e.amount), notes: e.notes || '' };
  });
  const tot = round2(rows.reduce((a, r) => a + r.amount, 0));
  return {
    key: kind === 'expense' ? 'expenses' : 'revenues',
    title: kind === 'expense' ? 'تقرير المصروفات' : 'تقرير الإيرادات',
    columns: [
      { title: 'التاريخ', key: 'date', width: 0.9 }, { title: 'المستند', key: 'number', width: 1.1 },
      { title: 'الحساب', key: 'account', width: 1.7 }, { title: 'الجهة', key: 'party', width: 1.7 },
      { title: 'طريقة الدفع', key: 'method', width: 0.9 }, { title: 'المبلغ', key: 'amount', width: 1, type: 'money' },
      { title: 'ملاحظات', key: 'notes', width: 1.5 }
    ],
    rows, totals: { account: 'الإجمالي', amount: tot }
  };
}

function returnsReport(db, q) {
  const rows = [];
  db.saleReturns.filter(r => inRange(r.date, q.from, q.to)).forEach(r => {
    const c = db.customers.find(x => x.id === r.customerId);
    r.lines.forEach((l, i) => rows.push({
      date: D(r.date), number: r.number, type: 'مرتجع مبيعات', party: c ? c.name : '-',
      item: l.name + (l.size ? ' - ' + l.size : ''), qty: l.qty, amount: round2(l.qty * l.price),
      method: i === 0 ? (r.refundMethod === 'cash' ? 'نقدي' : 'على الحساب') : ''
    }));
  });
  db.purchaseReturns.filter(r => inRange(r.date, q.from, q.to)).forEach(r => {
    const s = db.suppliers.find(x => x.id === r.supplierId);
    r.lines.forEach((l, i) => rows.push({
      date: D(r.date), number: r.number, type: 'مرتجع مشتريات', party: s ? s.name : '-',
      item: l.name + (l.size ? ' - ' + l.size : ''), qty: l.qty, amount: round2(l.qty * l.cost),
      method: i === 0 ? 'خصم من الحساب' : ''
    }));
  });
  const tot = (k) => round2(rows.reduce((a, r) => a + Number(r[k] || 0), 0));
  return {
    key: 'returns', title: 'تقرير المرتجعات',
    columns: [
      { title: 'التاريخ', key: 'date', width: 0.9 }, { title: 'المستند', key: 'number', width: 1.1 }, { title: 'النوع', key: 'type', width: 1.1 },
      { title: 'العميل / المورد', key: 'party', width: 1.7 }, { title: 'الصنف', key: 'item', width: 1.9 },
      { title: 'الكمية', key: 'qty', width: 0.6, type: 'num' }, { title: 'القيمة', key: 'amount', width: 1, type: 'money' },
      { title: 'طريقة التسوية', key: 'method', width: 1 }
    ],
    rows, totals: { item: 'الإجمالي', qty: tot('qty'), amount: tot('amount') }
  };
}

function topProducts(db, q) {
  const map = {};
  db.sales.filter(s => inRange(s.date, q.from, q.to)).forEach(s => {
    s.lines.forEach(l => {
      const k = l.productId + '|' + (l.variantId || '');
      if (!map[k]) map[k] = { item: l.name + (l.size ? ' - ' + l.size : ''), qty: 0, sales: 0, cost: 0, profit: 0 };
      map[k].qty += Number(l.qty || 0);
      map[k].sales += Number(l.qty) * Number(l.price) - Number(l.discount || 0);
      map[k].cost += Number(l.qty) * Number(l.cost || 0);
      map[k].profit = map[k].sales - map[k].cost;
    });
  });
  const rows = Object.values(map).sort((a, b) => b.sales - a.sales).map(r => ({
    item: r.item, qty: round2(r.qty), sales: round2(r.sales), cost: round2(r.cost), profit: round2(r.profit),
    margin: r.sales ? round2(r.profit / r.sales * 100) + '%' : '0%'
  }));
  const tot = (k) => round2(rows.reduce((a, r) => a + Number(r[k] || 0), 0));
  return {
    key: 'top-products', title: 'الأصناف الأكثر مبيعاً وربحية',
    columns: [
      { title: 'الصنف', key: 'item', width: 2.4 }, { title: 'الكمية المباعة', key: 'qty', width: 1, type: 'num' },
      { title: 'المبيعات', key: 'sales', width: 1.2, type: 'money' }, { title: 'التكلفة', key: 'cost', width: 1.1, type: 'money' },
      { title: 'الربح', key: 'profit', width: 1.1, type: 'money' }, { title: 'نسبة الربح', key: 'margin', width: 0.9 }
    ],
    rows, totals: { item: 'الإجمالي', qty: tot('qty'), sales: tot('sales'), cost: tot('cost'), profit: tot('profit') }
  };
}

function vatReport(db, q) {
  const rate = Number(db.settings.vatRate || 0);
  const rows = [];
  db.sales.filter(s => inRange(s.date, q.from, q.to)).forEach(s => {
    const c = db.customers.find(x => x.id === s.customerId);
    const vat = round2(Number(s.total) - Number(s.total) / (1 + rate / 100));
    rows.push({ date: D(s.date), number: s.number, type: 'مبيعات', party: c ? c.name : '-', base: round2(Number(s.total) - vat), vat, total: Number(s.total) });
  });
  db.purchases.filter(p => inRange(p.date, q.from, q.to)).forEach(p => {
    const sup = db.suppliers.find(x => x.id === p.supplierId);
    const vat = round2(Number(p.total) - Number(p.total) / (1 + rate / 100));
    rows.push({ date: D(p.date), number: p.number, type: 'مشتريات', party: sup ? sup.name : '-', base: round2(Number(p.total) - vat), vat: -vat, total: -Number(p.total) });
  });
  const tot = (k) => round2(rows.reduce((a, r) => a + Number(r[k] || 0), 0));
  return {
    key: 'vat', title: 'تقرير ضريبة القيمة المضافة (' + rate + '%)',
    columns: [
      { title: 'التاريخ', key: 'date', width: 0.9 }, { title: 'المستند', key: 'number', width: 1.1 }, { title: 'النوع', key: 'type', width: 0.8 },
      { title: 'الجهة', key: 'party', width: 1.8 }, { title: 'الوعاء', key: 'base', width: 1.1, type: 'money' },
      { title: 'الضريبة', key: 'vat', width: 1, type: 'money' }, { title: 'الإجمالي', key: 'total', width: 1.1, type: 'money' }
    ],
    rows, totals: { party: 'الإجمالي', base: tot('base'), vat: tot('vat'), total: tot('total') }
  };
}

function journalReport(db, q) {
  const rows = [];
  const push = (date, number, type, desc, debit, credit, party) => {
    if (!inRange(date, q.from, q.to)) return;
    rows.push({ date: D(date), number, type, desc, party: party || '', debit: round2(debit || 0), credit: round2(credit || 0) });
  };
  db.sales.forEach(s => { const c = db.customers.find(x => x.id === s.customerId); push(s.date, s.number, 'مبيعات', 'فاتورة مبيعات', s.total, 0, c && c.name); (s.payments || []).forEach(p => push(p.date || s.date, s.number, 'تحصيل', 'دفعة على فاتورة', 0, p.amount, c && c.name)); });
  db.purchases.forEach(p => { const s2 = db.suppliers.find(x => x.id === p.supplierId); push(p.date, p.number, 'مشتريات', 'فاتورة مشتريات', 0, p.total, s2 && s2.name); (p.payments || []).forEach(x => push(x.date || p.date, p.number, 'سداد', 'دفعة لمورد', x.amount, 0, s2 && s2.name)); });
  db.saleReturns.forEach(r => { const c = db.customers.find(x => x.id === r.customerId); push(r.date, r.number, 'مرتجع مبيعات', 'مرتجع', 0, r.total, c && c.name); });
  db.purchaseReturns.forEach(r => { const s2 = db.suppliers.find(x => x.id === r.supplierId); push(r.date, r.number, 'مرتجع مشتريات', 'مرتجع', r.total, 0, s2 && s2.name); });
  db.expenses.forEach(e => { const a = db.accounts.find(x => x.id === e.accountId); push(e.date, e.number, 'مصروف', a ? a.name : '', e.amount, 0, e.beneficiary); });
  db.revenues.forEach(e => { const a = db.accounts.find(x => x.id === e.accountId); push(e.date, e.number, 'إيراد', a ? a.name : '', 0, e.amount, e.source); });
  db.receipts.forEach(r => { const c = db.customers.find(x => x.id === r.customerId); push(r.date, r.number, 'سند قبض', 'تحصيل من عميل', 0, r.amount, c && c.name); });
  db.payments.forEach(p => { const s2 = db.suppliers.find(x => x.id === p.supplierId); push(p.date, p.number, 'سند صرف', 'سداد لمورد', p.amount, 0, s2 && s2.name); });
  rows.sort((a, b) => a.date < b.date ? -1 : 1);
  const tot = (k) => round2(rows.reduce((a, r) => a + Number(r[k] || 0), 0));
  return {
    key: 'journal', title: 'دفتر اليومية (كل الحركات)',
    columns: [
      { title: 'التاريخ', key: 'date', width: 0.9 }, { title: 'المستند', key: 'number', width: 1.1 }, { title: 'النوع', key: 'type', width: 0.9 },
      { title: 'البيان', key: 'desc', width: 1.6 }, { title: 'الجهة', key: 'party', width: 1.5 },
      { title: 'مدين', key: 'debit', width: 1, type: 'money' }, { title: 'دائن', key: 'credit', width: 1, type: 'money' }
    ],
    rows, totals: { desc: 'الإجمالي', debit: tot('debit'), credit: tot('credit') }
  };
}

function dashboard(db) {
  const today = new Date().toISOString().slice(0, 10);
  const monthStart = today.slice(0, 8) + '01';
  const salesToday = db.sales.filter(s => D(s.date) === today);
  const salesMonth = db.sales.filter(s => inRange(s.date, monthStart, today));
  const purchasesMonth = db.purchases.filter(p => inRange(p.date, monthStart, today));
  const expMonth = db.expenses.filter(e => inRange(e.date, monthStart, today));
  const revMonth = db.revenues.filter(e => inRange(e.date, monthStart, today));
  const cogs = round2(salesMonth.reduce((a, s) => a + saleCost(s), 0));
  const salesTotal = round2(salesMonth.reduce((a, s) => a + Number(s.total), 0));
  const expTotal = round2(expMonth.reduce((a, e) => a + Number(e.amount), 0));
  const revTotal = round2(revMonth.reduce((a, e) => a + Number(e.amount), 0));
  const lowStock = [];
  db.products.forEach(p => {
    if (p.type === 'service') return;
    (p.variants || []).forEach(v => {
      const min = Number(p.minStock || db.settings.lowStockDefault || 0);
      if (Number(v.stock) <= min) lowStock.push({ product: p.name, size: v.size, stock: Number(v.stock), min, state: Number(v.stock) <= 0 ? 'out' : 'low' });
    });
  });
  const custDebt = round2(db.customers.reduce((a, c) => a + customerBalance(db, c.id), 0));
  const supDebt = round2(db.suppliers.reduce((a, s) => a + supplierBalance(db, s.id), 0));
  const stockValue = round2(db.products.filter(p => p.type !== 'service').reduce((a, p) => a + (p.variants || []).reduce((x, v) => x + Number(v.stock || 0) * Number(v.cost || 0), 0), 0));
  const recent = db.sales.slice().sort((a, b) => a.date < b.date ? 1 : -1).slice(0, 6).map(s => {
    const c = db.customers.find(x => x.id === s.customerId);
    return { id: s.id, number: s.number, date: D(s.date), customer: c ? c.name : '-', total: s.total, paid: salePaid(s), remaining: round2(s.total - salePaid(s)) };
  });
  const top = topProducts(db, { from: monthStart, to: today }).rows.slice(0, 5);
  const chart = [];
  for (let i = 13; i >= 0; i--) {
    const d = new Date(); d.setDate(d.getDate() - i);
    const key = d.toISOString().slice(0, 10);
    const tot = round2(db.sales.filter(s => D(s.date) === key).reduce((a, s) => a + Number(s.total), 0));
    chart.push({ date: key, total: tot });
  }
  return {
    salesToday: round2(salesToday.reduce((a, s) => a + Number(s.total), 0)),
    salesTodayCount: salesToday.length,
    salesMonth: salesTotal, purchasesMonth: round2(purchasesMonth.reduce((a, p) => a + Number(p.total), 0)),
    expensesMonth: expTotal, otherRevenueMonth: revTotal,
    grossProfit: round2(salesTotal - cogs), netProfit: round2(salesTotal - cogs - expTotal + revTotal),
    customers: db.customers.length, suppliers: db.suppliers.length, products: db.products.length,
    custDebt, supDebt, stockValue, lowStock: lowStock.slice(0, 8), lowStockCount: lowStock.length,
    recent, top, chart,
    cashIn: round2(db.sales.reduce((a, s) => a + salePaid(s), 0) + db.receipts.reduce((a, r) => a + Number(r.amount), 0)),
    cashOut: round2(db.purchases.reduce((a, p) => a + purchasePaid(p), 0) + db.payments.reduce((a, p) => a + Number(p.amount), 0) + expTotal)
  };
}

const REPORTS = {
  'pl': plReport,
  'sales-detail': salesDetail,
  'purchases-detail': purchasesDetail,
  'stock': stockReport,
  'item-movement': itemMovement,
  'customer-statement': customerStatement,
  'supplier-statement': supplierStatement,
  'customer-aging': (db, q) => agingReport(db, q, 'customer'),
  'supplier-aging': (db, q) => agingReport(db, q, 'supplier'),
  'expenses': (db, q) => expensesReport(db, q, 'expense'),
  'revenues': (db, q) => expensesReport(db, q, 'revenue'),
  'returns': returnsReport,
  'top-products': topProducts,
  'vat': vatReport,
  'journal': journalReport
};

module.exports = { REPORTS, dashboard, customerBalance, supplierBalance, salePaid, purchasePaid, stockOf, saleCost, inRange, saleCreditReturned, purchaseReturnedTotal, saleRemaining, purchaseRemaining };
