'use strict';
const express = require('express');
const path = require('path');
const crypto = require('crypto');
const fs = require('fs');
const dbm = require('./lib/db');
const { REPORTS, dashboard, customerBalance, supplierBalance, salePaid, purchasePaid, saleRemaining, purchaseRemaining, saleCreditReturned, purchaseReturnedTotal } = require('./lib/reports');
const excel = require('./lib/excel');
const pdf = require('./lib/pdf');

const app = express();
const PORT = process.env.PORT || 3000;
const HOST = process.env.HOST || '0.0.0.0';

app.use(express.json({ limit: '30mb' }));
app.use(express.static(path.join(__dirname, 'public')));

const sessions = new Map();

function parseCookies(req) {
  const h = req.headers.cookie || '';
  const out = {};
  h.split(';').forEach(p => { const i = p.indexOf('='); if (i > 0) out[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim()); });
  return out;
}

function currentUser(req) {
  const sid = parseCookies(req).sid;
  if (!sid) return null;
  const s = sessions.get(sid);
  if (!s) return null;
  const db = dbm.doc;
  const u = db.users.find(x => x.id === s.userId);
  if (!u || !u.active) return null;
  return u;
}

function auth(req, res, next) {
  const u = currentUser(req);
  if (!u) return res.status(401).json({ error: 'يجب تسجيل الدخول' });
  req.user = u;
  next();
}

const ROLE_PERMS = {
  admin: ['*'],
  manager: ['read', 'write', 'delete', 'settings', 'reports', 'docs'],
  accountant: ['read', 'write', 'reports', 'docs', 'payments']
};

function can(user, perm) {
  const p = ROLE_PERMS[user.role] || [];
  return p.includes('*') || p.includes(perm);
}

function guard(perm) {
  return (req, res, next) => {
    if (!can(req.user, perm)) return res.status(403).json({ error: 'لا تملك صلاحية لهذا الإجراء (' + req.user.role + ')' });
    next();
  };
}

function audit(req, action, detail) {
  const db = dbm.doc;
  db.audit.unshift({ id: dbm.newId(), ts: new Date().toISOString(), user: req.user ? req.user.name : '-', action, detail: detail || '' });
  if (db.audit.length > 800) db.audit.length = 800;
}

// ---------- helpers ----------
function moveStock(db, o) {
  const p = db.products.find(x => x.id === o.productId);
  if (!p || p.type === 'service') return;
  const v = (p.variants || []).find(x => x.id === o.variantId);
  if (v) v.stock = dbm.round2(Number(v.stock || 0) + Number(o.qty));
  db.movements.push({
    id: dbm.newId(), date: o.date, productId: o.productId, variantId: o.variantId || null,
    size: v ? v.size : o.size || '', qty: dbm.round2(o.qty), cost: dbm.round2(o.cost || 0),
    type: o.type, typeLabel: o.typeLabel, ref: o.ref || '', note: o.note || ''
  });
}

function returnedQtyForSaleLine(db, saleId, index, line) {
  let q = 0;
  db.saleReturns.filter(r => r.saleId === saleId).forEach(r => (r.lines || []).forEach(l => {
    if (l.lineIndex != null) { if (Number(l.lineIndex) === Number(index)) q += Number(l.qty || 0); }
    else if (line && l.productId === line.productId && (l.variantId || null) === (line.variantId || null) && l.name === line.name) q += Number(l.qty || 0);
  }));
  return dbm.round2(q);
}

function returnedQtyForPurchaseLine(db, purchaseId, index, line) {
  let q = 0;
  db.purchaseReturns.filter(r => r.purchaseId === purchaseId).forEach(r => (r.lines || []).forEach(l => {
    if (l.lineIndex != null) { if (Number(l.lineIndex) === Number(index)) q += Number(l.qty || 0); }
    else if (line && l.productId === line.productId && (l.variantId || null) === (line.variantId || null) && l.name === line.name) q += Number(l.qty || 0);
  }));
  return dbm.round2(q);
}

function lineFrom(db, l) {
  const p = db.products.find(x => x.id === l.productId);
  const v = p ? (p.variants || []).find(x => x.id === l.variantId) : null;
  return {
    productId: l.productId || null,
    variantId: l.variantId || null,
    name: l.name || (p ? p.name : 'بند يدوي'),
    size: l.size != null && l.size !== '' ? l.size : (v ? v.size : ''),
    qty: Number(l.qty) || 0,
    price: dbm.round2(l.price || 0),
    cost: dbm.round2(l.cost != null ? l.cost : (v ? (v.cost || p.cost) : 0)),
    discount: dbm.round2(l.discount || 0)
  };
}

function computeTotals(db, lines, extraDiscount, extraCosts) {
  const sub = dbm.round2(lines.reduce((a, l) => a + l.qty * l.price - l.discount, 0));
  const disc = dbm.round2(extraDiscount || 0);
  const extras = dbm.round2((extraCosts || []).reduce((a, e) => a + Number(e.amount || 0), 0));
  const vatRate = Number(db.settings.vatRate || 0);
  const base = dbm.round2(sub - disc);
  const vat = dbm.round2(base * vatRate / 100);
  return { sub, disc, extras, vat, total: dbm.round2(base + vat + extras) };
}

// ---------- auth ----------
app.post('/api/login', async (req, res) => {
  const db = await dbm.load();
  const { username, password } = req.body || {};
  const u = db.users.find(x => String(x.username).toLowerCase() === String(username || '').toLowerCase().trim());
  if (!u || !dbm.checkPassword(u, password)) return res.status(401).json({ error: 'اسم المستخدم أو كلمة المرور غير صحيحة' });
  if (!u.active) return res.status(403).json({ error: 'هذا المستخدم موقوف' });
  const sid = crypto.randomBytes(24).toString('hex');
  sessions.set(sid, { userId: u.id, at: Date.now() });
  res.setHeader('Set-Cookie', `sid=${sid}; Path=/; HttpOnly; SameSite=Lax; Max-Age=604800`);
  res.json({ user: { id: u.id, name: u.name, username: u.username, role: u.role } });
});

app.post('/api/logout', (req, res) => {
  const sid = parseCookies(req).sid;
  if (sid) sessions.delete(sid);
  res.setHeader('Set-Cookie', 'sid=; Path=/; Max-Age=0');
  res.json({ ok: true });
});

app.get('/api/me', (req, res) => {
  const u = currentUser(req);
  if (!u) return res.status(401).json({ error: 'no session' });
  res.json({ user: { id: u.id, name: u.name, username: u.username, role: u.role } });
});

// ---------- bootstrap ----------
app.get('/api/bootstrap', auth, async (req, res) => {
  const db = dbm.doc;
  const isAdmin = req.user.role === 'admin';
  const users = isAdmin ? db.users.map(u => ({ id: u.id, name: u.name, username: u.username, role: u.role, active: u.active, createdAt: u.createdAt })) : [];
  res.json({
    user: { id: req.user.id, name: req.user.name, username: req.user.username, role: req.user.role },
    perms: ROLE_PERMS[req.user.role] || [],
    settings: db.settings,
    users,
    accounts: db.accounts,
    products: db.products,
    customers: db.customers.map(c => Object.assign({}, c, { balance: customerBalance(db, c.id) })),
    suppliers: db.suppliers.map(s => Object.assign({}, s, { balance: supplierBalance(db, s.id) })),
    sales: db.sales.map(s => Object.assign({}, s, { paid: salePaid(s), remaining: saleRemaining(db, s), returnedCredit: saleCreditReturned(db, s.id) })).sort((a, b) => (a.date < b.date ? 1 : -1)),
    purchases: db.purchases.map(p => Object.assign({}, p, { paid: purchasePaid(p), remaining: purchaseRemaining(db, p), returnedTotal: purchaseReturnedTotal(db, p.id) })).sort((a, b) => (a.date < b.date ? 1 : -1)),
    saleReturns: db.saleReturns.slice().reverse(),
    purchaseReturns: db.purchaseReturns.slice().reverse(),
    receipts: db.receipts.slice().reverse(),
    payments: db.payments.slice().reverse(),
    expenses: db.expenses.slice().reverse(),
    revenues: db.revenues.slice().reverse(),
    audit: isAdmin ? db.audit.slice(0, 100) : []
  });
});

