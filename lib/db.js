'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
const CLEAN_SEED = String(process.env.SEED_MODE || '').toLowerCase() === 'clean';
const DB_FILE = path.join(DATA_DIR, 'db.json');
const REMOTE_URL = process.env.KV_URL || '';       // e.g. Upstash REST base url
const REMOTE_TOKEN = process.env.KV_TOKEN || '';

let doc = null;
let saveTimer = null;
let saving = null;

function nowISO() { return new Date().toISOString(); }

function defaults() {
  return {
    version: 1,
    createdAt: nowISO(),
    settings: {
      companyName: CLEAN_SEED ? '' : 'مؤسسة النخبة للتجارة',
      companyPhone: CLEAN_SEED ? '' : '0100 000 0000',
      companyAddress: CLEAN_SEED ? '' : 'القاهرة - مصر',
      currency: 'ج.م',
      vatRate: 0,
      lowStockDefault: 5,
      footerNote: CLEAN_SEED ? '' : 'شكراً لتعاملكم معنا',
      prefixes: { sale: 'SI', purchase: 'PI', saleReturn: 'SR', purchaseReturn: 'PR', receipt: 'RC', payment: 'PV', expense: 'EX', revenue: 'RV' },
      allowNegativeStock: true
    },
    counters: {},
    users: [],
    accounts: [],
    products: [],
    customers: [],
    suppliers: [],
    sales: [],
    purchases: [],
    saleReturns: [],
    purchaseReturns: [],
    receipts: [],
    payments: [],
    expenses: [],
    revenues: [],
    movements: [],
    audit: []
  };
}

function hashPassword(password, salt) {
  salt = salt || crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(String(password), salt, 32).toString('hex');
  return { salt, hash };
}
function checkPassword(user, password) {
  if (!user || !user.salt) return false;
  const h = crypto.scryptSync(String(password), user.salt, 32).toString('hex');
  return crypto.timingSafeEqual(Buffer.from(h, 'hex'), Buffer.from(user.hash, 'hex'));
}

function newId() {
  return crypto.randomBytes(8).toString('hex');
}

function nextNumber(kind) {
  const p = doc.settings.prefixes[kind] || kind.toUpperCase();
  const y = new Date().getFullYear();
  const key = kind + ':' + y;
  doc.counters[key] = (doc.counters[key] || 0) + 1;
  const seq = String(doc.counters[key]).padStart(4, '0');
  return `${p}-${y}-${seq}`;
}

function round2(n) { return Math.round((Number(n) || 0) * 100) / 100; }

async function remoteGet() {
  if (!REMOTE_URL) return null;
  try {
    const r = await fetch(REMOTE_URL, { headers: { Authorization: `Bearer ${REMOTE_TOKEN}` } });
    if (!r.ok) return null;
    const j = await r.json();
    if (!j || j.result == null) return null;
    return JSON.parse(j.result);
  } catch (e) { console.error('remote load failed', e.message); return null; }
}

async function remoteSet(payload) {
  if (!REMOTE_URL) return;
  try {
    await fetch(REMOTE_URL, {
      method: 'POST',
      headers: { Authorization: `Bearer ${REMOTE_TOKEN}`, 'Content-Type': 'text/plain' },
      body: JSON.stringify(payload)
    });
  } catch (e) { console.error('remote save failed', e.message); }
}

async function load() {
  if (doc) return doc;
  let data = null;
  if (REMOTE_URL) data = await remoteGet();
  if (!data) {
    try {
      if (fs.existsSync(DB_FILE)) data = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
    } catch (e) { console.error('local load failed', e.message); }
  }
  doc = data || defaults();
  for (const k of Object.keys(defaults())) if (doc[k] === undefined) doc[k] = defaults()[k];
  if (!doc.users.length) seed(doc);
  if (!REMOTE_URL) persistLocal();
  return doc;
}

function persistLocal() {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const tmp = DB_FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(doc));
    fs.renameSync(tmp, DB_FILE);
  } catch (e) { console.error('local save failed', e.message); }
}

function save() {
  if (!doc) return;
  dirtyFlush();
}

function dirtyFlush() {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(flush, 300);
}

async function flush() {
  saveTimer = null;
  if (!doc) return;
  persistLocal();
  if (REMOTE_URL) await remoteSet(doc);
}

function saveNow() {
  if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; }
  persistLocal();
  if (REMOTE_URL) remoteSet(doc);
}

function replaceDoc(newDoc) {
  doc = newDoc;
  saveNow();
}