app.get('/api/dashboard', auth, async (req, res) => {
  res.json(dashboard(dbm.doc));
});

// ---------- products ----------
app.post('/api/products', auth, guard('write'), async (req, res) => {
  const db = dbm.doc;
  const b = req.body || {};
  const p = {
    id: dbm.newId(), name: b.name || 'صنف جديد', sku: b.sku || '', type: b.type === 'service' ? 'service' : 'product',
    unit: b.unit || 'قطعة', category: b.category || '', cost: dbm.round2(b.cost || 0),
    retailPrice: dbm.round2(b.retailPrice || 0), wholesalePrice: dbm.round2(b.wholesalePrice || 0),
    minStock: Number(b.minStock || 0), active: b.active !== false, notes: b.notes || '', createdAt: new Date().toISOString(),
    variants: (b.variants || []).map(v => ({
      id: v.id || dbm.newId(), size: v.size || '', cost: dbm.round2(v.cost || b.cost || 0),
      retailPrice: dbm.round2(v.retailPrice != null ? v.retailPrice : b.retailPrice || 0),
      wholesalePrice: dbm.round2(v.wholesalePrice != null ? v.wholesalePrice : b.wholesalePrice || 0),
      stock: Number(v.stock || 0)
    }))
  };
  if (p.type === 'product' && !p.variants.length) p.variants.push({ id: dbm.newId(), size: '', cost: p.cost, retailPrice: p.retailPrice, wholesalePrice: p.wholesalePrice, stock: 0 });
  db.products.push(p);
  if (p.type === 'product') p.variants.forEach(v => { if (Number(v.stock)) moveStock(db, { productId: p.id, variantId: v.id, qty: Number(v.stock), cost: v.cost, date: new Date().toISOString().slice(0, 10), type: 'open', typeLabel: 'رصيد افتتاحي', ref: p.sku, note: 'إضافة صنف' }); });
  audit(req, 'إضافة صنف', p.name);
  dbm.save();
  res.json(p);
});

app.put('/api/products/:id', auth, guard('write'), async (req, res) => {
  const db = dbm.doc;
  const p = db.products.find(x => x.id === req.params.id);
  if (!p) return res.status(404).json({ error: 'الصنف غير موجود' });
  const b = req.body || {};
  const oldStock = {};
  (p.variants || []).forEach(v => { oldStock[v.id] = Number(v.stock || 0); });
  Object.assign(p, {
    name: b.name != null ? b.name : p.name, sku: b.sku != null ? b.sku : p.sku,
    type: b.type || p.type, unit: b.unit || p.unit, category: b.category != null ? b.category : p.category,
    cost: dbm.round2(b.cost != null ? b.cost : p.cost), retailPrice: dbm.round2(b.retailPrice != null ? b.retailPrice : p.retailPrice),
    wholesalePrice: dbm.round2(b.wholesalePrice != null ? b.wholesalePrice : p.wholesalePrice),
    minStock: b.minStock != null ? Number(b.minStock) : p.minStock, active: b.active !== undefined ? !!b.active : p.active,
    notes: b.notes != null ? b.notes : p.notes
  });
  if (b.variants) {
    const today = new Date().toISOString().slice(0, 10);
    const keep = [];
    b.variants.forEach(v => {
      const existing = (p.variants || []).find(x => x.id === v.id);
      const nv = {
        id: v.id || dbm.newId(), size: v.size || '', cost: dbm.round2(v.cost || 0),
        retailPrice: dbm.round2(v.retailPrice || 0), wholesalePrice: dbm.round2(v.wholesalePrice || 0),
        stock: existing ? existing.stock : 0
      };
      if (v.stock != null && Number(v.stock) !== Number(nv.stock)) {
        const diff = Number(v.stock) - Number(nv.stock);
        nv.stock = Number(v.stock);
        moveStock(db, { productId: p.id, variantId: nv.id, qty: diff, cost: nv.cost, date: today, type: 'adjust', typeLabel: 'تسوية مخزون', ref: p.sku, note: 'تعديل يدوي' });
      }
      keep.push(nv);
    });
    p.variants = keep;
  }
  audit(req, 'تعديل صنف', p.name);
  dbm.save();
  res.json(p);
});

app.delete('/api/products/:id', auth, guard('delete'), async (req, res) => {
  const db = dbm.doc;
  const i = db.products.findIndex(x => x.id === req.params.id);
  if (i < 0) return res.status(404).json({ error: 'الصنف غير موجود' });
  const used = db.sales.some(s => s.lines.some(l => l.productId === req.params.id));
  if (used) { db.products[i].active = false; dbm.save(); return res.json({ ok: true, deactivated: true }); }
  const [p] = db.products.splice(i, 1);
  audit(req, 'حذف صنف', p.name);
  dbm.save();
  res.json({ ok: true });
});

// ---------- customers / suppliers / accounts ----------
function simpleCrud(collection, label, extra) {
  app.post('/api/' + collection, auth, guard('write'), async (req, res) => {
    const db = dbm.doc;
    const b = req.body || {};
    const item = Object.assign({ id: dbm.newId(), createdAt: new Date().toISOString() }, extra ? extra(b, db) : {}, b);
    delete item.balance;
    db[collection].push(item);
    audit(req, 'إضافة ' + label, item.name);
    dbm.save();
    res.json(item);
  });
  app.put('/api/' + collection + '/:id', auth, guard('write'), async (req, res) => {
    const db = dbm.doc;
    const it = db[collection].find(x => x.id === req.params.id);
    if (!it) return res.status(404).json({ error: 'غير موجود' });
    const b = Object.assign({}, req.body);
    delete b.balance; delete b.id;
    Object.assign(it, b);
    audit(req, 'تعديل ' + label, it.name);
    dbm.save();
    res.json(it);
  });
  app.delete('/api/' + collection + '/:id', auth, guard('delete'), async (req, res) => {
    const db = dbm.doc;
    const i = db[collection].findIndex(x => x.id === req.params.id);
    if (i < 0) return res.status(404).json({ error: 'غير موجود' });
    const [it] = db[collection].splice(i, 1);
    audit(req, 'حذف ' + label, it.name);
    dbm.save();
    res.json({ ok: true });
  });
}

simpleCrud('customers', 'عميل', (b, db) => ({ code: b.code || 'C-' + String(db.customers.length + 1).padStart(3, '0'), priceType: b.priceType || 'retail', openingBalance: dbm.round2(b.openingBalance || 0), active: b.active !== false }));
simpleCrud('suppliers', 'مورد', (b, db) => ({ code: b.code || 'S-' + String(db.suppliers.length + 1).padStart(3, '0'), openingBalance: dbm.round2(b.openingBalance || 0), active: b.active !== false }));
simpleCrud('accounts', 'حساب', (b) => ({ code: b.code || '', type: b.type || 'expense', active: true }));

// ---------- sales ----------
app.post('/api/sales', auth, guard('write'), async (req, res) => {
  const db = dbm.doc;
  const b = req.body || {};
  if (!b.customerId) return res.status(400).json({ error: 'اختر العميل أولاً' });
  if (!Array.isArray(b.lines) || !b.lines.length) return res.status(400).json({ error: 'أضف صنفاً واحداً على الأقل' });
  const lines = b.lines.map(l => lineFrom(db, l));
  for (const l of lines) {
    if (!l.productId) continue;
    const p = db.products.find(x => x.id === l.productId);
    if (!p || p.type === 'service') continue;
    const v = (p.variants || []).find(x => x.id === l.variantId);
    if (v && !db.settings.allowNegativeStock && Number(v.stock) < l.qty) {
      return res.status(400).json({ error: `الرصيد غير كافٍ: ${p.name} ${v.size || ''} متاح ${v.stock}` });
    }
  }
  const t = computeTotals(db, lines, b.discountTotal, []);
  const date = b.date || new Date().toISOString().slice(0, 10);
  const sale = {
    id: dbm.newId(), number: dbm.nextNumber('sale'), date, customerId: b.customerId,
    priceType: b.priceType || 'retail', lines, sub: t.sub, discountTotal: t.disc, vat: t.vat, total: t.total,
    notes: b.notes || '', payments: [], createdBy: req.user.name, createdAt: new Date().toISOString()
  };
  if (b.payment && Number(b.payment.amount) > 0) {
    sale.payments.push({ id: dbm.newId(), date, amount: dbm.round2(Math.min(Number(b.payment.amount), t.total)), method: b.payment.method || 'نقدي', note: 'دفعة مع الفاتورة' });
  }
  lines.forEach(l => { if (l.productId) moveStock(db, { productId: l.productId, variantId: l.variantId, qty: -l.qty, cost: l.cost, date, type: 'sale', typeLabel: 'بيع', ref: sale.number }); });
  db.sales.push(sale);
  audit(req, 'فاتورة مبيعات', sale.number + ' - ' + sale.total);
  dbm.save();
  res.json(Object.assign({}, sale, { paid: salePaid(sale), remaining: saleRemaining(db, sale) }));
});

app.put('/api/sales/:id', auth, guard('write'), async (req, res) => {
  const db = dbm.doc;
  const s = db.sales.find(x => x.id === req.params.id);
  if (!s) return res.status(404).json({ error: 'الفاتورة غير موجودة' });
  const b = req.body || {};
  if (b.lines) {
    s.lines.forEach(l => { if (l.productId) moveStock(db, { productId: l.productId, variantId: l.variantId, qty: l.qty, cost: l.cost, date: s.date, type: 'sale_edit', typeLabel: 'تعديل فاتورة (إرجاع)', ref: s.number }); });
    const lines = b.lines.map(l => lineFrom(db, l));
    const t = computeTotals(db, lines, b.discountTotal, []);
    s.lines = lines; s.sub = t.sub; s.discountTotal = t.disc; s.vat = t.vat; s.total = t.total;
    if (b.customerId) s.customerId = b.customerId;
    if (b.priceType) s.priceType = b.priceType;
    lines.forEach(l => { if (l.productId) moveStock(db, { productId: l.productId, variantId: l.variantId, qty: -l.qty, cost: l.cost, date: s.date, type: 'sale_edit', typeLabel: 'تعديل فاتورة', ref: s.number }); });
  }
  if (b.date) s.date = b.date;
  if (b.notes != null) s.notes = b.notes;
  audit(req, 'تعديل فاتورة مبيعات', s.number);
  dbm.save();
  res.json(Object.assign({}, s, { paid: salePaid(s), remaining: saleRemaining(db, s) }));
});

app.delete('/api/sales/:id', auth, guard('delete'), async (req, res) => {
  const db = dbm.doc;
  const i = db.sales.findIndex(x => x.id === req.params.id);
  if (i < 0) return res.status(404).json({ error: 'الفاتورة غير موجودة' });
  const s = db.sales[i];
  s.lines.forEach(l => { if (l.productId) moveStock(db, { productId: l.productId, variantId: l.variantId, qty: l.qty, cost: l.cost, date: s.date, type: 'sale_del', typeLabel: 'حذف فاتورة', ref: s.number }); });
  db.sales.splice(i, 1);
  audit(req, 'حذف فاتورة مبيعات', s.number);
  dbm.save();
  res.json({ ok: true });
});

app.post('/api/sales/:id/payments', auth, guard('payments'), async (req, res) => {
  const db = dbm.doc;
  const s = db.sales.find(x => x.id === req.params.id);
  if (!s) return res.status(404).json({ error: 'الفاتورة غير موجودة' });
  const amount = dbm.round2(req.body.amount || 0);
  if (amount <= 0) return res.status(400).json({ error: 'أدخل مبلغاً صحيحاً' });
  const remaining = saleRemaining(db, s);
  if (amount > remaining + 0.01) return res.status(400).json({ error: 'المبلغ أكبر من المتبقي (' + remaining + ')' });
  s.payments.push({ id: dbm.newId(), date: req.body.date || new Date().toISOString().slice(0, 10), amount, method: req.body.method || 'نقدي', note: req.body.note || '' });
  audit(req, 'تحصيل على فاتورة', s.number + ' - ' + amount);
  dbm.save();
  res.json(Object.assign({}, s, { paid: salePaid(s), remaining: saleRemaining(db, s) }));
});

// ---------- purchases ----------
app.post('/api/purchases', auth, guard('write'), async (req, res) => {
  const db = dbm.doc;
  const b = req.body || {};
  if (!b.supplierId) return res.status(400).json({ error: 'اختر المورد أولاً' });
  if (!Array.isArray(b.lines) || !b.lines.length) return res.status(400).json({ error: 'أضف بنداً واحداً على الأقل' });
  const lines = b.lines.map(l => {
    const base = lineFrom(db, l);
    base.price = base.cost;
    return base;
  });
  const extraCosts = (b.extraCosts || []).filter(e => Number(e.amount) > 0).map(e => ({ name: e.name || 'مصروف إضافي', amount: dbm.round2(e.amount) }));
  const goods = dbm.round2(lines.reduce((a, l) => a + l.qty * l.cost, 0));
  const extras = dbm.round2(extraCosts.reduce((a, e) => a + e.amount, 0));
  const date = b.date || new Date().toISOString().slice(0, 10);
  // distribute extras into unit cost (weighted by line value)
  lines.forEach(l => {
    const share = goods > 0 ? (l.qty * l.cost) / goods : 0;
    l.landedCost = dbm.round2(l.cost + (l.qty > 0 ? (extras * share) / l.qty : 0));
  });
  const total = dbm.round2(goods + extras);
  const purchase = {
    id: dbm.newId(), number: dbm.nextNumber('purchase'), date, supplierId: b.supplierId, lines, extraCosts,
    goods, extras, total, vat: 0, notes: b.notes || '', payments: [], createdBy: req.user.name, createdAt: new Date().toISOString()
  };
  if (b.payment && Number(b.payment.amount) > 0) purchase.payments.push({ id: dbm.newId(), date, amount: dbm.round2(Math.min(Number(b.payment.amount), total)), method: b.payment.method || 'نقدي', note: 'دفعة مع الفاتورة' });
  lines.forEach(l => {
    if (!l.productId) return;
    const p = db.products.find(x => x.id === l.productId);
    if (p && p.type === 'product') {
      const v = (p.variants || []).find(x => x.id === l.variantId);
      if (v && l.landedCost) v.cost = l.landedCost;
      if (v) v.retailPrice = Number(v.retailPrice || 0) || Number(p.retailPrice || 0);
      moveStock(db, { productId: l.productId, variantId: l.variantId, qty: l.qty, cost: l.landedCost || l.cost, date, type: 'purchase', typeLabel: 'شراء', ref: purchase.number });
    }
  });
  db.purchases.push(purchase);
  audit(req, 'فاتورة مشتريات', purchase.number + ' - ' + total);
  dbm.save();
  res.json(Object.assign({}, purchase, { paid: purchasePaid(purchase), remaining: purchaseRemaining(db, purchase) }));
});