// ---------- seed ----------
function seed(d) {
  const users = CLEAN_SEED ? [
    { name: 'مدير النظام', username: 'admin', role: 'admin', password: 'admin123' }
  ] : [
    { name: 'مدير النظام', username: 'admin', role: 'admin', password: 'admin123' },
    { name: 'محمد المدير', username: 'manager', role: 'manager', password: 'manager123' },
    { name: 'سارة المحاسبة', username: 'accountant', role: 'accountant', password: 'accountant123' }
  ];
  d.users = users.map(u => {
    const p = hashPassword(u.password);
    return { id: newId(), name: u.name, username: u.username, role: u.role, salt: p.salt, hash: p.hash, active: true, createdAt: nowISO() };
  });

  const acc = [
    ['5110', 'رواتب وأجور', 'expense'], ['5120', 'كهرباء ومياه', 'expense'], ['5130', 'إيجار', 'expense'],
    ['5140', 'نقل وشحن', 'expense'], ['5150', 'مصاريف تشغيل', 'expense'], ['5160', 'مصاريف بنكية', 'expense'],
    ['4110', 'إيرادات مبيعات أخرى', 'income'], ['4120', 'إيرادات خدمات', 'income'], ['4130', 'إيرادات متنوعة', 'income']
  ];
  d.accounts = acc.map(([code, name, type]) => ({ id: newId(), code, name, type, active: true }));

  if (CLEAN_SEED) {
    d.products = []; d.customers = []; d.suppliers = []; d.audit = [];
    return;
  }

  const mkVar = (size, cost, retail, wholesale, stock) => ({ id: newId(), size, cost, retailPrice: retail, wholesalePrice: wholesale, stock });
  const P = (name, sku, type, unit, cost, retail, wholesale, minStock, variants, category) => ({
    id: newId(), name, sku, type, unit, category, cost, retailPrice: retail, wholesalePrice: wholesale,
    minStock, active: true, notes: '', variants: variants || [], createdAt: nowISO()
  });

  d.products = [
    P('تيشيرت قطن', 'TS-001', 'product', 'قطعة', 120, 250, 200, 10, [
      mkVar('S', 120, 240, 195, 14), mkVar('M', 120, 250, 200, 9), mkVar('L', 125, 260, 210, 3), mkVar('XL', 130, 270, 220, 0)
    ], 'ملابس'),
    P('بنطلون جينز', 'JN-002', 'product', 'قطعة', 280, 520, 450, 8, [
      mkVar('30', 280, 500, 430, 6), mkVar('32', 280, 520, 450, 11), mkVar('34', 290, 540, 470, 4)
    ], 'ملابس'),
    P('حذاء رياضي', 'SH-003', 'product', 'زوج', 400, 750, 650, 5, [
      mkVar('40', 400, 730, 630, 7), mkVar('41', 400, 750, 650, 2), mkVar('42', 410, 760, 660, 0)
    ], 'أحذية'),
    P('قميص كلاسيك', 'SH-004', 'product', 'قطعة', 180, 350, 300, 10, [], 'ملابس'),
    P('خدمة تطريز بالاسم', 'SRV-01', 'service', 'خدمة', 0, 75, 60, 0, [], 'خدمات'),
    P('خدمة تغليف هدايا', 'SRV-02', 'service', 'خدمة', 0, 25, 20, 0, [], 'خدمات')
  ];
  d.products[3].variants = [
    { id: newId(), size: 'M', cost: 180, retailPrice: 340, wholesalePrice: 290, stock: 12 },
    { id: newId(), size: 'L', cost: 180, retailPrice: 350, wholesalePrice: 300, stock: 8 }
  ];

  d.customers = [
    { id: newId(), code: 'C-001', name: 'أحمد محمود', phone: '01011112222', address: 'القاهرة', priceType: 'retail', openingBalance: 0, notes: '', active: true },
    { id: newId(), code: 'C-002', name: 'شركة النور للتجارة', phone: '01033334444', address: 'الجيزة', priceType: 'wholesale', openingBalance: 1500, notes: 'عميل جملة', active: true },
    { id: newId(), code: 'C-003', name: 'منى سعيد', phone: '01055556666', address: 'الإسكندرية', priceType: 'retail', openingBalance: 0, notes: '', active: true }
  ];
  d.suppliers = [
    { id: newId(), code: 'S-001', name: 'مصنع الدلتا للملابس', phone: '01077778888', address: 'المحلة', openingBalance: 0, notes: '', active: true },
    { id: newId(), code: 'S-002', name: 'شركة الأمل للأحذية', phone: '01099990000', address: 'القاهرة', openingBalance: 800, notes: '', active: true }
  ];
  d.audit = [];
}
module.exports = { load, save, saveNow, flush, replaceDoc, checkPassword, hashPassword, newId, nextNumber, round2, get doc() { return doc; }, DATA_DIR, DB_FILE };