app.put('/api/purchases/:id', auth, guard('write'), async (req, res) => {
  const db = dbm.doc;
  const p = db.purchases.find(x => x.id === req.params.id);
  if (!p) return res.status(404).json({ error: 'الفاتورة غير موجودة' });
  const b = req.body || {};
  if (b.date) p.date = b.date;
  if (b.notes != null) p.notes = b.notes;
  if (b.supplierId) p.supplierId = b.supplierId;
  audit(req, 'تعديل فاتورة مشتريات', p.number);
  dbm.save();
  res.json(p);
});

app.delete('/api/purchases/:id', auth, guard('delete'), async (req, res) => {
  const db = dbm.doc;
  const i = db.purchases.findIndex(x => x.id === req.params.id);
  if (i < 0) return res.status(404).json({ error: 'الفاتورة غير موجودة' });
  const p = db.purchases[i];
  p.lines.forEach(l => { if (l.productId) moveStock(db, { productId: l.productId, variantId: l.variantId, qty: -l.qty, cost: l.landedCost || l.cost, date: p.date, type: 'purchase_del', typeLabel: 'حذف فاتورة شراء', ref: p.number }); });
  db.purchases.splice(i, 1);
  audit(req, 'حذف فاتورة مشتريات', p.number);
  dbm.save();
  res.json({ ok: true });
});

app.post('/api/purchases/:id/payments', auth, guard('payments'), async (req, res) => {
  const db = dbm.doc;
  const p = db.purchases.find(x => x.id === req.params.id);
  if (!p) return res.status(404).json({ error: 'الفاتورة غير موجودة' });
  const amount = dbm.round2(req.body.amount || 0);
  if (amount <= 0) return res.status(400).json({ error: 'أدخل مبلغاً صحيحاً' });
  const remaining = purchaseRemaining(db, p);
  if (amount > remaining + 0.01) return res.status(400).json({ error: 'المبلغ أكبر من المتبقي (' + remaining + ')' });
  p.payments.push({ id: dbm.newId(), date: req.body.date || new Date().toISOString().slice(0, 10), amount, method: req.body.method || 'نقدي', note: req.body.note || '' });
  audit(req, 'سداد لمورد', p.number + ' - ' + amount);
  dbm.save();
  res.json(Object.assign({}, p, { paid: purchasePaid(p), remaining: purchaseRemaining(db, p) }));
});

// ---------- returns ----------
app.post('/api/sale-returns', auth, guard('write'), async (req, res) => {
  const db = dbm.doc;
  const b = req.body || {};
  const sale = db.sales.find(x => x.id === b.saleId);
  if (!sale) return res.status(404).json({ error: 'الفاتورة غير موجودة' });
  const items = (b.lines || []).filter(l => Number(l.qty) > 0);
  if (!items.length) return res.status(400).json({ error: 'حدد الكميات المرتجعة' });
  const lines = [];
  for (const it of items) {
    const idx = Number(it.index);
    const sl = sale.lines[idx];
    if (!sl) continue;
    const label = sl.name + (sl.size ? ' - ' + sl.size : '');
    const already = returnedQtyForSaleLine(db, sale.id, idx, sl);
    const maxQty = dbm.round2(Number(sl.qty || 0) - already);
    if (maxQty <= 0) return res.status(400).json({ error: 'البند «' + label + '» مرتجع بالكامل بالفعل' });
    if (Number(it.qty) > maxQty + 0.001) return res.status(400).json({ error: 'الكمية المرتجعة من «' + label + '» أكبر من المتاح (' + maxQty + ')' });
    const qty = dbm.round2(Number(it.qty));
    const disc = dbm.round2((Number(sl.discount || 0) * qty) / (Number(sl.qty) || 1));
    lines.push({ lineIndex: idx, productId: sl.productId, variantId: sl.variantId, name: sl.name, size: sl.size, qty, price: sl.price, cost: sl.cost, discount: disc });
  }
  if (!lines.length) return res.status(400).json({ error: 'حدد الكميات المرتجعة' });
  const total = dbm.round2(lines.reduce((a, l) => a + l.qty * l.price - (l.discount || 0), 0));
  const cost = dbm.round2(lines.reduce((a, l) => a + l.qty * (l.cost || 0), 0));
  const date = b.date || new Date().toISOString().slice(0, 10);
  const ret = {
    id: dbm.newId(), number: dbm.nextNumber('saleReturn'), date, saleId: sale.id, saleNumber: sale.number,
    customerId: sale.customerId, lines, total, cost, refundMethod: b.refundMethod === 'cash' ? 'cash' : 'credit',
    notes: b.notes || '', createdBy: req.user.name, createdAt: new Date().toISOString()
  };
  lines.forEach(l => { if (l.productId) moveStock(db, { productId: l.productId, variantId: l.variantId, qty: l.qty, cost: l.cost, date, type: 'sale_return', typeLabel: 'مرتجع مبيعات', ref: ret.number }); });
  db.saleReturns.push(ret);
  audit(req, 'مرتجع مبيعات', ret.number + ' - ' + total);
  dbm.save();
  res.json(Object.assign({}, ret, { saleRemaining: saleRemaining(db, sale) }));
});

app.delete('/api/sale-returns/:id', auth, guard('delete'), async (req, res) => {
  const db = dbm.doc;
  const i = db.saleReturns.findIndex(x => x.id === req.params.id);
  if (i < 0) return res.status(404).json({ error: 'المرتجع غير موجود' });
  const r = db.saleReturns[i];
  (r.lines || []).forEach(l => { if (l.productId) moveStock(db, { productId: l.productId, variantId: l.variantId, qty: -l.qty, cost: l.cost, date: r.date, type: 'sale_return_del', typeLabel: 'حذف مرتجع مبيعات', ref: r.number }); });
  db.saleReturns.splice(i, 1);
  audit(req, 'حذف مرتجع مبيعات', r.number);
  dbm.save();
  res.json({ ok: true });
});

app.get('/api/sale-returns/:id.pdf', auth, async (req, res) => {
  const db = dbm.doc;
  const r = db.saleReturns.find(x => x.id === req.params.id);
  if (!r) return res.status(404).send('not found');
  const c = db.customers.find(x => x.id === r.customerId);
  const st = db.settings, cur = st.currency || '';
  const buf = await pdf.render(doc => {
    let y = pdf.header(doc, {
      company: st.companyName, title: 'إشعار دائن (مرتجع مبيعات) رقم ' + r.number,
      meta: ['التاريخ: ' + r.date, 'العميل: ' + (c ? c.name : '-'), 'الفاتورة الأصلية: ' + (r.saleNumber || '-'), 'التسوية: ' + (r.refundMethod === 'cash' ? 'استرداد نقدي' : 'خصم من حساب العميل')]
    });
    y = pdf.table(doc, {
      startY: y,
      columns: [{ title: 'الصنف', key: 'item', width: 3 }, { title: 'الكمية', key: 'qty', width: 0.7, type: 'num' }, { title: 'السعر', key: 'price', width: 1, type: 'money' }, { title: 'الخصم', key: 'discount', width: 0.8, type: 'money' }, { title: 'الإجمالي', key: 'total', width: 1.1, type: 'money' }],
      rows: r.lines.map(l => ({ item: l.name + (l.size ? ' - ' + l.size : ''), qty: l.qty, price: l.price, discount: l.discount || 0, total: dbm.round2(l.qty * l.price - (l.discount || 0)) }))
    });
    y += 12;
    const right = doc.page.width - doc.page.margins.right;
    const lines = [['قيمة المرتجع', pdf.money(r.total, cur)], ['المتبقي على الفاتورة بعد المرتجع', pdf.money(saleRemaining(db, db.sales.find(x => x.id === r.saleId) || { id: r.saleId, total: 0, payments: [] }), cur)]];
    lines.forEach((l, i) => { pdf.line(doc, l[0], right - 190, y + i * 18, { size: 10, bold: true }); pdf.line(doc, l[1], right, y + i * 18, { size: 10, bold: true }); });
    if (r.notes) pdf.paragraph(doc, 'ملاحظات: ' + r.notes, right, y + lines.length * 18 + 10, 300, { size: 9, color: '#444' });
    pdf.footers(doc, { footer: st.companyName + ' — ' + (st.companyPhone || '') });
  });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="${r.number}.pdf"`);
  res.send(buf);
});

app.post('/api/purchase-returns', auth, guard('write'), async (req, res) => {
  const db = dbm.doc;
  const b = req.body || {};
  const pur = db.purchases.find(x => x.id === b.purchaseId);
  if (!pur) return res.status(404).json({ error: 'الفاتورة غير موجودة' });
  const items = (b.lines || []).filter(l => Number(l.qty) > 0);
  if (!items.length) return res.status(400).json({ error: 'حدد الكميات المرتجعة' });
  const lines = [];
  for (const it of items) {
    const idx = Number(it.index);
    const pl = pur.lines[idx];
    if (!pl) continue;
    const label = pl.name + (pl.size ? ' - ' + pl.size : '');
    const already = returnedQtyForPurchaseLine(db, pur.id, idx, pl);
    const maxQty = dbm.round2(Number(pl.qty || 0) - already);
    if (maxQty <= 0) return res.status(400).json({ error: 'البند «' + label + '» مرتجع بالكامل بالفعل' });
    if (Number(it.qty) > maxQty + 0.001) return res.status(400).json({ error: 'الكمية المرتجعة من «' + label + '» أكبر من المتاح (' + maxQty + ')' });
    lines.push({ lineIndex: idx, productId: pl.productId, variantId: pl.variantId, name: pl.name, size: pl.size, qty: dbm.round2(Number(it.qty)), cost: pl.landedCost || pl.cost });
  }
  if (!lines.length) return res.status(400).json({ error: 'حدد الكميات المرتجعة' });
  const total = dbm.round2(lines.reduce((a, l) => a + l.qty * l.cost, 0));
  const date = b.date || new Date().toISOString().slice(0, 10);
  const ret = { id: dbm.newId(), number: dbm.nextNumber('purchaseReturn'), date, purchaseId: pur.id, purchaseNumber: pur.number, supplierId: pur.supplierId, lines, total, notes: b.notes || '', createdBy: req.user.name, createdAt: new Date().toISOString() };
  lines.forEach(l => { if (l.productId) moveStock(db, { productId: l.productId, variantId: l.variantId, qty: -l.qty, cost: l.cost, date, type: 'purchase_return', typeLabel: 'مرتجع مشتريات', ref: ret.number }); });
  db.purchaseReturns.push(ret);
  audit(req, 'مرتجع مشتريات', ret.number + ' - ' + total);
  dbm.save();
  res.json(Object.assign({}, ret, { purchaseRemaining: purchaseRemaining(db, pur) }));
});

app.delete('/api/purchase-returns/:id', auth, guard('delete'), async (req, res) => {
  const db = dbm.doc;
  const i = db.purchaseReturns.findIndex(x => x.id === req.params.id);
  if (i < 0) return res.status(404).json({ error: 'المرتجع غير موجود' });
  const r = db.purchaseReturns[i];
  (r.lines || []).forEach(l => { if (l.productId) moveStock(db, { productId: l.productId, variantId: l.variantId, qty: l.qty, cost: l.cost, date: r.date, type: 'purchase_return_del', typeLabel: 'حذف مرتجع مشتريات', ref: r.number }); });
  db.purchaseReturns.splice(i, 1);
  audit(req, 'حذف مرتجع مشتريات', r.number);
  dbm.save();
  res.json({ ok: true });
});

app.get('/api/purchase-returns/:id.pdf', auth, async (req, res) => {
  const db = dbm.doc;
  const r = db.purchaseReturns.find(x => x.id === req.params.id);
  if (!r) return res.status(404).send('not found');
  const sup = db.suppliers.find(x => x.id === r.supplierId);
  const st = db.settings, cur = st.currency || '';
  const buf = await pdf.render(doc => {
    let y = pdf.header(doc, {
      company: st.companyName, title: 'إشعار مدين (مرتجع مشتريات) رقم ' + r.number,
      meta: ['التاريخ: ' + r.date, 'المورد: ' + (sup ? sup.name : '-'), 'فاتورة الشراء: ' + (r.purchaseNumber || '-')]
    });
    y = pdf.table(doc, {
      startY: y,
      columns: [{ title: 'الصنف', key: 'item', width: 3 }, { title: 'الكمية', key: 'qty', width: 0.7, type: 'num' }, { title: 'سعر الشراء', key: 'cost', width: 1.1, type: 'money' }, { title: 'الإجمالي', key: 'total', width: 1.1, type: 'money' }],
      rows: r.lines.map(l => ({ item: l.name + (l.size ? ' - ' + l.size : ''), qty: l.qty, cost: l.cost, total: dbm.round2(l.qty * l.cost) }))
    });
    y += 12;
    const right = doc.page.width - doc.page.margins.right;
    const lines = [['قيمة المرتجع', pdf.money(r.total, cur)], ['يُخصم من حساب المورد', pdf.money(r.total, cur)]];
    lines.forEach((l, i) => { pdf.line(doc, l[0], right - 190, y + i * 18, { size: 10, bold: true }); pdf.line(doc, l[1], right, y + i * 18, { size: 10, bold: true }); });
    pdf.footers(doc, { footer: st.companyName + ' — ' + (st.companyPhone || '') });
  });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="${r.number}.pdf"`);
  res.send(buf);
});

// ---------- receipts & payments on account ----------
app.post('/api/receipts', auth, guard('payments'), async (req, res) => {
  const db = dbm.doc;
  const b = req.body || {};
  const amount = dbm.round2(b.amount || 0);
  if (!b.customerId || amount <= 0) return res.status(400).json({ error: 'اختر العميل وأدخل مبلغاً صحيحاً' });
  const date = b.date || new Date().toISOString().slice(0, 10);
  const open = db.sales.filter(s => s.customerId === b.customerId && saleRemaining(db, s) > 0.01)
    .sort((a, b2) => a.date < b2.date ? -1 : 1);
  let left = amount;
  const allocations = [];
  for (const s of open) {
    if (left <= 0.01) break;
    const rem = saleRemaining(db, s);
    const take = Math.min(rem, left);
    s.payments.push({ id: dbm.newId(), date, amount: take, method: b.method || 'نقدي', note: 'سند قبض' });
    allocations.push({ saleId: s.id, number: s.number, amount: take });
    left = dbm.round2(left - take);
  }
  const rec = { id: dbm.newId(), number: dbm.nextNumber('receipt'), date, customerId: b.customerId, amount, method: b.method || 'نقدي', notes: b.notes || '', allocations, advance: left > 0.01 ? left : 0, createdBy: req.user.name };
  db.receipts.push(rec);
  audit(req, 'سند قبض', rec.number + ' - ' + amount);
  dbm.save();
  res.json(rec);
});

app.post('/api/payments', auth, guard('payments'), async (req, res) => {
  const db = dbm.doc;
  const b = req.body || {};
  const amount = dbm.round2(b.amount || 0);
  if (!b.supplierId || amount <= 0) return res.status(400).json({ error: 'اختر المورد وأدخل مبلغاً صحيحاً' });
  const date = b.date || new Date().toISOString().slice(0, 10);
  const open = db.purchases.filter(p => p.supplierId === b.supplierId && purchaseRemaining(db, p) > 0.01).sort((a, b2) => a.date < b2.date ? -1 : 1);
  let left = amount;
  const allocations = [];
  for (const p of open) {
    if (left <= 0.01) break;
    const rem = purchaseRemaining(db, p);
    const take = Math.min(rem, left);
    p.payments.push({ id: dbm.newId(), date, amount: take, method: b.method || 'نقدي', note: 'سند صرف' });
    allocations.push({ purchaseId: p.id, number: p.number, amount: take });
    left = dbm.round2(left - take);
  }
  const pay = { id: dbm.newId(), number: dbm.nextNumber('payment'), date, supplierId: b.supplierId, amount, method: b.method || 'نقدي', notes: b.notes || '', allocations, advance: left > 0.01 ? left : 0, createdBy: req.user.name };
  db.payments.push(pay);
  audit(req, 'سند صرف', pay.number + ' - ' + amount);
  dbm.save();
  res.json(pay);
});

// ---------- expenses & revenues ----------
function simpleDoc(collection, kind) {
  app.post('/api/' + collection, auth, guard('write'), async (req, res) => {
    const db = dbm.doc;
    const b = req.body || {};
    const amount = dbm.round2(b.amount || 0);
    if (amount <= 0) return res.status(400).json({ error: 'أدخل مبلغاً صحيحاً' });
    if (!b.accountId) return res.status(400).json({ error: 'اختر الحساب' });
    const doc = {
      id: dbm.newId(), number: dbm.nextNumber(kind), date: b.date || new Date().toISOString().slice(0, 10),
      accountId: b.accountId, amount, method: b.method || 'نقدي',
      beneficiary: b.beneficiary || '', source: b.source || '', notes: b.notes || '', createdBy: req.user.name
    };
    db[collection].push(doc);
    audit(req, kind === 'expense' ? 'مصروف' : 'إيراد', doc.number + ' - ' + amount);
    dbm.save();
    res.json(doc);
  });
  app.delete('/api/' + collection + '/:id', auth, guard('delete'), async (req, res) => {
    const db = dbm.doc;
    const i = db[collection].findIndex(x => x.id === req.params.id);
    if (i < 0) return res.status(404).json({ error: 'غير موجود' });
    db[collection].splice(i, 1);
    dbm.save();
    res.json({ ok: true });
  });
}
simpleDoc('expenses', 'expense');
simpleDoc('revenues', 'revenue');

// ---------- settings & users ----------
app.put('/api/settings', auth, guard('settings'), async (req, res) => {
  const db = dbm.doc;
  db.settings = Object.assign({}, db.settings, req.body || {});
  audit(req, 'تعديل الإعدادات', '');
  dbm.save();
  res.json(db.settings);
});

app.post('/api/users', auth, guard('*'), async (req, res) => {
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'المدير فقط' });
  const db = dbm.doc;
  const b = req.body || {};
  if (!b.username || !b.password) return res.status(400).json({ error: 'اسم المستخدم وكلمة المرور مطلوبان' });
  if (db.users.some(u => u.username.toLowerCase() === b.username.toLowerCase())) return res.status(400).json({ error: 'اسم المستخدم مستخدم بالفعل' });
  const p = dbm.hashPassword(b.password);
  const u = { id: dbm.newId(), name: b.name || b.username, username: b.username, role: b.role || 'accountant', salt: p.salt, hash: p.hash, active: true, createdAt: new Date().toISOString() };
  db.users.push(u);
  audit(req, 'إضافة مستخدم', u.username);
  dbm.save();
  res.json({ id: u.id, name: u.name, username: u.username, role: u.role, active: u.active });
});

app.put('/api/users/:id', auth, async (req, res) => {
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'المدير فقط' });
  const db = dbm.doc;
  const u = db.users.find(x => x.id === req.params.id);
  if (!u) return res.status(404).json({ error: 'المستخدم غير موجود' });
  const b = req.body || {};
  if (b.name != null) u.name = b.name;
  if (b.role) u.role = b.role;
  if (b.active !== undefined) u.active = !!b.active;
  if (b.username && b.username !== u.username) {
    if (db.users.some(x => x.id !== u.id && x.username.toLowerCase() === b.username.toLowerCase())) return res.status(400).json({ error: 'اسم المستخدم مستخدم بالفعل' });
    u.username = b.username;
  }
  if (b.password) { const p = dbm.hashPassword(b.password); u.salt = p.salt; u.hash = p.hash; }
  audit(req, 'تعديل مستخدم', u.username);
  dbm.save();
  res.json({ id: u.id, name: u.name, username: u.username, role: u.role, active: u.active });
});

app.delete('/api/users/:id', auth, async (req, res) => {
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'المدير فقط' });
  if (req.params.id === req.user.id) return res.status(400).json({ error: 'لا يمكن حذف حسابك الحالي' });
  const db = dbm.doc;
  const i = db.users.findIndex(x => x.id === req.params.id);
  if (i < 0) return res.status(404).json({ error: 'غير موجود' });
  db.users.splice(i, 1);
  dbm.save();
  res.json({ ok: true });
});

// ---------- reports ----------
function buildReport(key, q) {
  const fn = REPORTS[key];
  if (!fn) return null;
  const db = dbm.doc;
  const rep = fn(db, q || {});
  const meta = [];
  const cur = db.settings.currency || '';
  meta.push('الفترة: ' + (q.from ? 'من ' + q.from : 'البداية') + ' إلى ' + (q.to ? q.to : 'اليوم'));
  if (rep.meta) rep.meta.forEach(m => m && meta.push(m));
  meta.push('العملة: ' + cur);
  meta.push('أُنشئ بواسطة: ' + (q._user || ''));
  meta.push('عدد السجلات: ' + (rep.rows || []).length);
  meta.push('تاريخ الطباعة: ' + new Date().toLocaleString('ar-EG'));
  return { rep, meta, cur };
}

app.get('/api/reports/:key.:fmt(xlsx|pdf)', auth, async (req, res) => {
  const q = Object.assign({}, req.query, { _user: req.user.name });
  const b = buildReport(req.params.key, q);
  if (!b) return res.status(404).send('unknown report');
  const { rep, meta } = b;
  const fileBase = req.params.key + '-' + new Date().toISOString().slice(0, 10);
  if (req.params.fmt === 'xlsx') {
    const buf = excel.build([{
      name: rep.title.slice(0, 28),
      title: b.rep.title, meta: meta,
      header: rep.columns.map(c => c.title),
      rows: rep.rows.map(r => rep.columns.map(c => r[c.key] == null ? '' : r[c.key])),
      totals: rep.totals ? rep.columns.map(c => rep.totals[c.key] == null ? '' : rep.totals[c.key]) : null
    }]);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${fileBase}.xlsx"`);
    return res.send(buf);
  }
  const buf = await pdf.render(doc => {
    let y = pdf.header(doc, { company: dbm.doc.settings.companyName, title: rep.title, meta });
    y = pdf.table(doc, { startY: y, columns: rep.columns, rows: rep.rows, totals: rep.totals });
    pdf.footers(doc, { footer: dbm.doc.settings.companyName + ' — ' + (dbm.doc.settings.companyPhone || '') });
  });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${fileBase}.pdf"`);
  res.send(buf);
});

app.get('/api/reports/:key', auth, async (req, res) => {
  const q = Object.assign({}, req.query, { _user: req.user.name });
  const b = buildReport(req.params.key, q);
  if (!b) return res.status(404).json({ error: 'تقرير غير معروف' });
  res.json({ title: b.rep.title, columns: b.rep.columns, rows: b.rep.rows, totals: b.rep.totals, summary: b.rep.summary, meta: b.meta });
});

// ---------- invoice PDFs ----------
app.get('/api/sales/:id.pdf', auth, async (req, res) => {
  const db = dbm.doc;
  const s = db.sales.find(x => x.id === req.params.id);
  if (!s) return res.status(404).send('not found');
  const c = db.customers.find(x => x.id === s.customerId);
  const st = db.settings;
  const cur = st.currency || '';
  const buf = await pdf.render(doc => {
    let y = pdf.header(doc, {
      company: st.companyName, title: 'فاتورة مبيعات رقم ' + s.number,
      meta: ['التاريخ: ' + s.date, 'العميل: ' + (c ? c.name : '-'), 'الهاتف: ' + (c ? c.phone : '-'), 'طريقة السعر: ' + (s.priceType === 'wholesale' ? 'جملة' : 'قطاعي')]
    });
    const rows = s.lines.map(l => ({ item: l.name + (l.size ? ' - ' + l.size : ''), qty: l.qty, price: l.price, discount: l.discount || 0, total: dbm.round2(l.qty * l.price - (l.discount || 0)) }));
    y = pdf.table(doc, {
      startY: y,
      columns: [{ title: 'الصنف', key: 'item', width: 3 }, { title: 'الكمية', key: 'qty', width: 0.7, type: 'num' }, { title: 'السعر', key: 'price', width: 1, type: 'money' }, { title: 'الخصم', key: 'discount', width: 0.8, type: 'money' }, { title: 'الإجمالي', key: 'total', width: 1.1, type: 'money' }],
      rows
    });
    y += 12;
    const right = doc.page.width - doc.page.margins.right;
    const lines = [
      ['الإجمالي قبل الخصم', pdf.money(s.sub, cur)],
      ['الخصم', pdf.money(s.discountTotal || 0, cur)],
      ['الضريبة', pdf.money(s.vat || 0, cur)],
      ['الإجمالي المستحق', pdf.money(s.total, cur)],
      ['المدفوع', pdf.money(salePaid(s), cur)],
      ['المتبقي', pdf.money(saleRemaining(db, s), cur)]
    ];
    lines.forEach((l, i) => {
      pdf.line(doc, l[0], right - 150, y + i * 18, { size: 10, bold: i >= 3 });
      pdf.line(doc, l[1], right, y + i * 18, { size: 10, bold: i >= 3 });
    });
    if (s.notes) pdf.paragraph(doc, 'ملاحظات: ' + s.notes, right, y + lines.length * 18 + 10, 300, { size: 9, color: '#444' });
    pdf.footers(doc, { footer: st.companyName + ' — ' + (st.companyPhone || '') + ' — ' + (st.footerNote || '') });
  });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="${s.number}.pdf"`);
  res.send(buf);
});

app.get('/api/purchases/:id.pdf', auth, async (req, res) => {
  const db = dbm.doc;
  const p = db.purchases.find(x => x.id === req.params.id);
  if (!p) return res.status(404).send('not found');
  const sup = db.suppliers.find(x => x.id === p.supplierId);
  const st = db.settings;
  const cur = st.currency || '';
  const buf = await pdf.render(doc => {
    let y = pdf.header(doc, { company: st.companyName, title: 'فاتورة مشتريات رقم ' + p.number, meta: ['التاريخ: ' + p.date, 'المورد: ' + (sup ? sup.name : '-'), 'الهاتف: ' + (sup ? sup.phone : '-')] });
    y = pdf.table(doc, {
      startY: y,
      columns: [{ title: 'الصنف', key: 'item', width: 3 }, { title: 'الكمية', key: 'qty', width: 0.7, type: 'num' }, { title: 'سعر الشراء', key: 'cost', width: 1.1, type: 'money' }, { title: 'الإجمالي', key: 'total', width: 1.1, type: 'money' }],
      rows: p.lines.map(l => ({ item: l.name + (l.size ? ' - ' + l.size : ''), qty: l.qty, cost: l.cost, total: dbm.round2(l.qty * l.cost) }))
    });
    y += 12;
    const right = doc.page.width - doc.page.margins.right;
    const rows = [['قيمة الأصناف', pdf.money(p.goods, cur)]];
    (p.extraCosts || []).forEach(e => rows.push(['مصروف إضافي: ' + e.name, pdf.money(e.amount, cur)]));
    rows.push(['الإجمالي', pdf.money(p.total, cur)]);
    rows.push(['المدفوع', pdf.money(purchasePaid(p), cur)]);
    rows.push(['المتبقي', pdf.money(purchaseRemaining(db, p), cur)]);
    rows.forEach((l, i) => {
      pdf.line(doc, l[0], right - 150, y + i * 18, { size: 10, bold: i >= rows.length - 3 });
      pdf.line(doc, l[1], right, y + i * 18, { size: 10, bold: i >= rows.length - 3 });
    });
    pdf.footers(doc, { footer: st.companyName + ' — ' + (st.companyPhone || '') });
  });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="${p.number}.pdf"`);
  res.send(buf);
});

// ---------- import / export ----------
const IMPORT_TYPES = {
  customers: { headers: ['الاسم', 'الهاتف', 'العنوان', 'نوع السعر', 'رصيد افتتاحي', 'ملاحظات'], sample: [['أحمد محمود', '01011112222', 'القاهرة', 'قطاعي', 0, '']], handler: (db, r) => { const name = r['الاسم'] || r['name']; if (!name) return null; const c = { id: dbm.newId(), code: 'C-' + String(db.customers.length + 1).padStart(3, '0'), name, phone: String(r['الهاتف'] || r['phone'] || ''), address: r['العنوان'] || '', priceType: (String(r['نوع السعر'] || '').includes('جملة') ? 'wholesale' : 'retail'), openingBalance: Number(r['رصيد افتتاحي'] || 0), notes: r['ملاحظات'] || '', active: true }; db.customers.push(c); return c; } },
  suppliers: { headers: ['الاسم', 'الهاتف', 'العنوان', 'رصيد افتتاحي', 'ملاحظات'], sample: [['مصنع الدلتا', '01077778888', 'المحلة', 0, '']], handler: (db, r) => { const name = r['الاسم'] || r['name']; if (!name) return null; const s = { id: dbm.newId(), code: 'S-' + String(db.suppliers.length + 1).padStart(3, '0'), name, phone: String(r['الهاتف'] || ''), address: r['العنوان'] || '', openingBalance: Number(r['رصيد افتتاحي'] || 0), notes: r['ملاحظات'] || '', active: true }; db.suppliers.push(s); return s; } },
  accounts: { headers: ['الكود', 'الاسم', 'النوع'], sample: [['5170', 'صيانة', 'مصروف']], handler: (db, r) => { const name = r['الاسم'] || r['name']; if (!name) return null; const a = { id: dbm.newId(), code: String(r['الكود'] || ''), name, type: String(r['النوع'] || '').includes('إيراد') ? 'income' : 'expense', active: true }; db.accounts.push(a); return a; } },
  products: {
    headers: ['الكود', 'الاسم', 'النوع', 'الوحدة', 'المقاس', 'سعر الشراء', 'سعر القطاعي', 'سعر الجملة', 'الرصيد', 'حد الطلب', 'التصنيف'],
    sample: [['TS-100', 'تيشيرت قطن', 'منتج', 'قطعة', 'M', 120, 250, 200, 20, 5, 'ملابس']],
    handler: (db, r) => {
      const name = r['الاسم'] || r['name'];
      if (!name) return null;
      const size = String(r['المقاس'] || '');
      const type = String(r['النوع'] || '').includes('خدم') ? 'service' : 'product';
      let p = db.products.find(x => x.name === name && x.sku === String(r['الكود'] || ''));
      if (!p) {
        p = { id: dbm.newId(), name, sku: String(r['الكود'] || ''), type, unit: r['الوحدة'] || 'قطعة', category: r['التصنيف'] || '', cost: Number(r['سعر الشراء'] || 0), retailPrice: Number(r['سعر القطاعي'] || 0), wholesalePrice: Number(r['سعر الجملة'] || 0), minStock: Number(r['حد الطلب'] || 0), active: true, notes: '', variants: [], createdAt: new Date().toISOString() };
        db.products.push(p);
      }
      if (type === 'product') {
        const v = { id: dbm.newId(), size, cost: Number(r['سعر الشراء'] || 0), retailPrice: Number(r['سعر القطاعي'] || 0), wholesalePrice: Number(r['سعر الجملة'] || 0), stock: Number(r['الرصيد'] || 0) };
        p.variants.push(v);
        if (v.stock) moveStock(db, { productId: p.id, variantId: v.id, qty: v.stock, cost: v.cost, date: new Date().toISOString().slice(0, 10), type: 'import', typeLabel: 'استيراد', ref: p.sku });
      }
      return p;
    }
  }
};

app.get('/api/template/:type.xlsx', auth, (req, res) => {
  const t = IMPORT_TYPES[req.params.type];
  if (!t) return res.status(404).send('no template');
  const buf = excel.build([{ name: 'بيانات', title: 'قالب استيراد - ' + req.params.type, header: t.headers, rows: t.sample }]);
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="template-${req.params.type}.xlsx"`);
  res.send(buf);
});

app.post('/api/import/:type', auth, guard('write'), async (req, res) => {
  const t = IMPORT_TYPES[req.params.type];
  if (!t) return res.status(404).json({ error: 'نوع استيراد غير معروف' });
  const db = dbm.doc;
  try {
    const buf = Buffer.from(String(req.body.base64 || '').replace(/^data:.*;base64,/, ''), 'base64');
    const rows = excel.firstSheetRows(buf);
    let count = 0;
    rows.forEach(r => { const made = t.handler(db, r); if (made) count++; });
    audit(req, 'استيراد ' + req.params.type, count + ' صف');
    dbm.save();
    res.json({ ok: true, imported: count, skipped: rows.length - count });
  } catch (e) {
    res.status(400).json({ error: 'تعذر قراءة الملف: ' + e.message });
  }
});

app.get('/api/backup', auth, (req, res) => {
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Content-Disposition', `attachment; filename="backup-${new Date().toISOString().slice(0, 10)}.json"`);
  res.send(JSON.stringify(dbm.doc, null, 1));
});

app.post('/api/restore', auth, guard('settings'), async (req, res) => {
  try {
    const data = JSON.parse(Buffer.from(String(req.body.base64 || ''), 'base64').toString('utf8'));
    if (!data.users || !data.settings) return res.status(400).json({ error: 'ملف غير صالح' });
    dbm.replaceDoc(data);
    res.json({ ok: true });
  } catch (e) { res.status(400).json({ error: 'ملف غير صالح: ' + e.message }); }
});

app.get('/api/statement/:kind/:id', auth, (req, res) => {
  const q = { from: req.query.from, to: req.query.to };
  const key = req.params.kind === 'supplier' ? 'supplier-statement' : 'customer-statement';
  const params = req.params.kind === 'supplier' ? { supplierId: req.params.id, ...q } : { customerId: req.params.id, ...q };
  const rep = REPORTS[key](dbm.doc, params);
  res.json({ title: rep.title, columns: rep.columns, rows: rep.rows, totals: rep.totals, meta: rep.meta });
});

app.get('/api/statement/:kind/:id.:fmt(xlsx|pdf)', auth, async (req, res) => {
  const q = { from: req.query.from, to: req.query.to, _user: req.user.name };
  const key = req.params.kind === 'supplier' ? 'supplier-statement' : 'customer-statement';
  const params = req.params.kind === 'supplier' ? { supplierId: req.params.id, ...q } : { customerId: req.params.id, ...q };
  const rep = REPORTS[key](dbm.doc, params);
  const b = buildReport(key, params);
  const fileBase = req.params.kind + '-statement-' + new Date().toISOString().slice(0, 10);
  if (req.params.fmt === 'xlsx') {
    const buf = excel.build([{ name: 'كشف حساب', title: rep.title, meta: b.meta, header: rep.columns.map(c => c.title), rows: rep.rows.map(r => rep.columns.map(c => r[c.key] == null ? '' : r[c.key])), totals: rep.columns.map(c => rep.totals && rep.totals[c.key] != null ? rep.totals[c.key] : '') }]);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${fileBase}.xlsx"`);
    return res.send(buf);
  }
  const buf = await pdf.render(doc => {
    let y = pdf.header(doc, { company: dbm.doc.settings.companyName, title: rep.title, meta: b.meta });
    y = pdf.table(doc, { startY: y, columns: rep.columns, rows: rep.rows, totals: rep.totals });
    pdf.footers(doc, { footer: dbm.doc.settings.companyName + ' — ' + (dbm.doc.settings.companyPhone || '') });
  });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${fileBase}.pdf"`);
  res.send(buf);
});

app.get('/api/audit', auth, async (req, res) => {
  res.json(dbm.doc.audit.slice(0, 200));
});

app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

dbm.load().then(() => {
  app.listen(PORT, HOST, () => {
    console.log('listening on ' + HOST + ':' + PORT);
  });
});
