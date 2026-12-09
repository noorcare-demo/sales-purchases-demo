'use strict';
/* ===== core ===== */
const $ = (s, r) => (r || document).querySelector(s);
const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
const S = { user: null, settings: {}, products: [], customers: [], suppliers: [], sales: [], purchases: [], saleReturns: [], purchaseReturns: [], receipts: [], payments: [], expenses: [], revenues: [], accounts: [], users: [], perms: [], audit: [] };

function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function money(n) {
  const v = Number(n || 0);
  return v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' ' + (S.settings.currency || '');
}
function num(n) { return Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: 2 }); }
function today() { return new Date().toISOString().slice(0, 10); }
function toast(msg, type) {
  const d = document.createElement('div');
  d.className = 'toast ' + (type || '');
  d.textContent = msg;
  $('#toasts').appendChild(d);
  setTimeout(() => d.remove(), 3200);
}
async function api(path, opts) {
  opts = opts || {};
  const res = await fetch(path, {
    method: opts.method || 'GET',
    headers: Object.assign({ 'Content-Type': 'application/json' }, opts.headers || {}),
    body: opts.body ? JSON.stringify(opts.body) : undefined,
    credentials: 'same-origin'
  });
  const ct = res.headers.get('content-type') || '';
  const data = ct.includes('json') ? await res.json() : await res.text();
  if (!res.ok) throw new Error((data && data.error) || 'حدث خطأ');
  return data;
}
function can(p) { return S.perms.includes('*') || S.perms.includes(p); }

function modal(opts) {
  const root = $('#modal-root');
  const wrap = document.createElement('div');
  wrap.className = 'modal-bg';
  wrap.innerHTML = `<div class="modal ${opts.size || ''}">
    <header><h3>${esc(opts.title || '')}</h3><button class="x" data-close>×</button></header>
    <div class="body">${opts.body || ''}</div>
    ${opts.footer === null ? '' : `<footer>${opts.footer || '<button class="btn ghost" data-close>إغلاق</button>'}</footer>`}
  </div>`;
  root.appendChild(wrap);
  const close = () => wrap.remove();
  wrap.addEventListener('click', e => { if (e.target === wrap || e.target.hasAttribute('data-close')) close(); });
  return { el: wrap.querySelector('.modal'), close };
}

function field(label, html, hint) { return `<div class="field"><label>${esc(label)}</label>${html}${hint ? `<div style="font-size:11.5px;color:#8a9a96;margin-top:4px">${esc(hint)}</div>` : ''}</div>`; }
function input(id, val, type, attrs) { return `<input id="${id}" type="${type || 'text'}" value="${esc(val == null ? '' : val)}" ${attrs || ''}>`; }
function select(id, options, val) {
  return `<select id="${id}">${options.map(o => `<option value="${esc(o.v)}" ${String(o.v) === String(val) ? 'selected' : ''}>${esc(o.t)}</option>`).join('')}</select>`;
}

/* ===== routing ===== */
const NAV = [
  { group: 'الرئيسية', items: [{ href: '#/dashboard', label: 'لوحة التحكم', ico: 'dashboard' }] },
  { group: 'المخزون', items: [{ href: '#/products', label: 'الأصناف والمخزون', ico: 'products' }] },
  { group: 'الحركة', items: [
    { href: '#/sales', label: 'المبيعات', ico: 'sales' },
    { href: '#/purchases', label: 'المشتريات', ico: 'purchases' },
    { href: '#/returns', label: 'المرتجعات', ico: 'returns' }
  ] },
  { group: 'الحسابات', items: [
    { href: '#/customers', label: 'العملاء', ico: 'customers' },
    { href: '#/suppliers', label: 'الموردون', ico: 'suppliers' },
    { href: '#/expenses', label: 'المصروفات', ico: 'expenses' },
    { href: '#/revenues', label: 'الإيرادات', ico: 'revenues' }
  ] },
  { group: 'التقارير والإعدادات', items: [
    { href: '#/reports', label: 'التقارير', ico: 'reports' },
    { href: '#/settings', label: 'الإعدادات', ico: 'settings' },
    { href: '#/users', label: 'المستخدمون والصلاحيات', ico: 'users' }
  ] }
];
const ICONS = {"dashboard": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\"><rect x=\"3\" y=\"3\" width=\"7\" height=\"7\" rx=\"1.5\"/><rect x=\"14\" y=\"3\" width=\"7\" height=\"7\" rx=\"1.5\"/><rect x=\"3\" y=\"14\" width=\"7\" height=\"7\" rx=\"1.5\"/><rect x=\"14\" y=\"14\" width=\"7\" height=\"7\" rx=\"1.5\"/></svg>", "products": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\"><path d=\"M21 8l-9-5-9 5 9 5 9-5z\"/><path d=\"M3 8v8l9 5 9-5V8\"/></svg>", "sales": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\"><path d=\"M6 2h9l4 4v16H6z\"/><path d=\"M9 8h6M9 12h6M9 16h4\"/></svg>", "purchases": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\"><path d=\"M3 6h18l-2 12H5L3 6z\"/><path d=\"M8 6V4h8v2\"/></svg>", "returns": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\"><path d=\"M9 14L4 9l5-5\"/><path d=\"M4 9h11a5 5 0 010 10H9\"/></svg>", "customers": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\"><circle cx=\"12\" cy=\"8\" r=\"3.5\"/><path d=\"M4 21c0-4 3.6-6 8-6s8 2 8 6\"/></svg>", "suppliers": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\"><path d=\"M3 21V9l6-4v4l6-4v4l6-2v14z\"/><path d=\"M7 21v-4h4v4\"/></svg>", "expenses": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\"><path d=\"M12 3v18\"/><path d=\"M17 7H9.5a3.5 3.5 0 000 7h5a3.5 3.5 0 010 7H6\"/></svg>", "revenues": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\"><circle cx=\"12\" cy=\"12\" r=\"9\"/><path d=\"M12 7v10M9 10h4.5a1.8 1.8 0 010 3.5H9.5a1.8 1.8 0 000 3.5H15\"/></svg>", "reports": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\"><path d=\"M4 20V10M10 20V4M16 20v-7M22 20H2\"/></svg>", "settings": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\"><circle cx=\"12\" cy=\"12\" r=\"3\"/><path d=\"M19.4 15a1.7 1.7 0 00.3 1.9l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-2.9 1.2 2 2 0 11-4 0 1.7 1.7 0 00-2.9-1.2l-.1.1a2 2 0 11-2.8-2.8l.1-.1A1.7 1.7 0 003.6 15a2 2 0 010-4 1.7 1.7 0 001.2-2.9l-.1-.1a2 2 0 112.8-2.8l.1.1A1.7 1.7 0 0010.5 4a2 2 0 014 0 1.7 1.7 0 002.9 1.2l.1-.1a2 2 0 112.8 2.8l-.1.1A1.7 1.7 0 0020.4 11a2 2 0 010 4z\"/></svg>", "users": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\"><rect x=\"4\" y=\"10\" width=\"16\" height=\"10\" rx=\"2\"/><path d=\"M8 10V7a4 4 0 018 0v3\"/></svg>"};
function renderNav() {
  $('#nav').innerHTML = NAV.map(g => `<div class="nav-group">${g.group}</div>` + g.items.map(i =>
    `<a href="${i.href}" data-nav="${i.href}"><span class="ico">${ICONS[i.ico] || ''}</span><span>${i.label}</span></a>`).join('')).join('');
  const cur = location.hash || '#/dashboard';
  $$('#nav a').forEach(a => a.classList.toggle('active', cur.startsWith(a.dataset.nav)));
  $('#brand-name').innerHTML = esc(S.settings.companyName || 'نظام المبيعات') + '<small>والمشتريات</small>';
  $('#who').textContent = S.user ? S.user.name + ' — ' + roleLabel(S.user.role) : '';
}
function roleLabel(r) { return { admin: 'مدير النظام', manager: 'مدير', accountant: 'محاسب' }[r] || r; }

async function refresh() {
  const b = await api('/api/bootstrap');
  Object.assign(S, b);
  renderNav();
}

const VIEWS = {};
function route() {
  const hash = location.hash || '#/dashboard';
  const parts = hash.replace(/^#\//, '').split('/');
  const name = parts[0] || 'dashboard';
  const view = VIEWS[name] || VIEWS.dashboard;
  $('#modal-root').innerHTML = '';
  view(parts.slice(1));
  $$('#nav a').forEach(a => a.classList.toggle('active', hash.startsWith(a.dataset.nav)));
  $('#sidebar').classList.remove('open');
}
window.addEventListener('hashchange', route);

/* ===== auth ===== */
async function boot() {
  try {
    const me = await api('/api/me');
    S.user = me.user;
    await refresh();
    $('#login').classList.add('hidden');
    $('#app').classList.remove('hidden');
    route();
  } catch (e) {
    $('#login').classList.remove('hidden');
    $('#app').classList.add('hidden');
  }
}
$('#lg-btn').addEventListener('click', doLogin);
$('#lg-pass').addEventListener('keydown', e => { if (e.key === 'Enter') doLogin(); });
async function doLogin() {
  try {
    $('#lg-err').textContent = '';
    await api('/api/login', { method: 'POST', body: { username: $('#lg-user').value.trim(), password: $('#lg-pass').value } });
    await boot();
  } catch (e) { $('#lg-err').textContent = e.message; }
}
$('#logout-btn').addEventListener('click', async () => { await api('/api/logout', { method: 'POST' }); location.reload(); });
$('#menu-btn').addEventListener('click', () => $('#sidebar').classList.toggle('open'));

/* ===== dashboard ===== */
VIEWS.dashboard = async () => {
  $('#page-title').textContent = 'لوحة التحكم';
  const d = await api('/api/dashboard');
  const maxBar = Math.max(1, ...d.chart.map(c => c.total));
  const lowRows = d.lowStock.map(l => `<tr onclick="location.hash='#/products'"><td>${esc(l.product)}</td><td>${esc(l.size || '-')}</td><td class="num">${num(l.stock)}</td><td>${l.state === 'out' ? '<span class="tag bad">نافذ</span>' : '<span class="tag warn">منخفض</span>'}</td></tr>`).join('') || '<tr><td colspan="4" class="empty">كل الأصناف فوق حد الطلب</td></tr>';
  const recent = d.recent.map(s => `<tr onclick="location.hash='#/sales/${s.id}'"><td>${esc(s.number)}</td><td>${esc(s.date)}</td><td>${esc(s.customer)}</td><td class="num">${money(s.total)}</td><td class="num">${money(s.remaining)}</td><td>${s.remaining <= 0.01 ? '<span class="tag ok">مسددة</span>' : '<span class="tag warn">متبقي</span>'}</td></tr>`).join('') || '<tr><td colspan="6" class="empty">لا توجد فواتير بعد</td></tr>';
  const top = d.top.map(t => `<tr><td>${esc(t.item)}</td><td class="num">${num(t.qty)}</td><td class="num">${money(t.sales)}</td><td class="num">${money(t.profit)}</td></tr>`).join('') || '<tr><td colspan="4" class="empty">لا توجد مبيعات هذا الشهر</td></tr>';

  $('#view').innerHTML = `
  <div class="grid c4">
    ${stat('مبيعات اليوم', money(d.salesToday), d.salesTodayCount + ' فاتورة', '')}
    ${stat('مبيعات الشهر', money(d.salesMonth), 'صافي ربح إجمالي ' + money(d.grossProfit), 'good')}
    ${stat('مستحقات العملاء', money(d.custDebt), 'ديون لم تُحصَّل', 'bad')}
    ${stat('مستحقات الموردين', money(d.supDebt), 'مبالغ واجبة السداد', 'bad')}
  </div>
  <div class="grid c4" style="margin-top:14px">
    ${stat('مشتريات الشهر', money(d.purchasesMonth), '', '')}
    ${stat('مصروفات الشهر', money(d.expensesMonth), 'إيرادات أخرى ' + money(d.otherRevenueMonth), '')}
    ${stat('صافي ربح الشهر', money(d.netProfit), 'بعد المصروفات', d.netProfit >= 0 ? 'good' : 'bad')}
    ${stat('قيمة المخزون', money(d.stockValue), d.products + ' صنف — ' + d.lowStockCount + ' تحت حد الطلب', '')}
  </div>
  <div class="grid c2" style="margin-top:14px">
    <div class="card">
      <h3>مبيعات آخر 14 يوماً</h3>
      <div class="chart-wrap"><div class="bars">${d.chart.map(c => `<div class="b" style="height:${Math.max(3, c.total / maxBar * 100)}%" title="${c.date}: ${money(c.total)}"><span>${c.date.slice(5)}</span></div>`).join('')}</div></div>
    </div>
    <div class="card">
      <h3>تنبيهات المخزون</h3>
      <div class="table-wrap"><table><thead><tr><th>الصنف</th><th>المقاس</th><th class="num">الرصيد</th><th>الحالة</th></tr></thead><tbody>${lowRows}</tbody></table></div>
    </div>
  </div>
  <div class="grid c2" style="margin-top:14px">
    <div class="card">
      <h3>أحدث فواتير المبيعات</h3>
      <div class="table-wrap"><table><thead><tr><th>الفاتورة</th><th>التاريخ</th><th>العميل</th><th class="num">الإجمالي</th><th class="num">المتبقي</th><th></th></tr></thead><tbody>${recent}</tbody></table></div>
    </div>
    <div class="card">
      <h3>الأصناف الأكثر مبيعاً هذا الشهر</h3>
      <div class="table-wrap"><table><thead><tr><th>الصنف</th><th class="num">الكمية</th><th class="num">المبيعات</th><th class="num">الربح</th></tr></thead><tbody>${top}</tbody></table></div>
    </div>
  </div>`;
};
function stat(label, value, hint, cls) {
  return `<div class="card stat ${cls || ''}"><div class="label">${esc(label)}</div><div class="value">${esc(value)}</div><div class="hint">${esc(hint || '')}</div></div>`;
}

/* ===== products ===== */
VIEWS.products = async (args) => {
  if (args && args[0]) return productDetail(args[0]);
  $('#page-title').textContent = 'الأصناف والمخزون';
  const q = (VIEWS.products._q || '').toLowerCase();
  const list = S.products.filter(p => !q || (p.name + ' ' + p.sku + ' ' + (p.category || '')).toLowerCase().includes(q));
  const rows = list.map(p => {
    const total = (p.variants || []).reduce((a, v) => a + Number(v.stock || 0), 0);
    const min = Number(p.minStock || S.settings.lowStockDefault || 0);
    const st = p.type === 'service' ? '<span class="tag info">خدمة</span>' : total <= 0 ? '<span class="tag bad">نافذ</span>' : total <= min ? '<span class="tag warn">منخفض</span>' : '<span class="tag ok">متوفر</span>';
    return `<tr onclick="location.hash='#/products/${p.id}'">
      <td>${esc(p.sku || '-')}</td><td><b>${esc(p.name)}</b></td>
      <td>${p.type === 'service' ? 'خدمة' : 'منتج'}</td>
      <td>${p.type === 'service' ? '-' : (p.variants || []).length + ' مقاس'}</td>
      <td class="num">${p.type === 'service' ? '-' : num(total)}</td>
      <td class="num">${money(p.retailPrice)}</td>
      <td class="num">${money(p.wholesalePrice)}</td>
      <td>${st}</td></tr>`;
  }).join('') || `<tr><td colspan="8" class="empty">لا توجد أصناف — اضغط «صنف جديد»</td></tr>`;
  $('#view').innerHTML = `
    <div class="toolbar">
      <div class="grow"><input class="search" id="p-search" placeholder="بحث بالاسم أو الكود..." value="${esc(VIEWS.products._q || '')}"></div>
      ${can('write') ? '<button class="btn" id="p-new">+ صنف جديد</button>' : ''}
      <a class="btn ghost" href="#/reports">تقارير المخزون</a>
    </div>
    <div class="card"><div class="table-wrap"><table>
      <thead><tr><th>الكود</th><th>الاسم</th><th>النوع</th><th>المقاسات</th><th class="num">الرصيد</th><th class="num">قطاعي</th><th class="num">جملة</th><th>الحالة</th></tr></thead>
      <tbody>${rows}</tbody></table></div></div>`;
  $('#p-search').addEventListener('input', e => { VIEWS.products._q = e.target.value; VIEWS.products([]); $('#p-search').focus(); });
  const nb = $('#p-new'); if (nb) nb.addEventListener('click', () => productForm());
};

function productDetail(id) {
  const p = S.products.find(x => x.id === id);
  if (!p) { location.hash = '#/products'; return; }
  $('#page-title').textContent = p.name;
  const variants = (p.variants || []).map(v => `<tr><td>${esc(v.size || '-')}</td><td class="num">${money(v.cost)}</td><td class="num">${money(v.retailPrice)}</td><td class="num">${money(v.wholesalePrice)}</td><td class="num">${num(v.stock)}</td></tr>`).join('') || '<tr><td colspan="5" class="empty">لا توجد مقاسات</td></tr>';
  $('#view').innerHTML = `
    <div class="toolbar">
      <a class="btn ghost" href="#/products">← رجوع للأصناف</a>
      ${can('write') ? `<button class="btn" id="p-edit">تعديل الصنف</button>` : ''}
      ${can('delete') ? `<button class="btn ghost" id="p-del" style="color:#c0392b">حذف</button>` : ''}
      <a class="btn ghost" href="#/reports/item-movement?productId=${p.id}">حركة الصنف</a>
    </div>
    <div class="grid c3">
      <div class="card"><h3>بيانات الصنف</h3>
        <div class="kv">
          <b>الكود</b><span>${esc(p.sku || '-')}</span>
          <b>النوع</b><span>${p.type === 'service' ? 'خدمة' : 'منتج'}</span>
          <b>الوحدة</b><span>${esc(p.unit || '-')}</span>
          <b>التصنيف</b><span>${esc(p.category || '-')}</span>
          <b>حد الطلب</b><span>${num(p.minStock)}</span>
          <b>ملاحظات</b><span>${esc(p.notes || '-')}</span>
        </div>
      </div>
      <div class="card"><h3>المقاسات والأسعار</h3>
        <div class="table-wrap"><table><thead><tr><th>المقاس</th><th class="num">التكلفة</th><th class="num">قطاعي</th><th class="num">جملة</th><th class="num">الرصيد</th></tr></thead><tbody>${variants}</tbody></table></div>
      </div>
      <div class="card"><h3>ملخص</h3>
        <div class="kv">
          <b>إجمالي الرصيد</b><span>${p.type === 'service' ? '-' : num((p.variants || []).reduce((a, v) => a + Number(v.stock || 0), 0))}</span>
          <b>قيمة المخزون</b><span>${p.type === 'service' ? '-' : money((p.variants || []).reduce((a, v) => a + Number(v.stock || 0) * Number(v.cost || 0), 0))}</span>
          <b>سعر القطاعي</b><span>${money(p.retailPrice)}</span>
          <b>سعر الجملة</b><span>${money(p.wholesalePrice)}</span>
        </div>
      </div>
    </div>`;
  const eb = $('#p-edit'); if (eb) eb.addEventListener('click', () => productForm(p));
  const db = $('#p-del'); if (db) db.addEventListener('click', async () => {
    if (!confirm('حذف الصنف «' + p.name + '»؟')) return;
    try { await api('/api/products/' + p.id, { method: 'DELETE' }); await refresh(); toast('تم الحذف', 'ok'); location.hash = '#/products'; }
    catch (e) { toast(e.message, 'bad'); }
  });
}

function variantRow(v) {
  v = v || { size: '', cost: '', retailPrice: '', wholesalePrice: '', stock: '' };
  return `<tr class="vrow">
    <td><input class="v-size" value="${esc(v.size)}" placeholder="S / M / 40"></td>
    <td><input class="v-cost" type="number" step="0.01" value="${esc(v.cost)}"></td>
    <td><input class="v-retail" type="number" step="0.01" value="${esc(v.retailPrice)}"></td>
    <td><input class="v-whole" type="number" step="0.01" value="${esc(v.wholesalePrice)}"></td>
    <td><input class="v-stock" type="number" step="0.01" value="${esc(v.stock)}"></td>
    <td><button class="btn ghost sm v-del" type="button">×</button></td></tr>`;
}

function productForm(p) {
  const isNew = !p;
  p = p || { name: '', sku: '', type: 'product', unit: 'قطعة', category: '', cost: 0, retailPrice: 0, wholesalePrice: 0, minStock: S.settings.lowStockDefault || 5, notes: '', variants: [] };
  const m = modal({
    title: isNew ? 'صنف جديد' : 'تعديل الصنف',
    size: 'wide',
    body: `
      <div class="row">
        <div style="flex:2">${field('اسم الصنف', input('f-name', p.name))}</div>
        <div>${field('الكود', input('f-sku', p.sku))}</div>
        <div>${field('النوع', select('f-type', [{ v: 'product', t: 'منتج' }, { v: 'service', t: 'خدمة' }], p.type))}</div>
      </div>
      <div class="row">
        <div>${field('الوحدة', input('f-unit', p.unit))}</div>
        <div>${field('التصنيف', input('f-cat', p.category))}</div>
        <div>${field('حد الطلب', input('f-min', p.minStock, 'number'))}</div>
      </div>
      <div class="row">
        <div>${field('سعر الشراء', input('f-cost', p.cost, 'number'))}</div>
        <div>${field('سعر القطاعي', input('f-retail', p.retailPrice, 'number'))}</div>
        <div>${field('سعر الجملة', input('f-whole', p.wholesalePrice, 'number'))}</div>
      </div>
      <div id="variants-box">
        <div class="section-title" style="display:flex;justify-content:space-between;align-items:center">المقاسات والأسعار
          <button class="btn ghost sm" id="v-add" type="button">+ إضافة مقاس</button></div>
        <div class="table-wrap"><table class="lines-table"><thead><tr><th>المقاس</th><th>التكلفة</th><th>قطاعي</th><th>جملة</th><th>الرصيد</th><th></th></tr></thead>
        <tbody id="v-body">${(p.variants || []).map(variantRow).join('')}</tbody></table></div>
        <div style="font-size:12px;color:#8a9a96;margin-top:6px">كل مقاس له سعره ورصيده المستقل. اترك المقاس فارغاً لصنف بدون مقاسات.</div>
      </div>
      ${field('ملاحظات', `<textarea id="f-notes" rows="2">${esc(p.notes || '')}</textarea>`)}
    `,
    footer: `<button class="btn" id="f-save">حفظ</button><button class="btn ghost" data-close>إلغاء</button>`
  });
  const refreshVariantVisibility = () => { $('#variants-box').style.display = $('#f-type').value === 'service' ? 'none' : ''; };
  $('#f-type').addEventListener('change', refreshVariantVisibility);
  refreshVariantVisibility();
  $('#v-add').addEventListener('click', () => {
    $('#v-body').insertAdjacentHTML('beforeend', variantRow({ cost: $('#f-cost').value, retailPrice: $('#f-retail').value, wholesalePrice: $('#f-whole').value }));
  });
  $('#v-body').addEventListener('click', e => { if (e.target.classList.contains('v-del')) e.target.closest('tr').remove(); });
  $('#f-save').addEventListener('click', async () => {
    const variants = $$('#v-body .vrow').map(tr => ({
      size: $('.v-size', tr).value.trim(),
      cost: Number($('.v-cost', tr).value || 0),
      retailPrice: Number($('.v-retail', tr).value || 0),
      wholesalePrice: Number($('.v-whole', tr).value || 0),
      stock: Number($('.v-stock', tr).value || 0)
    }));
    const body = {
      name: $('#f-name').value.trim(), sku: $('#f-sku').value.trim(), type: $('#f-type').value,
      unit: $('#f-unit').value.trim(), category: $('#f-cat').value.trim(), minStock: Number($('#f-min').value || 0),
      cost: Number($('#f-cost').value || 0), retailPrice: Number($('#f-retail').value || 0), wholesalePrice: Number($('#f-whole').value || 0),
      notes: $('#f-notes').value, variants: $('#f-type').value === 'service' ? [] : variants
    };
    if (!body.name) return toast('اكتب اسم الصنف', 'bad');
    try {
      if (isNew) await api('/api/products', { method: 'POST', body });
      else await api('/api/products/' + p.id, { method: 'PUT', body });
      await refresh(); m.close(); toast('تم الحفظ', 'ok'); route();
    } catch (e) { toast(e.message, 'bad'); }
  });
}

/* ===== customers ===== */
VIEWS.customers = async (args) => {
  if (args && args[0]) return customerDetail(args[0]);
  $('#page-title').textContent = 'العملاء';
  const q = (VIEWS.customers._q || '').toLowerCase();
  const list = S.customers.filter(c => !q || (c.name + ' ' + (c.phone || '')).toLowerCase().includes(q));
  $('#view').innerHTML = `
    <div class="toolbar">
      <div class="grow"><input class="search" id="c-search" placeholder="بحث بالاسم أو الهاتف..." value="${esc(VIEWS.customers._q || '')}"></div>
      ${can('write') ? '<button class="btn" id="c-new">+ عميل جديد</button>' : ''}
      ${can('write') ? '<button class="btn ghost" id="c-import">استيراد من إكسل</button>' : ''}
      <a class="btn ghost" href="#/reports/customer-aging">أعمار الديون</a>
    </div>
    <div class="card"><div class="table-wrap"><table>
      <thead><tr><th>الكود</th><th>الاسم</th><th>الهاتف</th><th>نوع السعر</th><th class="num">المستحق</th><th></th></tr></thead>
      <tbody>${list.map(c => `<tr onclick="location.hash='#/customers/${c.id}'">
        <td>${esc(c.code || '-')}</td><td><b>${esc(c.name)}</b></td><td>${esc(c.phone || '-')}</td>
        <td>${c.priceType === 'wholesale' ? '<span class="tag info">جملة</span>' : 'قطاعي'}</td>
        <td class="num">${c.balance > 0 ? '<b style="color:#c0392b">' + money(c.balance) + '</b>' : money(c.balance)}</td>
        <td>${c.balance > 0.01 ? '<span class="tag warn">عليه مديونية</span>' : '<span class="tag ok">مسدد</span>'}</td></tr>`).join('') || '<tr><td colspan="6" class="empty">لا يوجد عملاء</td></tr>'}</tbody>
    </table></div></div>`;
  $('#c-search').addEventListener('input', e => { VIEWS.customers._q = e.target.value; VIEWS.customers([]); $('#c-search').focus(); });
  const nb = $('#c-new'); if (nb) nb.addEventListener('click', () => customerForm());
  const ib = $('#c-import'); if (ib) ib.addEventListener('click', () => importDialog('customers'));
};

function customerForm(c) {
  const isNew = !c;
  c = c || { name: '', phone: '', address: '', priceType: 'retail', openingBalance: 0, notes: '' };
  const m = modal({
    title: isNew ? 'عميل جديد' : 'تعديل العميل',
    body: `
      <div class="row"><div style="flex:2">${field('الاسم', input('c-name', c.name))}</div><div>${field('الهاتف', input('c-phone', c.phone))}</div></div>
      <div class="row"><div style="flex:2">${field('العنوان', input('c-addr', c.address))}</div>
        <div>${field('نوع السعر', select('c-ptype', [{ v: 'retail', t: 'قطاعي' }, { v: 'wholesale', t: 'جملة' }], c.priceType))}</div></div>
      <div class="row"><div>${field('رصيد افتتاحي', input('c-open', c.openingBalance, 'number'))}</div>
        <div style="flex:2">${field('ملاحظات', input('c-notes', c.notes))}</div></div>`,
    footer: `<button class="btn" id="c-save">حفظ</button><button class="btn ghost" data-close>إلغاء</button>`
  });
  $('#c-save').addEventListener('click', async () => {
    const body = { name: $('#c-name').value.trim(), phone: $('#c-phone').value.trim(), address: $('#c-addr').value.trim(), priceType: $('#c-ptype').value, openingBalance: Number($('#c-open').value || 0), notes: $('#c-notes').value };
    if (!body.name) return toast('اكتب اسم العميل', 'bad');
    try {
      if (isNew) await api('/api/customers', { method: 'POST', body });
      else await api('/api/customers/' + c.id, { method: 'PUT', body });
      await refresh(); m.close(); toast('تم الحفظ', 'ok'); route();
    } catch (e) { toast(e.message, 'bad'); }
  });
}

async function customerDetail(id) {
  const c = S.customers.find(x => x.id === id);
  if (!c) { location.hash = '#/customers'; return; }
  $('#page-title').textContent = c.name;
  const invs = S.sales.filter(s => s.customerId === id);
  const recs = S.receipts.filter(r => r.customerId === id);
  const rets = S.saleReturns.filter(r => r.customerId === id);
  const st = await api('/api/statement/customer/' + id);
  $('#view').innerHTML = `
    <div class="toolbar">
      <a class="btn ghost" href="#/customers">← رجوع</a>
      ${can('write') ? '<button class="btn" id="c-edit">تعديل</button>' : ''}
      ${can('payments') ? '<button class="btn gold" id="c-collect">تحصيل من العميل</button>' : ''}
      ${can('write') ? '<button class="btn" id="c-inv">فاتورة مبيعات</button>' : ''}
      <button class="btn ghost" id="c-pdf">كشف الحساب PDF</button>
      <button class="btn ghost" id="c-xls">كشف الحساب Excel</button>
    </div>
    <div class="grid c3">
      <div class="card"><h3>بيانات العميل</h3><div class="kv">
        <b>الكود</b><span>${esc(c.code || '-')}</span><b>الهاتف</b><span>${esc(c.phone || '-')}</span>
        <b>العنوان</b><span>${esc(c.address || '-')}</span><b>نوع السعر</b><span>${c.priceType === 'wholesale' ? 'جملة' : 'قطاعي'}</span>
        <b>ملاحظات</b><span>${esc(c.notes || '-')}</span></div></div>
      <div class="card stat ${c.balance > 0 ? 'bad' : 'good'}"><div class="label">المستحق على العميل</div><div class="value">${money(c.balance)}</div>
        <div class="hint">${invs.length} فاتورة — ${recs.length} سند تحصيل</div></div>
      <div class="card"><h3>ملخص</h3><div class="kv">
        <b>إجمالي المبيعات</b><span>${money(invs.reduce((a, s) => a + Number(s.total), 0))}</span>
        <b>المحصَّل</b><span>${money(invs.reduce((a, s) => a + Number(s.paid), 0) + recs.reduce((a, r) => a + Number(r.amount), 0))}</span>
        <b>مرتجعات</b><span>${money(rets.reduce((a, r) => a + Number(r.total), 0))}</span></div></div>
    </div>
    <div class="section-title">كشف الحساب</div>
    <div class="card"><div class="table-wrap"><table>
      <thead><tr>${st.columns.map(c2 => `<th class="${c2.type === 'money' ? 'num' : ''}">${esc(c2.title)}</th>`).join('')}</tr></thead>
      <tbody>${st.rows.map(r => `<tr>${st.columns.map(c2 => `<td class="${c2.type === 'money' ? 'num' : ''}">${c2.type === 'money' ? money(r[c2.key]) : esc(r[c2.key] == null ? '' : r[c2.key])}</td>`).join('')}</tr>`).join('') || `<tr><td colspan="${st.columns.length}" class="empty">لا توجد حركات</td></tr>`}</tbody>
      ${st.totals ? `<tfoot><tr style="font-weight:700;background:#f6faf9">${st.columns.map(c2 => `<td class="${c2.type === 'money' ? 'num' : ''}">${c2.type === 'money' ? money(st.totals[c2.key]) : esc(st.totals[c2.key] || '')}</td>`).join('')}</tr></tfoot>` : ''}
    </table></div></div>
    <div class="section-title">فواتير المبيعات</div>
    <div class="card"><div class="table-wrap"><table>
      <thead><tr><th>الفاتورة</th><th>التاريخ</th><th class="num">الإجمالي</th><th class="num">المدفوع</th><th class="num">المتبقي</th></tr></thead>
      <tbody>${invs.map(s => `<tr onclick="location.hash='#/sales/${s.id}'"><td>${esc(s.number)}</td><td>${esc(s.date)}</td><td class="num">${money(s.total)}</td><td class="num">${money(s.paid)}</td><td class="num">${money(s.remaining)}</td></tr>`).join('') || '<tr><td colspan="5" class="empty">لا توجد فواتير</td></tr>'}</tbody>
    </table></div></div>`;
  const eb = $('#c-edit'); if (eb) eb.addEventListener('click', () => customerForm(c));
  const cb = $('#c-collect'); if (cb) cb.addEventListener('click', () => receiptForm(c));
  const ib = $('#c-inv'); if (ib) ib.addEventListener('click', () => { location.hash = '#/sales/new?customer=' + c.id; });
  $('#c-pdf').addEventListener('click', () => window.open('/api/statement/customer/' + c.id + '.pdf', '_blank'));
  $('#c-xls').addEventListener('click', () => { location.href = '/api/statement/customer/' + c.id + '.xlsx'; });
}

function receiptForm(c) {
  const m = modal({
    title: 'سند قبض — ' + c.name,
    size: 'narrow',
    body: `
      <div class="card" style="background:#f6faf9;margin-bottom:12px"><b>المستحق الحالي:</b> ${money(c.balance)}</div>
      ${field('المبلغ', input('r-amt', c.balance > 0 ? c.balance : 0, 'number', 'step="0.01"'))}
      <div class="row"><div>${field('التاريخ', input('r-date', today(), 'date'))}</div>
      <div>${field('طريقة الدفع', select('r-method', [{ v: 'نقدي', t: 'نقدي' }, { v: 'تحويل بنكي', t: 'تحويل بنكي' }, { v: 'شيك', t: 'شيك' }, { v: 'محفظة', t: 'محفظة إلكترونية' }], 'نقدي'))}</div></div>
      ${field('ملاحظات', input('r-notes', ''))}
      <div style="font-size:12px;color:#8a9a96">يتم توزيع المبلغ تلقائياً على أقدم الفواتير غير المسددة.</div>`,
    footer: `<button class="btn" id="r-save">حفظ السند</button><button class="btn ghost" data-close>إلغاء</button>`
  });
  $('#r-save').addEventListener('click', async () => {
    try {
      const rec = await api('/api/receipts', { method: 'POST', body: { customerId: c.id, amount: Number($('#r-amt').value || 0), date: $('#r-date').value, method: $('#r-method').value, notes: $('#r-notes').value } });
      await refresh(); m.close(); toast('تم تسجيل ' + rec.number, 'ok'); route();
    } catch (e) { toast(e.message, 'bad'); }
  });
}

/* ===== suppliers ===== */
VIEWS.suppliers = async (args) => {
  if (args && args[0]) return supplierDetail(args[0]);
  $('#page-title').textContent = 'الموردون';
  const q = (VIEWS.suppliers._q || '').toLowerCase();
  const list = S.suppliers.filter(c => !q || (c.name + ' ' + (c.phone || '')).toLowerCase().includes(q));
  $('#view').innerHTML = `
    <div class="toolbar">
      <div class="grow"><input class="search" id="s-search" placeholder="بحث..." value="${esc(VIEWS.suppliers._q || '')}"></div>
      ${can('write') ? '<button class="btn" id="s-new">+ مورد جديد</button>' : ''}
      ${can('write') ? '<button class="btn ghost" id="s-import">استيراد من إكسل</button>' : ''}
      <a class="btn ghost" href="#/reports/supplier-aging">أرصدة الموردين</a>
    </div>
    <div class="card"><div class="table-wrap"><table>
      <thead><tr><th>الكود</th><th>الاسم</th><th>الهاتف</th><th class="num">المستحق له</th><th></th></tr></thead>
      <tbody>${list.map(s => `<tr onclick="location.hash='#/suppliers/${s.id}'">
        <td>${esc(s.code || '-')}</td><td><b>${esc(s.name)}</b></td><td>${esc(s.phone || '-')}</td>
        <td class="num">${money(s.balance)}</td>
        <td>${s.balance > 0.01 ? '<span class="tag warn">علينا مديونية</span>' : '<span class="tag ok">مسدد</span>'}</td></tr>`).join('') || '<tr><td colspan="5" class="empty">لا يوجد موردون</td></tr>'}</tbody>
    </table></div></div>`;
  $('#s-search').addEventListener('input', e => { VIEWS.suppliers._q = e.target.value; VIEWS.suppliers([]); $('#s-search').focus(); });
  const nb = $('#s-new'); if (nb) nb.addEventListener('click', () => supplierForm());
  const ib = $('#s-import'); if (ib) ib.addEventListener('click', () => importDialog('suppliers'));
};

function supplierForm(s) {
  const isNew = !s;
  s = s || { name: '', phone: '', address: '', openingBalance: 0, notes: '' };
  const m = modal({
    title: isNew ? 'مورد جديد' : 'تعديل المورد',
    body: `<div class="row"><div style="flex:2">${field('الاسم', input('s-name', s.name))}</div><div>${field('الهاتف', input('s-phone', s.phone))}</div></div>
      <div class="row"><div style="flex:2">${field('العنوان', input('s-addr', s.address))}</div><div>${field('رصيد افتتاحي', input('s-open', s.openingBalance, 'number'))}</div></div>
      ${field('ملاحظات', input('s-notes', s.notes))}`,
    footer: `<button class="btn" id="s-save">حفظ</button><button class="btn ghost" data-close>إلغاء</button>`
  });
  $('#s-save').addEventListener('click', async () => {
    const body = { name: $('#s-name').value.trim(), phone: $('#s-phone').value.trim(), address: $('#s-addr').value.trim(), openingBalance: Number($('#s-open').value || 0), notes: $('#s-notes').value };
    if (!body.name) return toast('اكتب اسم المورد', 'bad');
    try {
      if (isNew) await api('/api/suppliers', { method: 'POST', body });
      else await api('/api/suppliers/' + s.id, { method: 'PUT', body });
      await refresh(); m.close(); toast('تم الحفظ', 'ok'); route();
    } catch (e) { toast(e.message, 'bad'); }
  });
}

async function supplierDetail(id) {
  const s = S.suppliers.find(x => x.id === id);
  if (!s) { location.hash = '#/suppliers'; return; }
  $('#page-title').textContent = s.name;
  const purs = S.purchases.filter(p => p.supplierId === id);
  const pays = S.payments.filter(p => p.supplierId === id);
  const st = await api('/api/statement/supplier/' + id);
  $('#view').innerHTML = `
    <div class="toolbar">
      <a class="btn ghost" href="#/suppliers">← رجوع</a>
      ${can('write') ? '<button class="btn" id="s-edit">تعديل</button>' : ''}
      ${can('payments') ? '<button class="btn gold" id="s-pay">سداد للمورد</button>' : ''}
      ${can('write') ? '<button class="btn" id="s-pur">فاتورة مشتريات</button>' : ''}
      <button class="btn ghost" id="s-pdf">كشف الحساب PDF</button>
      <button class="btn ghost" id="s-xls">كشف الحساب Excel</button>
    </div>
    <div class="grid c3">
      <div class="card"><h3>بيانات المورد</h3><div class="kv">
        <b>الكود</b><span>${esc(s.code || '-')}</span><b>الهاتف</b><span>${esc(s.phone || '-')}</span>
        <b>العنوان</b><span>${esc(s.address || '-')}</span><b>ملاحظات</b><span>${esc(s.notes || '-')}</span></div></div>
      <div class="card stat ${s.balance > 0 ? 'bad' : 'good'}"><div class="label">المستحق للمورد</div><div class="value">${money(s.balance)}</div>
        <div class="hint">${purs.length} فاتورة مشتريات — ${pays.length} سند صرف</div></div>
      <div class="card"><h3>ملخص</h3><div class="kv">
        <b>إجمالي المشتريات</b><span>${money(purs.reduce((a, p) => a + Number(p.total), 0))}</span>
        <b>المسدَّد</b><span>${money(purs.reduce((a, p) => a + Number(p.paid), 0) + pays.reduce((a, p) => a + Number(p.amount), 0))}</span></div></div>
    </div>
    <div class="section-title">كشف الحساب</div>
    <div class="card"><div class="table-wrap"><table>
      <thead><tr>${st.columns.map(c2 => `<th class="${c2.type === 'money' ? 'num' : ''}">${esc(c2.title)}</th>`).join('')}</tr></thead>
      <tbody>${st.rows.map(r => `<tr>${st.columns.map(c2 => `<td class="${c2.type === 'money' ? 'num' : ''}">${c2.type === 'money' ? money(r[c2.key]) : esc(r[c2.key] == null ? '' : r[c2.key])}</td>`).join('')}</tr>`).join('') || `<tr><td colspan="${st.columns.length}" class="empty">لا توجد حركات</td></tr>`}</tbody>
      ${st.totals ? `<tfoot><tr style="font-weight:700;background:#f6faf9">${st.columns.map(c2 => `<td class="${c2.type === 'money' ? 'num' : ''}">${c2.type === 'money' ? money(st.totals[c2.key]) : esc(st.totals[c2.key] || '')}</td>`).join('')}</tr></tfoot>` : ''}
    </table></div></div>
    <div class="section-title">فواتير المشتريات</div>
    <div class="card"><div class="table-wrap"><table>
      <thead><tr><th>الفاتورة</th><th>التاريخ</th><th class="num">الإجمالي</th><th class="num">المدفوع</th><th class="num">المتبقي</th></tr></thead>
      <tbody>${purs.map(p => `<tr onclick="location.hash='#/purchases/${p.id}'"><td>${esc(p.number)}</td><td>${esc(p.date)}</td><td class="num">${money(p.total)}</td><td class="num">${money(p.paid)}</td><td class="num">${money(p.remaining)}</td></tr>`).join('') || '<tr><td colspan="5" class="empty">لا توجد فواتير</td></tr>'}</tbody>
    </table></div></div>`;
  const eb = $('#s-edit'); if (eb) eb.addEventListener('click', () => supplierForm(s));
  const pb = $('#s-pay'); if (pb) pb.addEventListener('click', () => supplierPayForm(s));
  const ib = $('#s-pur'); if (ib) ib.addEventListener('click', () => { location.hash = '#/purchases/new?supplier=' + s.id; });
  $('#s-pdf').addEventListener('click', () => window.open('/api/statement/supplier/' + s.id + '.pdf', '_blank'));
  $('#s-xls').addEventListener('click', () => { location.href = '/api/statement/supplier/' + s.id + '.xlsx'; });
}

function supplierPayForm(s) {
  const m = modal({
    title: 'سند صرف — ' + s.name, size: 'narrow',
    body: `<div class="card" style="background:#f6faf9;margin-bottom:12px"><b>المستحق للمورد:</b> ${money(s.balance)}</div>
      ${field('المبلغ', input('p-amt', s.balance > 0 ? s.balance : 0, 'number', 'step="0.01"'))}
      <div class="row"><div>${field('التاريخ', input('p-date', today(), 'date'))}</div>
      <div>${field('طريقة الدفع', select('p-method', [{ v: 'نقدي', t: 'نقدي' }, { v: 'تحويل بنكي', t: 'تحويل بنكي' }, { v: 'شيك', t: 'شيك' }], 'نقدي'))}</div></div>
      ${field('ملاحظات', input('p-notes', ''))}`,
    footer: `<button class="btn" id="p-save">حفظ السند</button><button class="btn ghost" data-close>إلغاء</button>`
  });
  $('#p-save').addEventListener('click', async () => {
    try {
      const p = await api('/api/payments', { method: 'POST', body: { supplierId: s.id, amount: Number($('#p-amt').value || 0), date: $('#p-date').value, method: $('#p-method').value, notes: $('#p-notes').value } });
      await refresh(); m.close(); toast('تم تسجيل ' + p.number, 'ok'); route();
    } catch (e) { toast(e.message, 'bad'); }
  });
}

/* ===== sales ===== */
function productOptions() {
  const opts = [];
  S.products.filter(p => p.active !== false).forEach(p => {
    if (p.type === 'service') opts.push({ v: p.id + '|', t: p.name + ' (خدمة)' });
    else (p.variants || []).forEach(v => opts.push({ v: p.id + '|' + v.id, t: p.name + (v.size ? ' - ' + v.size : '') + ' — رصيد ' + num(v.stock) }));
  });
  return opts;
}
function priceOf(pid, vid, priceType) {
  const p = S.products.find(x => x.id === pid);
  if (!p) return { price: 0, cost: 0 };
  const v = (p.variants || []).find(x => x.id === vid);
  const price = priceType === 'wholesale' ? (v ? v.wholesalePrice : p.wholesalePrice) : (v ? v.retailPrice : p.retailPrice);
  return { price: Number(price || 0), cost: Number((v ? v.cost : p.cost) || 0) };
}

function saleReturnedQty(saleId, index, line) {
  let q = 0;
  S.saleReturns.filter(r => r.saleId === saleId).forEach(r => (r.lines || []).forEach(l => {
    if (l.lineIndex != null) { if (Number(l.lineIndex) === Number(index)) q += Number(l.qty || 0); }
    else if (line && l.productId === line.productId && (l.variantId || null) === (line.variantId || null) && l.name === line.name) q += Number(l.qty || 0);
  }));
  return Math.round(q * 100) / 100;
}
function purchaseReturnedQty(purchaseId, index, line) {
  let q = 0;
  S.purchaseReturns.filter(r => r.purchaseId === purchaseId).forEach(r => (r.lines || []).forEach(l => {
    if (l.lineIndex != null) { if (Number(l.lineIndex) === Number(index)) q += Number(l.qty || 0); }
    else if (line && l.productId === line.productId && (l.variantId || null) === (line.variantId || null) && l.name === line.name) q += Number(l.qty || 0);
  }));
  return Math.round(q * 100) / 100;
}

VIEWS.sales = async (args) => {
  const first = (args && args[0]) || '';
  if (first.startsWith('new')) return saleForm(null, first);
  if (first) return saleDetail(first);
  $('#page-title').textContent = 'المبيعات';
  const q = (VIEWS.sales._q || '').toLowerCase();
  const list = S.sales.filter(s => {
    const c = S.customers.find(x => x.id === s.customerId);
    return !q || (s.number + ' ' + (c ? c.name : '')).toLowerCase().includes(q);
  });
  const total = list.reduce((a, s) => a + Number(s.total), 0);
  const unpaid = list.reduce((a, s) => a + Number(s.remaining), 0);
  $('#view').innerHTML = `
    <div class="toolbar">
      <div class="grow"><input class="search" id="sa-search" placeholder="بحث برقم الفاتورة أو العميل..." value="${esc(VIEWS.sales._q || '')}"></div>
      ${can('write') ? '<button class="btn" id="sa-new">+ فاتورة مبيعات</button>' : ''}
      <a class="btn ghost" href="#/reports/sales-detail">تقرير تفصيلي</a>
    </div>
    <div class="grid c3" style="margin-bottom:14px">
      ${stat('إجمالي المبيعات', money(total), list.length + ' فاتورة', 'good')}
      ${stat('غير محصَّل', money(unpaid), 'متبقي على العملاء', 'bad')}
      ${stat('المحصَّل', money(total - unpaid), 'دفعات وسندات', '')}
    </div>
    <div class="card"><div class="table-wrap"><table>
      <thead><tr><th>الفاتورة</th><th>التاريخ</th><th>العميل</th><th>نوع السعر</th><th class="num">الإجمالي</th><th class="num">المدفوع</th><th class="num">المتبقي</th><th>الحالة</th></tr></thead>
      <tbody>${list.map(s => {
        const c = S.customers.find(x => x.id === s.customerId);
        return `<tr onclick="location.hash='#/sales/${s.id}'">
          <td><b>${esc(s.number)}</b></td><td>${esc(s.date)}</td><td>${esc(c ? c.name : '-')}</td>
          <td>${s.priceType === 'wholesale' ? '<span class="tag info">جملة</span>' : 'قطاعي'}</td>
          <td class="num">${money(s.total)}</td><td class="num">${money(s.paid)}</td><td class="num">${money(s.remaining)}</td>
          <td>${s.remaining <= 0.01 ? '<span class="tag ok">مسددة</span>' : s.paid > 0 ? '<span class="tag warn">جزئية</span>' : '<span class="tag bad">غير مسددة</span>'}</td></tr>`;
      }).join('') || '<tr><td colspan="8" class="empty">لا توجد فواتير — اضغط «فاتورة مبيعات»</td></tr>'}</tbody>
    </table></div></div>`;
  $('#sa-search').addEventListener('input', e => { VIEWS.sales._q = e.target.value; VIEWS.sales([]); $('#sa-search').focus(); });
  const nb = $('#sa-new'); if (nb) nb.addEventListener('click', () => saleForm());
};

function quickCustomerForm(onSaved) {
  const m = modal({
    title: 'إضافة عميل جديد', size: 'narrow',
    body: `<div class="row"><div style="flex:2">${field('اسم العميل', input('qc-name', ''))}</div><div>${field('الهاتف', input('qc-phone', ''))}</div></div>
      <div class="row"><div>${field('نوع السعر', select('qc-ptype', [{ v: 'retail', t: 'قطاعي' }, { v: 'wholesale', t: 'جملة' }], 'retail'))}</div>
      <div>${field('رصيد افتتاحي', input('qc-open', 0, 'number', 'step="0.01"'))}</div></div>
      <div style="font-size:12px;color:#8a9a96">يُضاف العميل ويُختار في الفاتورة فوراً، بدون ما تسيب الشاشة.</div>`,
    footer: `<button class="btn" id="qc-save">حفظ واختيار</button><button class="btn ghost" data-close>إلغاء</button>`
  });
  setTimeout(() => { const el = $('#qc-name'); if (el) el.focus(); }, 30);
  $('#qc-save').addEventListener('click', async () => {
    const body = { name: $('#qc-name').value.trim(), phone: $('#qc-phone').value.trim(), priceType: $('#qc-ptype').value, openingBalance: Number($('#qc-open').value || 0) };
    if (!body.name) return toast('اكتب اسم العميل', 'bad');
    try {
      const created = await api('/api/customers', { method: 'POST', body });
      await refresh(); m.close(); toast('تمت إضافة العميل ' + created.name, 'ok');
      onSaved(S.customers.find(x => x.id === created.id) || created);
    } catch (e) { toast(e.message, 'bad'); }
  });
}

function quickSupplierForm(onSaved) {
  const m = modal({
    title: 'إضافة مورد جديد', size: 'narrow',
    body: `<div class="row"><div style="flex:2">${field('اسم المورد', input('qs-name', ''))}</div><div>${field('الهاتف', input('qs-phone', ''))}</div></div>
      <div class="row"><div style="flex:2">${field('العنوان', input('qs-addr', ''))}</div>
      <div>${field('رصيد افتتاحي', input('qs-open', 0, 'number', 'step="0.01"'))}</div></div>
      <div style="font-size:12px;color:#8a9a96">يُضاف المورد ويُختار في فاتورة المشتريات فوراً.</div>`,
    footer: `<button class="btn" id="qs-save">حفظ واختيار</button><button class="btn ghost" data-close>إلغاء</button>`
  });
  setTimeout(() => { const el = $('#qs-name'); if (el) el.focus(); }, 30);
  $('#qs-save').addEventListener('click', async () => {
    const body = { name: $('#qs-name').value.trim(), phone: $('#qs-phone').value.trim(), address: $('#qs-addr').value.trim(), openingBalance: Number($('#qs-open').value || 0) };
    if (!body.name) return toast('اكتب اسم المورد', 'bad');
    try {
      const created = await api('/api/suppliers', { method: 'POST', body });
      await refresh(); m.close(); toast('تمت إضافة المورد ' + created.name, 'ok');
      onSaved(S.suppliers.find(x => x.id === created.id) || created);
    } catch (e) { toast(e.message, 'bad'); }
  });
}

function lineRowHtml(priceType) {
  return `<tr class="lrow">
    <td style="min-width:220px"><select class="l-prod">${['<option value="">— اختر الصنف —</option>'].concat(productOptions().map(o => `<option value="${o.v}">${esc(o.t)}</option>`)).join('')}</select></td>
    <td style="width:80px"><input class="l-qty" type="number" min="0" step="1" value="1"></td>
    <td style="width:100px"><input class="l-price" type="number" step="0.01" value="0"></td>
    <td style="width:90px"><input class="l-disc" type="number" step="0.01" value="0"></td>
    <td style="width:110px" class="num l-total">0.00</td>
    <td style="width:40px"><button class="btn ghost sm l-del" type="button">×</button></td>
  </tr>`;
}

function saleForm(sale, arg) {
  const editing = !!sale;
  const preCust = arg && arg.includes('customer=') ? arg.split('customer=')[1] : '';
  sale = sale || { customerId: preCust || '', date: today(), priceType: 'retail', lines: [], discountTotal: 0, notes: '' };
  $('#page-title').textContent = editing ? 'تعديل فاتورة ' + sale.number : 'فاتورة مبيعات جديدة';
  const custOpts = S.customers.map(c => ({ v: c.id, t: c.name + (c.balance > 0 ? ' — مستحق ' + money(c.balance) : '') }));
  $('#view').innerHTML = `
    <div class="toolbar"><a class="btn ghost" href="#/sales">← رجوع</a></div>
    <div class="card">
      <div class="row">
        <div style="flex:2">${field('العميل', `<div style="display:flex;gap:6px;align-items:stretch"><div style="flex:1">${select('i-cust', [{ v: '', t: '— اختر العميل —' }].concat(custOpts), sale.customerId)}</div>${can('write') ? '<button class="btn ghost sm" id="i-cust-add" type="button" style="white-space:nowrap;padding:0 14px;font-size:13px">+ عميل جديد</button>' : ''}</div>`)}</div>
        <div>${field('التاريخ', input('i-date', sale.date, 'date'))}</div>
        <div>${field('نوع السعر', select('i-ptype', [{ v: 'retail', t: 'قطاعي' }, { v: 'wholesale', t: 'جملة' }], sale.priceType))}</div>
      </div>
      <div class="section-title" style="display:flex;justify-content:space-between;align-items:center">الأصناف
        <button class="btn ghost sm" id="l-add" type="button">+ إضافة بند</button></div>
      <div class="table-wrap"><table class="lines-table"><thead><tr><th>الصنف</th><th>الكمية</th><th>السعر</th><th>الخصم</th><th>الإجمالي</th><th></th></tr></thead>
        <tbody id="l-body">${(sale.lines || []).map(l => {
          const row = lineRowHtml(sale.priceType);
          return row;
        }).join('') || lineRowHtml(sale.priceType)}</tbody></table></div>
      <div class="row" style="margin-top:14px">
        <div>${field('خصم على الفاتورة', input('i-disc', sale.discountTotal || 0, 'number', 'step="0.01"'))}</div>
        <div>${field('المدفوع الآن', input('i-paid', editing ? 0 : '', 'number', 'step="0.01"'))}</div>
        <div>${field('طريقة الدفع', select('i-method', [{ v: 'نقدي', t: 'نقدي' }, { v: 'تحويل بنكي', t: 'تحويل بنكي' }, { v: 'شيك', t: 'شيك' }, { v: 'آجل', t: 'آجل (على الحساب)' }], 'نقدي'))}</div>
      </div>
      <div class="row" style="align-items:center">
        <div style="flex:2">${field('ملاحظات', input('i-notes', sale.notes))}</div>
        <div style="display:flex;gap:8px;align-items:flex-end;padding-bottom:12px">
          <button class="btn ghost sm" id="i-full" type="button">دفع كامل</button>
          <button class="btn ghost sm" id="i-half" type="button">نصف المبلغ</button>
          <button class="btn ghost sm" id="i-none" type="button">آجل بالكامل</button>
        </div>
      </div>
      <div class="totals-box"><table>
        <tr><td>الإجمالي قبل الخصم</td><td class="num" id="t-sub">0.00</td></tr>
        <tr><td>الخصم</td><td class="num" id="t-disc">0.00</td></tr>
        <tr><td>الضريبة (${num(S.settings.vatRate || 0)}%)</td><td class="num" id="t-vat">0.00</td></tr>
        <tr class="grand"><td>الإجمالي المستحق</td><td class="num" id="t-total">0.00</td></tr>
      </table></div>
      <div class="toolbar" style="margin-top:16px">
        <button class="btn" id="i-save">${editing ? 'حفظ التعديل' : 'حفظ الفاتورة'}</button>
        <button class="btn ghost" onclick="location.hash='#/sales'">إلغاء</button>
      </div>
    </div>`;

  // prefill existing lines
  const body = $('#l-body');
  if ((sale.lines || []).length) {
    body.innerHTML = '';
    sale.lines.forEach(l => {
      body.insertAdjacentHTML('beforeend', lineRowHtml(sale.priceType));
      const tr = body.lastElementChild;
      $('.l-prod', tr).value = l.productId + '|' + (l.variantId || '');
      $('.l-qty', tr).value = l.qty;
      $('.l-price', tr).value = l.price;
      $('.l-disc', tr).value = l.discount || 0;
    });
  }
  const recalc = () => {
    let sub = 0;
    $$('#l-body .lrow').forEach(tr => {
      const qty = Number($('.l-qty', tr).value || 0);
      const price = Number($('.l-price', tr).value || 0);
      const disc = Number($('.l-disc', tr).value || 0);
      const t = qty * price - disc;
      sub += t;
      $('.l-total', tr).textContent = money(t);
    });
    const disc = Number($('#i-disc').value || 0);
    const vat = Math.max(0, sub - disc) * Number(S.settings.vatRate || 0) / 100;
    $('#t-sub').textContent = money(sub);
    $('#t-disc').textContent = money(disc);
    $('#t-vat').textContent = money(vat);
    $('#t-total').textContent = money(sub - disc + vat);
    return { sub, disc, vat, total: sub - disc + vat };
  };
  const setPrices = () => {
    const pt = $('#i-ptype').value;
    $$('#l-body .lrow').forEach(tr => {
      const v = $('.l-prod', tr).value;
      if (!v) return;
      const [pid, vid] = v.split('|');
      const pr = priceOf(pid, vid, pt);
      if (Number($('.l-price', tr).value || 0) === 0) $('.l-price', tr).value = pr.price;
    });
    recalc();
  };
  body.addEventListener('input', recalc);
  body.addEventListener('change', e => {
    const tr = e.target.closest('.lrow');
    if (e.target.classList.contains('l-prod')) {
      const v = e.target.value;
      if (v) {
        const [pid, vid] = v.split('|');
        const pr = priceOf(pid, vid, $('#i-ptype').value);
        $('.l-price', tr).value = pr.price;
      }
      recalc();
    }
  });
  body.addEventListener('click', e => {
    if (e.target.classList.contains('l-del')) {
      if ($$('#l-body .lrow').length > 1) e.target.closest('tr').remove();
      else { e.target.closest('tr').querySelector('.l-prod').value = ''; }
      recalc();
    }
  });
  $('#l-add').addEventListener('click', () => { body.insertAdjacentHTML('beforeend', lineRowHtml($('#i-ptype').value)); recalc(); });
  $('#i-ptype').addEventListener('change', () => { $$('#l-body .lrow').forEach(tr => { $('.l-price', tr).value = 0; }); setPrices(); });
  $('#i-cust').addEventListener('change', () => {
    const c = S.customers.find(x => x.id === $('#i-cust').value);
    if (c) { $('#i-ptype').value = c.priceType || 'retail'; $$('#l-body .lrow').forEach(tr => { $('.l-price', tr).value = 0; }); setPrices(); }
  });
  const custAdd = $('#i-cust-add');
  if (custAdd) custAdd.addEventListener('click', () => quickCustomerForm(c => {
    const sel = $('#i-cust');
    if (sel) {
      sel.insertAdjacentHTML('beforeend', `<option value="${esc(c.id)}">${esc(c.name)}</option>`);
      sel.value = c.id;
    }
    $('#i-ptype').value = c.priceType || 'retail';
    $$('#l-body .lrow').forEach(tr => { $('.l-price', tr).value = 0; });
    setPrices();
  }));
  $('#i-disc').addEventListener('input', recalc);
  $('#i-full').addEventListener('click', () => { $('#i-paid').value = recalc().total.toFixed(2); });
  $('#i-half').addEventListener('click', () => { $('#i-paid').value = (recalc().total / 2).toFixed(2); });
  $('#i-none').addEventListener('click', () => { $('#i-paid').value = 0; $('#i-method').value = 'آجل'; });
  recalc();
  $('#i-save').addEventListener('click', async () => {
    const lines = $$('#l-body .lrow').map(tr => {
      const v = $('.l-prod', tr).value;
      if (!v) return null;
      const [pid, vid] = v.split('|');
      const p = S.products.find(x => x.id === pid);
      const vr = (p.variants || []).find(x => x.id === vid);
      return {
        productId: pid, variantId: vid || null, name: p.name, size: vr ? vr.size : '',
        qty: Number($('.l-qty', tr).value || 0), price: Number($('.l-price', tr).value || 0),
        discount: Number($('.l-disc', tr).value || 0), cost: Number((vr ? vr.cost : p.cost) || 0)
      };
    }).filter(Boolean);
    if (!$('#i-cust').value) return toast('اختر العميل', 'bad');
    if (!lines.length) return toast('أضف صنفاً واحداً على الأقل', 'bad');
    const body = {
      customerId: $('#i-cust').value, date: $('#i-date').value, priceType: $('#i-ptype').value,
      lines, discountTotal: Number($('#i-disc').value || 0), notes: $('#i-notes').value,
      payment: { amount: Number($('#i-paid').value || 0), method: $('#i-method').value }
    };
    try {
      let saved;
      if (editing) saved = await api('/api/sales/' + sale.id, { method: 'PUT', body });
      else saved = await api('/api/sales', { method: 'POST', body });
      await refresh(); toast('تم حفظ الفاتورة ' + saved.number, 'ok'); location.hash = '#/sales/' + saved.id;
    } catch (e) { toast(e.message, 'bad'); }
  });
}

function saleDetail(id) {
  const s = S.sales.find(x => x.id === id);
  if (!s) { location.hash = '#/sales'; return; }
  const c = S.customers.find(x => x.id === s.customerId);
  const rets = S.saleReturns.filter(r => r.saleId === s.id);
  $('#page-title').textContent = 'فاتورة ' + s.number;
  $('#view').innerHTML = `
    <div class="toolbar">
      <a class="btn ghost" href="#/sales">← رجوع</a>
      <button class="btn ghost" id="d-pdf">طباعة / PDF</button>
      ${can('payments') && s.remaining > 0.01 ? '<button class="btn gold" id="d-pay">تسجيل دفعة</button>' : ''}
      ${can('write') ? '<button class="btn ghost" id="d-ret">مرتجع من الفاتورة</button>' : ''}
      ${can('delete') ? '<button class="btn ghost" id="d-del" style="color:#c0392b">حذف</button>' : ''}
    </div>
    <div class="card">
      <div class="doc-head">
        <div class="kv">
          <b>الفاتورة</b><span><b>${esc(s.number)}</b></span>
          <b>التاريخ</b><span>${esc(s.date)}</span>
          <b>العميل</b><span><a href="#/customers/${s.customerId}">${esc(c ? c.name : '-')}</a></span>
          <b>الهاتف</b><span>${esc(c ? c.phone : '-')}</span>
          <b>نوع السعر</b><span>${s.priceType === 'wholesale' ? 'جملة' : 'قطاعي'}</span>
          <b>أنشأها</b><span>${esc(s.createdBy || '-')}</span>
        </div>
        <div class="stat ${s.remaining > 0.01 ? 'bad' : 'good'}" style="min-width:220px">
          <div class="label">المتبقي على العميل</div><div class="value">${money(s.remaining)}</div>
          <div class="hint">من إجمالي ${money(s.total)}${s.returnedCredit > 0 ? ' — مرتجع على الحساب ' + money(s.returnedCredit) : ''}</div>
        </div>
      </div>
      <div class="table-wrap"><table>
        <thead><tr><th>الصنف</th><th>المقاس</th><th class="num">الكمية</th><th class="num">السعر</th><th class="num">الخصم</th><th class="num">الإجمالي</th><th class="num">التكلفة</th><th class="num">الربح</th></tr></thead>
        <tbody>${s.lines.map(l => `<tr><td>${esc(l.name)}</td><td>${esc(l.size || '-')}</td><td class="num">${num(l.qty)}</td><td class="num">${money(l.price)}</td><td class="num">${money(l.discount || 0)}</td><td class="num">${money(l.qty * l.price - (l.discount || 0))}</td><td class="num">${money(l.qty * (l.cost || 0))}</td><td class="num">${money(l.qty * l.price - (l.discount || 0) - l.qty * (l.cost || 0))}</td></tr>`).join('')}</tbody>
        <tfoot>
          <tr><td colspan="5">الإجمالي قبل الخصم</td><td class="num">${money(s.sub)}</td><td colspan="2"></td></tr>
          <tr><td colspan="5">خصم الفاتورة</td><td class="num">${money(s.discountTotal || 0)}</td><td colspan="2"></td></tr>
          <tr><td colspan="5">الضريبة</td><td class="num">${money(s.vat || 0)}</td><td colspan="2"></td></tr>
          <tr style="font-weight:700"><td colspan="5">الإجمالي المستحق</td><td class="num">${money(s.total)}</td><td colspan="2"></td></tr>
        </tfoot></table></div>
      <div class="section-title">الدفعات</div>
      <div class="table-wrap"><table>
        <thead><tr><th>التاريخ</th><th>المبلغ</th><th>الطريقة</th><th>ملاحظات</th></tr></thead>
        <tbody>${(s.payments || []).map(p => `<tr><td>${esc(p.date)}</td><td class="num">${money(p.amount)}</td><td>${esc(p.method || 'نقدي')}</td><td>${esc(p.note || '')}</td></tr>`).join('') || '<tr><td colspan="4" class="empty">لا توجد دفعات — الفاتورة آجلة</td></tr>'}</tbody>
      </table></div>
      ${rets.length ? `<div class="section-title">مرتجعات على هذه الفاتورة</div>
      <div class="table-wrap"><table>
        <thead><tr><th>المستند</th><th>التاريخ</th><th>الأصناف</th><th class="num">القيمة</th><th>التسوية</th></tr></thead>
        <tbody>${rets.map(r => `<tr onclick="location.hash='#/returns/sale/${r.id}'"><td><b>${esc(r.number)}</b></td><td>${esc(r.date)}</td><td>${esc((r.lines || []).map(l => l.name + (l.size ? ' ' + l.size : '') + ' ×' + num(l.qty)).join('، '))}</td><td class="num">${money(r.total)}</td><td>${r.refundMethod === 'cash' ? 'استرداد نقدي' : 'على الحساب'}</td></tr>`).join('')}</tbody>
      </table></div>` : ''}
      ${s.notes ? `<p style="margin-top:12px;color:#5b6b67">ملاحظات: ${esc(s.notes)}</p>` : ''}
    </div>`;
  $('#d-pdf').addEventListener('click', () => window.open('/api/sales/' + s.id + '.pdf', '_blank'));
  const pb = $('#d-pay'); if (pb) pb.addEventListener('click', () => salePayment(s));
  const rb = $('#d-ret'); if (rb) rb.addEventListener('click', () => saleReturnForm(s));
  const db = $('#d-del'); if (db) db.addEventListener('click', async () => {
    if (!confirm('حذف الفاتورة ' + s.number + '؟ سيتم إرجاع الكميات للمخزون.')) return;
    try { await api('/api/sales/' + s.id, { method: 'DELETE' }); await refresh(); toast('تم الحذف', 'ok'); location.hash = '#/sales'; }
    catch (e) { toast(e.message, 'bad'); }
  });
}

function salePayment(s) {
  const m = modal({
    title: 'تسجيل دفعة — ' + s.number, size: 'narrow',
    body: `<div class="card" style="background:#f6faf9;margin-bottom:12px"><b>المتبقي:</b> ${money(s.remaining)}</div>
      ${field('المبلغ', input('dp-amt', s.remaining, 'number', 'step="0.01"'))}
      <div class="row"><div>${field('التاريخ', input('dp-date', today(), 'date'))}</div>
      <div>${field('الطريقة', select('dp-method', [{ v: 'نقدي', t: 'نقدي' }, { v: 'تحويل بنكي', t: 'تحويل بنكي' }, { v: 'شيك', t: 'شيك' }, { v: 'محفظة', t: 'محفظة إلكترونية' }], 'نقدي'))}</div></div>
      ${field('ملاحظات', input('dp-note', ''))}`,
    footer: `<button class="btn" id="dp-save">حفظ</button><button class="btn ghost" data-close>إلغاء</button>`
  });
  $('#dp-save').addEventListener('click', async () => {
    try {
      await api('/api/sales/' + s.id + '/payments', { method: 'POST', body: { amount: Number($('#dp-amt').value || 0), date: $('#dp-date').value, method: $('#dp-method').value, note: $('#dp-note').value } });
      await refresh(); m.close(); toast('تم تسجيل الدفعة', 'ok'); route();
    } catch (e) { toast(e.message, 'bad'); }
  });
}

function saleReturnForm(s) {
  const rows = s.lines.map((l, i) => {
    const ret = saleReturnedQty(s.id, i, l);
    const avail = Math.max(0, Number(l.qty) - ret);
    return `<tr><td>${esc(l.name)} ${esc(l.size || '')}</td><td class="num">${num(l.qty)}</td><td class="num">${num(ret)}</td>
      <td class="num"><b>${num(avail)}</b></td><td class="num">${money(l.price)}</td>
      <td style="width:120px"><input class="r-qty" data-i="${i}" data-max="${avail}" type="number" min="0" max="${avail}" step="1" value="0" ${avail > 0 ? '' : 'disabled'}></td></tr>`;
  }).join('');
  const m = modal({
    title: 'مرتجع من الفاتورة ' + s.number,
    body: `<div class="table-wrap"><table><thead><tr><th>الصنف</th><th class="num">الكمية المبيعة</th><th class="num">مرتجع سابقاً</th><th class="num">المتاح للإرجاع</th><th class="num">السعر</th><th>الكمية المرتجعة</th></tr></thead><tbody>${rows}</tbody></table></div>
      <div class="row" style="margin-top:12px">
        <div>${field('تاريخ المرتجع', input('r-date', today(), 'date'))}</div>
        <div>${field('طريقة التسوية', select('r-method', [{ v: 'credit', t: 'خصم من حساب العميل' }, { v: 'cash', t: 'استرداد نقدي' }], 'credit'))}</div>
      </div>
      <div style="font-size:12px;color:#8a9a96">الكميات المرتجعة ترجع للمخزون تلقائياً، والتسوية بالخصم تنزل من مديونية العميل ومن متبقي الفاتورة.</div>`,
    footer: `<button class="btn" id="r-save">حفظ المرتجع</button><button class="btn ghost" data-close>إلغاء</button>`
  });
  $('#r-save').addEventListener('click', async () => {
    const inputs = $$('.r-qty').filter(i2 => !i2.disabled);
    const over = inputs.find(i2 => Number(i2.value || 0) > Number(i2.dataset.max));
    if (over) return toast('الكمية أكبر من المتاح للإرجاع', 'bad');
    const lines = inputs.map(inp => ({ index: Number(inp.dataset.i), qty: Number(inp.value || 0) })).filter(l => l.qty > 0);
    if (!lines.length) return toast('حدد كمية مرتجعة', 'bad');
    try {
      const r = await api('/api/sale-returns', { method: 'POST', body: { saleId: s.id, lines, date: $('#r-date').value, refundMethod: $('#r-method').value } });
      await refresh(); m.close(); toast('تم تسجيل المرتجع ' + r.number, 'ok'); location.hash = '#/returns/sale/' + r.id;
    } catch (e) { toast(e.message, 'bad'); }
  });
}

/* ===== purchases ===== */
VIEWS.purchases = async (args) => {
  const first = (args && args[0]) || '';
  if (first.startsWith('new')) return purchaseForm(null, first);
  if (first) return purchaseDetail(first);
  $('#page-title').textContent = 'المشتريات';
  const q = (VIEWS.purchases._q || '').toLowerCase();
  const list = S.purchases.filter(p => {
    const s = S.suppliers.find(x => x.id === p.supplierId);
    return !q || (p.number + ' ' + (s ? s.name : '')).toLowerCase().includes(q);
  });
  const total = list.reduce((a, p) => a + Number(p.total), 0);
  const unpaid = list.reduce((a, p) => a + Number(p.remaining), 0);
  $('#view').innerHTML = `
    <div class="toolbar">
      <div class="grow"><input class="search" id="pu-search" placeholder="بحث برقم الفاتورة أو المورد..." value="${esc(VIEWS.purchases._q || '')}"></div>
      ${can('write') ? '<button class="btn" id="pu-new">+ فاتورة مشتريات</button>' : ''}
      <a class="btn ghost" href="#/reports/purchases-detail">تقرير تفصيلي</a>
    </div>
    <div class="grid c3" style="margin-bottom:14px">
      ${stat('إجمالي المشتريات', money(total), list.length + ' فاتورة', '')}
      ${stat('مستحق للموردين', money(unpaid), 'لم يُسدَّد', 'bad')}
      ${stat('المسدَّد', money(total - unpaid), '', 'good')}
    </div>
    <div class="card"><div class="table-wrap"><table>
      <thead><tr><th>الفاتورة</th><th>التاريخ</th><th>المورد</th><th class="num">قيمة الأصناف</th><th class="num">مصاريف إضافية</th><th class="num">الإجمالي</th><th class="num">المدفوع</th><th class="num">المتبقي</th></tr></thead>
      <tbody>${list.map(p => {
        const s = S.suppliers.find(x => x.id === p.supplierId);
        return `<tr onclick="location.hash='#/purchases/${p.id}'">
          <td><b>${esc(p.number)}</b></td><td>${esc(p.date)}</td><td>${esc(s ? s.name : '-')}</td>
          <td class="num">${money(p.goods)}</td><td class="num">${money(p.extras)}</td><td class="num">${money(p.total)}</td>
          <td class="num">${money(p.paid)}</td><td class="num">${money(p.remaining)}</td></tr>`;
      }).join('') || '<tr><td colspan="8" class="empty">لا توجد فواتير مشتريات</td></tr>'}</tbody>
    </table></div></div>`;
  $('#pu-search').addEventListener('input', e => { VIEWS.purchases._q = e.target.value; VIEWS.purchases([]); $('#pu-search').focus(); });
  const nb = $('#pu-new'); if (nb) nb.addEventListener('click', () => purchaseForm());
};

function purchaseLineHtml() {
  return `<tr class="prow">
    <td style="width:120px"><select class="p-mode"><option value="stock">من المخزون</option><option value="manual">بند يدوي</option></select></td>
    <td class="p-stock-cell" style="min-width:200px"><select class="p-prod">${['<option value="">— اختر الصنف —</option>'].concat(productOptions().map(o => `<option value="${o.v}">${esc(o.t)}</option>`)).join('')}</select></td>
    <td class="p-manual-cell hidden" style="min-width:200px"><input class="p-name" placeholder="اسم البند"></td>
    <td style="width:90px"><input class="p-qty" type="number" min="0" step="1" value="1"></td>
    <td style="width:100px"><input class="p-cost" type="number" step="0.01" value="0"></td>
    <td style="width:110px" class="num p-total">0.00</td>
    <td style="width:40px"><button class="btn ghost sm p-del" type="button">×</button></td>
  </tr>`;
}

function purchaseForm(pur, arg) {
  const editing = false;
  const preSup = arg && arg.includes('supplier=') ? arg.split('supplier=')[1] : '';
  $('#page-title').textContent = 'فاتورة مشتريات جديدة';
  const supOpts = S.suppliers.map(s => ({ v: s.id, t: s.name + (s.balance > 0 ? ' — مستحق ' + money(s.balance) : '') }));
  $('#view').innerHTML = `
    <div class="toolbar"><a class="btn ghost" href="#/purchases">← رجوع</a></div>
    <div class="card">
      <div class="row">
        <div style="flex:2">${field('المورد', `<div style="display:flex;gap:6px;align-items:stretch"><div style="flex:1">${select('pi-sup', [{ v: '', t: '— اختر المورد —' }].concat(supOpts), preSup)}</div>${can('write') ? '<button class="btn ghost sm" id="pi-sup-add" type="button" style="white-space:nowrap;padding:0 14px;font-size:13px">+ مورد جديد</button>' : ''}</div>`)}</div>
        <div>${field('التاريخ', input('pi-date', today(), 'date'))}</div>
      </div>
      <div class="section-title" style="display:flex;justify-content:space-between;align-items:center">الأصناف
        <button class="btn ghost sm" id="pl-add" type="button">+ إضافة بند</button></div>
      <div class="table-wrap"><table class="lines-table"><thead><tr><th>الطريقة</th><th>الصنف / البند</th><th>الكمية</th><th>سعر الشراء</th><th>الإجمالي</th><th></th></tr></thead>
        <tbody id="pl-body">${purchaseLineHtml()}</tbody></table></div>
      <div class="section-title" style="display:flex;justify-content:space-between;align-items:center">مصاريف إضافية (نقل، عمالة...)
        <button class="btn ghost sm" id="ex-add" type="button">+ إضافة مصروف</button></div>
      <div class="table-wrap"><table class="lines-table"><thead><tr><th>البيان</th><th>المبلغ</th><th></th></tr></thead><tbody id="ex-body"></tbody></table></div>
      <div class="row" style="margin-top:14px">
        <div>${field('المدفوع الآن', input('pi-paid', '', 'number', 'step="0.01"'))}</div>
        <div>${field('طريقة الدفع', select('pi-method', [{ v: 'نقدي', t: 'نقدي' }, { v: 'تحويل بنكي', t: 'تحويل بنكي' }, { v: 'شيك', t: 'شيك' }, { v: 'آجل', t: 'آجل (على الحساب)' }], 'نقدي'))}</div>
        <div style="flex:2">${field('ملاحظات', input('pi-notes', ''))}</div>
      </div>
      <div class="totals-box"><table>
        <tr><td>قيمة الأصناف</td><td class="num" id="pt-goods">0.00</td></tr>
        <tr><td>مصاريف إضافية</td><td class="num" id="pt-extras">0.00</td></tr>
        <tr class="grand"><td>إجمالي الفاتورة</td><td class="num" id="pt-total">0.00</td></tr>
      </table></div>
      <div style="font-size:12px;color:#8a9a96;margin-top:8px">تُوزَّع المصاريف الإضافية على تكلفة الأصناف تلقائياً لتحسب الربح بدقة.</div>
      <div class="toolbar" style="margin-top:16px">
        <button class="btn" id="pi-save">حفظ الفاتورة</button>
        <button class="btn ghost" onclick="location.hash='#/purchases'">إلغاء</button>
      </div>
    </div>`;
  const body = $('#pl-body');
  const exBody = $('#ex-body');
  const recalc = () => {
    let goods = 0;
    $$('#pl-body .prow').forEach(tr => {
      const q = Number($('.p-qty', tr).value || 0), c = Number($('.p-cost', tr).value || 0);
      goods += q * c;
      $('.p-total', tr).textContent = money(q * c);
    });
    let extras = 0;
    $$('#ex-body .exrow').forEach(tr => { extras += Number($('.ex-amt', tr).value || 0); });
    $('#pt-goods').textContent = money(goods);
    $('#pt-extras').textContent = money(extras);
    $('#pt-total').textContent = money(goods + extras);
    return { goods, extras, total: goods + extras };
  };
  body.addEventListener('input', recalc);
  body.addEventListener('change', e => {
    const tr = e.target.closest('.prow');
    if (e.target.classList.contains('p-mode')) {
      const manual = e.target.value === 'manual';
      $('.p-stock-cell', tr).classList.toggle('hidden', manual);
      $('.p-manual-cell', tr).classList.toggle('hidden', !manual);
    }
    if (e.target.classList.contains('p-prod') && e.target.value) {
      const [pid, vid] = e.target.value.split('|');
      const p = S.products.find(x => x.id === pid);
      const v = (p.variants || []).find(x => x.id === vid);
      $('.p-cost', tr).value = Number((v ? v.cost : p.cost) || 0);
      recalc();
    }
  });
  body.addEventListener('click', e => { if (e.target.classList.contains('p-del')) { if ($$('#pl-body .prow').length > 1) e.target.closest('tr').remove(); recalc(); } });
  exBody.addEventListener('input', recalc);
  exBody.addEventListener('click', e => { if (e.target.classList.contains('ex-del')) { e.target.closest('tr').remove(); recalc(); } });
  $('#pl-add').addEventListener('click', () => { body.insertAdjacentHTML('beforeend', purchaseLineHtml()); recalc(); });
  const supAdd = $('#pi-sup-add');
  if (supAdd) supAdd.addEventListener('click', () => quickSupplierForm(sp => {
    const sel = $('#pi-sup');
    if (sel) {
      sel.insertAdjacentHTML('beforeend', `<option value="${esc(sp.id)}">${esc(sp.name)}</option>`);
      sel.value = sp.id;
    }
  }));
  $('#ex-add').addEventListener('click', () => { exBody.insertAdjacentHTML('beforeend', `<tr class="exrow"><td><input class="ex-name" placeholder="نقل / عمالة / جمارك"></td><td style="width:130px"><input class="ex-amt" type="number" step="0.01" value="0"></td><td style="width:40px"><button class="btn ghost sm ex-del" type="button">×</button></td></tr>`); recalc(); });
  $('#pi-save').addEventListener('click', async () => {
    const lines = [];
    let bad = false;
    $$('#pl-body .prow').forEach(tr => {
      const mode = $('.p-mode', tr).value;
      const qty = Number($('.p-qty', tr).value || 0);
      const cost = Number($('.p-cost', tr).value || 0);
      if (mode === 'stock') {
        const v = $('.p-prod', tr).value;
        if (!v || !qty) return;
        const [pid, vid] = v.split('|');
        const p = S.products.find(x => x.id === pid);
        const vr = (p.variants || []).find(x => x.id === vid);
        lines.push({ productId: pid, variantId: vid || null, name: p.name, size: vr ? vr.size : '', qty, cost });
      } else {
        const nm = $('.p-name', tr).value.trim();
        if (!nm || !qty) { if (nm && !qty) bad = true; return; }
        lines.push({ productId: null, variantId: null, name: nm, size: '', qty, cost });
      }
    });
    if (!$('#pi-sup').value) return toast('اختر المورد', 'bad');
    if (!lines.length) return toast('أضف بنداً واحداً على الأقل', 'bad');
    const extraCosts = $$('#ex-body .exrow').map(tr => ({ name: $('.ex-name', tr).value.trim() || 'مصروف إضافي', amount: Number($('.ex-amt', tr).value || 0) })).filter(e => e.amount > 0);
    try {
      const saved = await api('/api/purchases', { method: 'POST', body: { supplierId: $('#pi-sup').value, date: $('#pi-date').value, lines, extraCosts, notes: $('#pi-notes').value, payment: { amount: Number($('#pi-paid').value || 0), method: $('#pi-method').value } } });
      await refresh(); toast('تم حفظ الفاتورة ' + saved.number, 'ok'); location.hash = '#/purchases/' + saved.id;
    } catch (e) { toast(e.message, 'bad'); }
  });
}

function purchaseDetail(id) {
  const p = S.purchases.find(x => x.id === id);
  if (!p) { location.hash = '#/purchases'; return; }
  const s = S.suppliers.find(x => x.id === p.supplierId);
  const prets = S.purchaseReturns.filter(r => r.purchaseId === p.id);
  $('#page-title').textContent = 'مشتريات ' + p.number;
  $('#view').innerHTML = `
    <div class="toolbar">
      <a class="btn ghost" href="#/purchases">← رجوع</a>
      <button class="btn ghost" id="d-pdf">طباعة / PDF</button>
      ${can('payments') && p.remaining > 0.01 ? '<button class="btn gold" id="d-pay">تسجيل سداد</button>' : ''}
      ${can('write') ? '<button class="btn ghost" id="d-ret">مرتجع للمورد</button>' : ''}
      ${can('delete') ? '<button class="btn ghost" id="d-del" style="color:#c0392b">حذف</button>' : ''}
    </div>
    <div class="card">
      <div class="doc-head">
        <div class="kv">
          <b>الفاتورة</b><span><b>${esc(p.number)}</b></span>
          <b>التاريخ</b><span>${esc(p.date)}</span>
          <b>المورد</b><span><a href="#/suppliers/${p.supplierId}">${esc(s ? s.name : '-')}</a></span>
          <b>الهاتف</b><span>${esc(s ? s.phone : '-')}</span>
        </div>
        <div class="stat ${p.remaining > 0.01 ? 'bad' : 'good'}" style="min-width:220px">
          <div class="label">المتبقي للمورد</div><div class="value">${money(p.remaining)}</div>
          <div class="hint">من إجمالي ${money(p.total)}${p.returnedTotal > 0 ? ' — مرتجع ' + money(p.returnedTotal) : ''}</div>
        </div>
      </div>
      <div class="table-wrap"><table>
        <thead><tr><th>الصنف</th><th>المقاس</th><th class="num">الكمية</th><th class="num">سعر الشراء</th><th class="num">الإجمالي</th><th class="num">التكلفة بعد المصاريف</th></tr></thead>
        <tbody>${p.lines.map(l => `<tr><td>${esc(l.name)}</td><td>${esc(l.size || '-')}</td><td class="num">${num(l.qty)}</td><td class="num">${money(l.cost)}</td><td class="num">${money(l.qty * l.cost)}</td><td class="num">${money(l.landedCost || l.cost)}</td></tr>`).join('')}</tbody>
        <tfoot>
          <tr><td colspan="4">قيمة الأصناف</td><td class="num">${money(p.goods)}</td><td></td></tr>
          ${(p.extraCosts || []).map(e => `<tr><td colspan="4">${esc(e.name)}</td><td class="num">${money(e.amount)}</td><td></td></tr>`).join('')}
          <tr style="font-weight:700"><td colspan="4">الإجمالي</td><td class="num">${money(p.total)}</td><td></td></tr>
          <tr><td colspan="4">المدفوع</td><td class="num">${money(p.paid)}</td><td></td></tr>
        </tfoot></table></div>
      <div class="section-title">السداد</div>
      <div class="table-wrap"><table><thead><tr><th>التاريخ</th><th>المبلغ</th><th>الطريقة</th><th>ملاحظات</th></tr></thead>
        <tbody>${(p.payments || []).map(x => `<tr><td>${esc(x.date)}</td><td class="num">${money(x.amount)}</td><td>${esc(x.method || 'نقدي')}</td><td>${esc(x.note || '')}</td></tr>`).join('') || '<tr><td colspan="4" class="empty">لا توجد مدفوعات</td></tr>'}</tbody></table></div>
      ${prets.length ? `<div class="section-title">مرتجعات على فاتورة الشراء</div>
      <div class="table-wrap"><table>
        <thead><tr><th>المستند</th><th>التاريخ</th><th>الأصناف</th><th class="num">القيمة</th></tr></thead>
        <tbody>${prets.map(r => `<tr onclick="location.hash='#/returns/purchase/${r.id}'"><td><b>${esc(r.number)}</b></td><td>${esc(r.date)}</td><td>${esc((r.lines || []).map(l => l.name + (l.size ? ' ' + l.size : '') + ' ×' + num(l.qty)).join('، '))}</td><td class="num">${money(r.total)}</td></tr>`).join('')}</tbody>
      </table></div>` : ''}
    </div>`;
  $('#d-pdf').addEventListener('click', () => window.open('/api/purchases/' + p.id + '.pdf', '_blank'));
  const pb = $('#d-pay'); if (pb) pb.addEventListener('click', () => purchasePayment(p));
  const rb = $('#d-ret'); if (rb) rb.addEventListener('click', () => purchaseReturnForm(p));
  const db = $('#d-del'); if (db) db.addEventListener('click', async () => {
    if (!confirm('حذف الفاتورة ' + p.number + '؟')) return;
    try { await api('/api/purchases/' + p.id, { method: 'DELETE' }); await refresh(); toast('تم الحذف', 'ok'); location.hash = '#/purchases'; }
    catch (e) { toast(e.message, 'bad'); }
  });
}

function purchasePayment(p) {
  const m = modal({
    title: 'سداد — ' + p.number, size: 'narrow',
    body: `<div class="card" style="background:#f6faf9;margin-bottom:12px"><b>المتبقي:</b> ${money(p.remaining)}</div>
      ${field('المبلغ', input('pp-amt', p.remaining, 'number', 'step="0.01"'))}
      <div class="row"><div>${field('التاريخ', input('pp-date', today(), 'date'))}</div>
      <div>${field('الطريقة', select('pp-method', [{ v: 'نقدي', t: 'نقدي' }, { v: 'تحويل بنكي', t: 'تحويل بنكي' }, { v: 'شيك', t: 'شيك' }], 'نقدي'))}</div></div>`,
    footer: `<button class="btn" id="pp-save">حفظ</button><button class="btn ghost" data-close>إلغاء</button>`
  });
  $('#pp-save').addEventListener('click', async () => {
    try {
      await api('/api/purchases/' + p.id + '/payments', { method: 'POST', body: { amount: Number($('#pp-amt').value || 0), date: $('#pp-date').value, method: $('#pp-method').value } });
      await refresh(); m.close(); toast('تم السداد', 'ok'); route();
    } catch (e) { toast(e.message, 'bad'); }
  });
}

function purchaseReturnForm(p) {
  const rows = p.lines.map((l, i) => {
    const ret = purchaseReturnedQty(p.id, i, l);
    const avail = Math.max(0, Number(l.qty) - ret);
    return `<tr><td>${esc(l.name)} ${esc(l.size || '')}</td><td class="num">${num(l.qty)}</td><td class="num">${num(ret)}</td>
      <td class="num"><b>${num(avail)}</b></td><td class="num">${money(l.landedCost || l.cost)}</td>
      <td style="width:120px"><input class="pr-qty" data-i="${i}" data-max="${avail}" type="number" min="0" max="${avail}" step="1" value="0" ${avail > 0 ? '' : 'disabled'}></td></tr>`;
  }).join('');
  const m = modal({
    title: 'مرتجع للمورد — ' + p.number,
    body: `<div class="table-wrap"><table><thead><tr><th>الصنف</th><th class="num">الكمية المشتراة</th><th class="num">مرتجع سابقاً</th><th class="num">المتاح للإرجاع</th><th class="num">سعر الشراء</th><th>الكمية المرتجعة</th></tr></thead><tbody>${rows}</tbody></table></div>
      <div style="margin-top:12px">${field('تاريخ المرتجع', input('pr-date', today(), 'date'))}</div>
      <div style="font-size:12px;color:#8a9a96">يُخصم قيمة المرتجع من حساب المورد ويُخصم من المخزون.</div>`,
    footer: `<button class="btn" id="pr-save">حفظ المرتجع</button><button class="btn ghost" data-close>إلغاء</button>`
  });
  $('#pr-save').addEventListener('click', async () => {
    const inputs = $$('.pr-qty').filter(i2 => !i2.disabled);
    const over = inputs.find(i2 => Number(i2.value || 0) > Number(i2.dataset.max));
    if (over) return toast('الكمية أكبر من المتاح للإرجاع', 'bad');
    const lines = inputs.map(inp => ({ index: Number(inp.dataset.i), qty: Number(inp.value || 0) })).filter(l => l.qty > 0);
    if (!lines.length) return toast('حدد كمية مرتجعة', 'bad');
    try {
      const r = await api('/api/purchase-returns', { method: 'POST', body: { purchaseId: p.id, lines, date: $('#pr-date').value } });
      await refresh(); m.close(); toast('تم تسجيل المرتجع ' + r.number, 'ok'); location.hash = '#/returns/purchase/' + r.id;
    } catch (e) { toast(e.message, 'bad'); }
  });
}

/* ===== returns ===== */
VIEWS.returns = async (args) => {
  const first = (args && args[0]) || '';
  if (first === 'sale' && args[1]) return saleReturnDetail(args[1]);
  if (first === 'purchase' && args[1]) return purchaseReturnDetail(args[1]);
  $('#page-title').textContent = 'المرتجعات';
  const sr = S.saleReturns, pr = S.purchaseReturns;
  const srTotal = sr.reduce((a, r) => a + Number(r.total || 0), 0);
  const prTotal = pr.reduce((a, r) => a + Number(r.total || 0), 0);
  $('#view').innerHTML = `
    <div class="toolbar">
      <a class="btn ghost" href="#/reports/returns">تقرير المرتجعات (PDF / Excel)</a>
      <span style="font-size:13px;color:#6b7c78">لعمل مرتجع: افتح الفاتورة ثم اضغط «مرتجع من الفاتورة» أو «مرتجع للمورد».</span>
    </div>
    <div class="grid c3" style="margin-bottom:14px">
      <div class="card stat"><div class="label">مرتجعات المبيعات</div><div class="value" style="font-size:20px">${money(srTotal)}</div><div class="hint">${sr.length} مستند</div></div>
      <div class="card stat"><div class="label">مرتجعات المشتريات</div><div class="value" style="font-size:20px">${money(prTotal)}</div><div class="hint">${pr.length} مستند</div></div>
    </div>
    <div class="section-title">مرتجعات المبيعات</div>
    <div class="card"><div class="table-wrap"><table>
      <thead><tr><th>المستند</th><th>التاريخ</th><th>العميل</th><th>الفاتورة الأصلية</th><th class="num">القيمة</th><th>التسوية</th></tr></thead>
      <tbody>${sr.map(r => {
        const c = S.customers.find(x => x.id === r.customerId);
        return `<tr onclick="location.hash='#/returns/sale/${r.id}'"><td><b>${esc(r.number)}</b></td><td>${esc(r.date)}</td><td>${esc(c ? c.name : '-')}</td><td>${esc(r.saleNumber || '-')}</td><td class="num">${money(r.total)}</td><td>${r.refundMethod === 'cash' ? 'استرداد نقدي' : 'على الحساب'}</td></tr>`;
      }).join('') || '<tr><td colspan="6" class="empty">لا توجد مرتجعات مبيعات</td></tr>'}</tbody>
    </table></div></div>
    <div class="section-title">مرتجعات المشتريات</div>
    <div class="card"><div class="table-wrap"><table>
      <thead><tr><th>المستند</th><th>التاريخ</th><th>المورد</th><th>الفاتورة الأصلية</th><th class="num">القيمة</th></tr></thead>
      <tbody>${pr.map(r => {
        const sp = S.suppliers.find(x => x.id === r.supplierId);
        return `<tr onclick="location.hash='#/returns/purchase/${r.id}'"><td><b>${esc(r.number)}</b></td><td>${esc(r.date)}</td><td>${esc(sp ? sp.name : '-')}</td><td>${esc(r.purchaseNumber || '-')}</td><td class="num">${money(r.total)}</td></tr>`;
      }).join('') || '<tr><td colspan="5" class="empty">لا توجد مرتجعات مشتريات</td></tr>'}</tbody>
    </table></div></div>`;
};

function saleReturnDetail(id) {
  const r = S.saleReturns.find(x => x.id === id);
  if (!r) { location.hash = '#/returns'; return; }
  const c = S.customers.find(x => x.id === r.customerId);
  const sale = S.sales.find(x => x.id === r.saleId);
  $('#page-title').textContent = 'مرتجع مبيعات ' + r.number;
  $('#view').innerHTML = `
    <div class="toolbar">
      <a class="btn ghost" href="#/returns">← رجوع</a>
      <button class="btn ghost" id="r-pdf">طباعة / PDF</button>
      ${sale ? `<a class="btn ghost" href="#/sales/${sale.id}">الفاتورة الأصلية ${esc(sale.number)}</a>` : ''}
      ${can('delete') ? '<button class="btn ghost" id="r-del" style="color:#c0392b">حذف المرتجع</button>' : ''}
    </div>
    <div class="card">
      <div class="doc-head">
        <div class="kv">
          <b>المستند</b><span><b>${esc(r.number)}</b></span>
          <b>التاريخ</b><span>${esc(r.date)}</span>
          <b>العميل</b><span><a href="#/customers/${esc(r.customerId)}">${esc(c ? c.name : '-')}</a></span>
          <b>الهاتف</b><span>${esc(c ? c.phone : '-')}</span>
          <b>الفاتورة الأصلية</b><span>${esc(r.saleNumber || '-')}</span>
          <b>التسوية</b><span>${r.refundMethod === 'cash' ? 'استرداد نقدي' : 'خصم من حساب العميل'}</span>
          <b>أنشأه</b><span>${esc(r.createdBy || '-')}</span>
        </div>
        <div class="stat good" style="min-width:220px">
          <div class="label">قيمة المرتجع</div><div class="value">${money(r.total)}</div>
          <div class="hint">${sale ? 'متبقي الفاتورة بعد المرتجع ' + money(sale.remaining) : ''}</div>
        </div>
      </div>
      <div class="table-wrap"><table>
        <thead><tr><th>الصنف</th><th>المقاس</th><th class="num">الكمية</th><th class="num">السعر</th><th class="num">الخصم</th><th class="num">الإجمالي</th></tr></thead>
        <tbody>${r.lines.map(l => `<tr><td>${esc(l.name)}</td><td>${esc(l.size || '-')}</td><td class="num">${num(l.qty)}</td><td class="num">${money(l.price)}</td><td class="num">${money(l.discount || 0)}</td><td class="num">${money(l.qty * l.price - (l.discount || 0))}</td></tr>`).join('')}</tbody>
        <tfoot><tr style="font-weight:700"><td colspan="5">إجمالي المرتجع</td><td class="num">${money(r.total)}</td></tr></tfoot>
      </table></div>
      <p style="margin-top:12px;color:#5b6b67;font-size:13px">الكميات رجعت للمخزون تلقائياً — ${(r.lines || []).length} بند.</p>
    </div>`;
  $('#r-pdf').addEventListener('click', () => window.open('/api/sale-returns/' + r.id + '.pdf', '_blank'));
  const del = $('#r-del');
  if (del) del.addEventListener('click', async () => {
    if (!confirm('حذف المرتجع ' + r.number + '؟ سيتم خصم الكميات من المخزون مرة أخرى.')) return;
    try { await api('/api/sale-returns/' + r.id, { method: 'DELETE' }); await refresh(); toast('تم حذف المرتجع', 'ok'); location.hash = '#/returns'; }
    catch (e) { toast(e.message, 'bad'); }
  });
}

function purchaseReturnDetail(id) {
  const r = S.purchaseReturns.find(x => x.id === id);
  if (!r) { location.hash = '#/returns'; return; }
  const sp = S.suppliers.find(x => x.id === r.supplierId);
  const pur = S.purchases.find(x => x.id === r.purchaseId);
  $('#page-title').textContent = 'مرتجع مشتريات ' + r.number;
  $('#view').innerHTML = `
    <div class="toolbar">
      <a class="btn ghost" href="#/returns">← رجوع</a>
      <button class="btn ghost" id="pr-pdf">طباعة / PDF</button>
      ${pur ? `<a class="btn ghost" href="#/purchases/${pur.id}">فاتورة الشراء ${esc(pur.number)}</a>` : ''}
      ${can('delete') ? '<button class="btn ghost" id="pr-del" style="color:#c0392b">حذف المرتجع</button>' : ''}
    </div>
    <div class="card">
      <div class="doc-head">
        <div class="kv">
          <b>المستند</b><span><b>${esc(r.number)}</b></span>
          <b>التاريخ</b><span>${esc(r.date)}</span>
          <b>المورد</b><span><a href="#/suppliers/${esc(r.supplierId)}">${esc(sp ? sp.name : '-')}</a></span>
          <b>الهاتف</b><span>${esc(sp ? sp.phone : '-')}</span>
          <b>فاتورة الشراء</b><span>${esc(r.purchaseNumber || '-')}</span>
          <b>أنشأه</b><span>${esc(r.createdBy || '-')}</span>
        </div>
        <div class="stat good" style="min-width:220px">
          <div class="label">قيمة المرتجع</div><div class="value">${money(r.total)}</div>
          <div class="hint">${pur ? 'متبقي فاتورة الشراء ' + money(pur.remaining) : ''}</div>
        </div>
      </div>
      <div class="table-wrap"><table>
        <thead><tr><th>الصنف</th><th>المقاس</th><th class="num">الكمية</th><th class="num">سعر الشراء</th><th class="num">الإجمالي</th></tr></thead>
        <tbody>${r.lines.map(l => `<tr><td>${esc(l.name)}</td><td>${esc(l.size || '-')}</td><td class="num">${num(l.qty)}</td><td class="num">${money(l.cost)}</td><td class="num">${money(l.qty * l.cost)}</td></tr>`).join('')}</tbody>
        <tfoot><tr style="font-weight:700"><td colspan="4">إجمالي المرتجع</td><td class="num">${money(r.total)}</td></tr></tfoot>
      </table></div>
      <p style="margin-top:12px;color:#5b6b67;font-size:13px">خُصمت الكميات من المخزون وخُصمت القيمة من حساب المورد.</p>
    </div>`;
  $('#pr-pdf').addEventListener('click', () => window.open('/api/purchase-returns/' + r.id + '.pdf', '_blank'));
  const del = $('#pr-del');
  if (del) del.addEventListener('click', async () => {
    if (!confirm('حذف المرتجع ' + r.number + '؟ سترجع الكميات للمخزون.')) return;
    try { await api('/api/purchase-returns/' + r.id, { method: 'DELETE' }); await refresh(); toast('تم حذف المرتجع', 'ok'); location.hash = '#/returns'; }
    catch (e) { toast(e.message, 'bad'); }
  });
}

/* ===== expenses / revenues ===== */
function moneyDocView(kind) {
  const isExp = kind === 'expenses';
  const list = isExp ? S.expenses : S.revenues;
  const accs = S.accounts.filter(a => a.type === (isExp ? 'expense' : 'income'));
  const total = list.reduce((a, e) => a + Number(e.amount), 0);
  const byAcc = {};
  list.forEach(e => { const a = S.accounts.find(x => x.id === e.accountId); const k = a ? a.name : 'غير محدد'; byAcc[k] = (byAcc[k] || 0) + Number(e.amount); });
  $('#page-title').textContent = isExp ? 'المصروفات' : 'الإيرادات';
  $('#view').innerHTML = `
    <div class="toolbar">
      ${can('write') ? `<button class="btn" id="m-new">+ ${isExp ? 'مصروف' : 'إيراد'} جديد</button>` : ''}
      <a class="btn ghost" href="#/reports/${isExp ? 'expenses' : 'revenues'}">تقرير مفصّل</a>
      <div class="spacer" style="flex:1"></div>
      <span class="tag info">الإجمالي: ${money(total)}</span>
    </div>
    <div class="grid c3" style="margin-bottom:14px">
      ${Object.keys(byAcc).slice(0, 6).map(k => `<div class="card stat"><div class="label">${esc(k)}</div><div class="value" style="font-size:19px">${money(byAcc[k])}</div></div>`).join('') || '<div class="card empty">لا توجد حركات</div>'}
    </div>
    <div class="card"><div class="table-wrap"><table>
      <thead><tr><th>المستند</th><th>التاريخ</th><th>الحساب</th><th>الجهة</th><th>طريقة الدفع</th><th class="num">المبلغ</th><th>ملاحظات</th><th></th></tr></thead>
      <tbody>${list.map(e => {
        const a = S.accounts.find(x => x.id === e.accountId);
        return `<tr><td><b>${esc(e.number)}</b></td><td>${esc(e.date)}</td><td>${esc(a ? a.name : '-')}</td><td>${esc(e.beneficiary || e.source || '-')}</td><td>${esc(e.method || 'نقدي')}</td><td class="num">${money(e.amount)}</td><td>${esc(e.notes || '')}</td>
          <td>${can('delete') ? `<button class="btn ghost sm m-del" data-id="${e.id}">×</button>` : ''}</td></tr>`;
      }).join('') || `<tr><td colspan="8" class="empty">لا توجد ${isExp ? 'مصروفات' : 'إيرادات'}</td></tr>`}</tbody>
    </table></div></div>`;
  const nb = $('#m-new'); if (nb) nb.addEventListener('click', () => moneyDocForm(kind));
  $$('.m-del').forEach(b => b.addEventListener('click', async (ev) => {
    ev.stopPropagation();
    if (!confirm('حذف المستند؟')) return;
    try { await api('/api/' + kind + '/' + b.dataset.id, { method: 'DELETE' }); await refresh(); toast('تم الحذف', 'ok'); route(); }
    catch (e) { toast(e.message, 'bad'); }
  }));
}
VIEWS.expenses = () => moneyDocView('expenses');
VIEWS.revenues = () => moneyDocView('revenues');

function moneyDocForm(kind) {
  const isExp = kind === 'expenses';
  const accs = S.accounts.filter(a => a.type === (isExp ? 'expense' : 'income')).map(a => ({ v: a.id, t: a.name + (a.code ? ' (' + a.code + ')' : '') }));
  const m = modal({
    title: isExp ? 'مصروف جديد' : 'إيراد جديد',
    body: `<div class="row"><div style="flex:2">${field('الحساب', select('m-acc', accs, accs[0] && accs[0].v))}</div>
      <div>${field('المبلغ', input('m-amt', '', 'number', 'step="0.01"'))}</div></div>
      <div class="row"><div>${field('التاريخ', input('m-date', today(), 'date'))}</div>
      <div>${field('طريقة الدفع', select('m-method', [{ v: 'نقدي', t: 'نقدي' }, { v: 'تحويل بنكي', t: 'تحويل بنكي' }, { v: 'شيك', t: 'شيك' }], 'نقدي'))}</div>
      <div>${field(isExp ? 'الجهة / المستفيد' : 'المصدر', input('m-party', ''))}</div></div>
      ${field('ملاحظات', input('m-notes', ''))}`,
    footer: `<button class="btn" id="m-save">حفظ</button><button class="btn ghost" data-close>إلغاء</button>`
  });
  $('#m-save').addEventListener('click', async () => {
    const body = { accountId: $('#m-acc').value, amount: Number($('#m-amt').value || 0), date: $('#m-date').value, method: $('#m-method').value, notes: $('#m-notes').value };
    if (isExp) body.beneficiary = $('#m-party').value; else body.source = $('#m-party').value;
    try { await api('/api/' + kind, { method: 'POST', body }); await refresh(); m.close(); toast('تم الحفظ', 'ok'); route(); }
    catch (e) { toast(e.message, 'bad'); }
  });
}

/* ===== reports ===== */
const REPORTS_LIST = [
  { key: 'pl', label: 'قائمة الأرباح والخسائر', ico: '📈', desc: 'المبيعات، التكلفة، المصروفات، صافي الربح' },
  { key: 'sales-detail', label: 'المبيعات التفصيلي', ico: '🧾', desc: 'كل بند في كل فاتورة مع الربح', filters: ['customer'] },
  { key: 'purchases-detail', label: 'المشتريات التفصيلي', ico: '📦', desc: 'بنود المشتريات والمصاريف الإضافية', filters: ['supplier'] },
  { key: 'stock', label: 'المخزون الحالي', ico: '▦', desc: 'أرصدة كل مقاس وقيمة المخزون', filters: ['status'] },
  { key: 'item-movement', label: 'حركة الأصناف', ico: '↕', desc: 'وارد وصادر كل صنف', filters: ['product'] },
  { key: 'customer-aging', label: 'أعمار ديون العملاء', ico: '⏳', desc: 'المستحق حسب قدم الدين' },
  { key: 'supplier-aging', label: 'أرصدة الموردين', ico: '🏭', desc: 'ما علينا لكل مورد' },
  { key: 'expenses', label: 'المصروفات', ico: '💸', desc: 'كل مصروف حسب الحساب' },
  { key: 'revenues', label: 'الإيرادات', ico: '💰', desc: 'كل إيراد حسب الحساب' },
  { key: 'returns', label: 'المرتجعات', ico: '↩', desc: 'مرتجعات المبيعات والمشتريات' },
  { key: 'top-products', label: 'الأصناف الأكثر ربحية', ico: '🏆', desc: 'ترتيب الأصناف بالمبيعات والربح' },
  { key: 'vat', label: 'ضريبة القيمة المضافة', ico: '٪', desc: 'الوعاء والضريبة للمبيعات والمشتريات' },
  { key: 'journal', label: 'دفتر اليومية', ico: '📚', desc: 'كل الحركات مدين ودائن' }
];

VIEWS.reports = async (args) => {
  const first = (args && args[0]) || '';
  if (first) return reportView(first.split('?')[0], first.includes('?') ? first.split('?')[1] : '');
  $('#page-title').textContent = 'التقارير';
  $('#view').innerHTML = `
    <div class="grid c3">
      ${REPORTS_LIST.map(r => `<div class="card" style="cursor:pointer" onclick="location.hash='#/reports/${r.key}'">
        <div style="display:flex;gap:10px;align-items:center"><div style="font-size:22px">${r.ico}</div>
        <div><div style="font-weight:700">${esc(r.label)}</div><div style="font-size:12.5px;color:#6b7c78">${esc(r.desc)}</div></div></div>
      </div>`).join('')}
    </div>`;
};

async function reportView(key, qs) {
  const def = REPORTS_LIST.find(r => r.key === key) || { key, label: key };
  $('#page-title').textContent = def.label;
  const params = new URLSearchParams(qs || '');
  const from = params.get('from') || (today().slice(0, 8) + '01');
  const to = params.get('to') || today();
  const filt = def.filters || [];
  const custOpts = [{ v: '', t: 'كل العملاء' }].concat(S.customers.map(c => ({ v: c.id, t: c.name })));
  const supOpts = [{ v: '', t: 'كل الموردين' }].concat(S.suppliers.map(s => ({ v: s.id, t: s.name })));
  const prodOpts = [{ v: '', t: 'كل الأصناف' }].concat(S.products.map(p => ({ v: p.id, t: p.name })));
  $('#view').innerHTML = `
    <div class="toolbar">
      <a class="btn ghost" href="#/reports">← كل التقارير</a>
      ${filt.includes('customer') ? `<div style="min-width:180px">${select('r-cust', custOpts, params.get('customerId') || '')}</div>` : ''}
      ${filt.includes('supplier') ? `<div style="min-width:180px">${select('r-sup', supOpts, params.get('supplierId') || '')}</div>` : ''}
      ${filt.includes('product') ? `<div style="min-width:180px">${select('r-prod', prodOpts, params.get('productId') || '')}</div>` : ''}
      ${filt.includes('status') ? `<div style="min-width:150px">${select('r-status', [{ v: '', t: 'كل الحالات' }, { v: 'low', t: 'منخفض وما دونه' }, { v: 'out', t: 'نافذ فقط' }], params.get('status') || '')}</div>` : ''}
      <div>${field('من', input('r-from', from, 'date'))}</div>
      <div>${field('إلى', input('r-to', to, 'date'))}</div>
      <button class="btn" id="r-run">عرض</button>
      <button class="btn ghost" id="r-pdf">PDF</button>
      <button class="btn ghost" id="r-xls">Excel</button>
    </div>
    <div class="card" id="r-body"><div class="empty">جارٍ التحميل...</div></div>`;
  const q = () => {
    const p = new URLSearchParams();
    if (filt.includes('customer') && $('#r-cust').value) p.set('customerId', $('#r-cust').value);
    if (filt.includes('supplier') && $('#r-sup').value) p.set('supplierId', $('#r-sup').value);
    if (filt.includes('product') && $('#r-prod').value) p.set('productId', $('#r-prod').value);
    if (filt.includes('status') && $('#r-status').value) p.set('status', $('#r-status').value);
    if (key !== 'stock' && key !== 'customer-aging' && key !== 'supplier-aging' && key !== 'top-products') {
      p.set('from', $('#r-from').value); p.set('to', $('#r-to').value);
    }
    return p;
  };
  const load = async () => {
    const p = q();
    $('#r-body').innerHTML = '<div class="empty">جارٍ التحميل...</div>';
    try {
      const data = await api('/api/reports/' + key + '?' + p.toString());
      const summary = data.summary ? `<div class="grid c4" style="margin-bottom:14px">
        ${stat('صافي المبيعات', money(data.summary.revenue - data.summary.returns), '', 'good')}
        ${stat('تكلفة المبيعات', money(data.summary.cogs), '', '')}
        ${stat('إجمالي الربح', money(data.summary.gross), '', 'good')}
        ${stat('صافي الربح', money(data.summary.net), '', data.summary.net >= 0 ? 'good' : 'bad')}</div>` : '';
      $('#r-body').innerHTML = summary + `<div class="table-wrap"><table>
        <thead><tr>${data.columns.map(c => `<th class="${c.type === 'money' || c.type === 'num' ? 'num' : ''}">${esc(c.title)}</th>`).join('')}</tr></thead>
        <tbody>${data.rows.map(r => `<tr>${data.columns.map(c => `<td class="${c.type === 'money' || c.type === 'num' ? 'num' : ''}">${c.type === 'money' ? money(r[c.key]) : esc(r[c.key] == null ? '' : r[c.key])}</td>`).join('')}</tr>`).join('') || `<tr><td colspan="${data.columns.length}" class="empty">لا توجد بيانات في هذه الفترة</td></tr>`}</tbody>
        ${data.totals ? `<tfoot><tr style="font-weight:700;background:#f6faf9">${data.columns.map(c => `<td class="${c.type === 'money' || c.type === 'num' ? 'num' : ''}">${c.type === 'money' ? money(data.totals[c.key]) : esc(data.totals[c.key] == null ? '' : data.totals[c.key])}</td>`).join('')}</tr></tfoot>` : ''}
      </table></div>
      <div style="font-size:12px;color:#8a9a96;margin-top:10px">${data.meta.map(m => esc(m)).join(' — ')}</div>`;
    } catch (e) { $('#r-body').innerHTML = `<div class="empty">${esc(e.message)}</div>`; }
  };
  $('#r-run').addEventListener('click', load);
  $('#r-pdf').addEventListener('click', () => window.open('/api/reports/' + key + '.pdf?' + q().toString(), '_blank'));
  $('#r-xls').addEventListener('click', () => { location.href = '/api/reports/' + key + '.xlsx?' + q().toString(); });
  load();
}

/* ===== settings ===== */
VIEWS.settings = async () => {
  $('#page-title').textContent = 'الإعدادات';
  const st = S.settings;
  const editable = can('settings');
  $('#view').innerHTML = `
    <div class="grid c2">
      <div class="card">
        <h3>بيانات المؤسسة</h3>
        ${field('اسم المؤسسة', input('st-name', st.companyName, 'text', editable ? '' : 'disabled'))}
        <div class="row">${field('الهاتف', input('st-phone', st.companyPhone, 'text', editable ? '' : 'disabled'))}
        ${field('العنوان', input('st-addr', st.companyAddress, 'text', editable ? '' : 'disabled'))}</div>
        <div class="row">${field('العملة', input('st-cur', st.currency, 'text', editable ? '' : 'disabled'))}
        ${field('ضريبة القيمة المضافة %', input('st-vat', st.vatRate, 'number', editable ? '' : 'disabled'))}</div>
        ${field('حد الطلب الافتراضي', input('st-low', st.lowStockDefault, 'number', editable ? '' : 'disabled'))}
        ${field('ملاحظة أسفل الفواتير', input('st-footer', st.footerNote, 'text', editable ? '' : 'disabled'))}
        ${editable ? '<button class="btn" id="st-save">حفظ الإعدادات</button>' : '<div class="tag warn">للمدير فقط</div>'}
      </div>
      <div class="card">
        <h3>النسخ الاحتياطي والاستعادة</h3>
        <p style="font-size:13px;color:#6b7c78">نزّل نسخة من كل البيانات كملف واحد، أو استعدها على جهاز آخر.</p>
        <div class="row">
          <button class="btn ghost" id="st-backup">تنزيل نسخة احتياطية</button>
          ${editable ? '<button class="btn ghost" id="st-restore">استعادة من ملف</button>' : ''}
        </div>
        <input type="file" id="st-file" class="hidden" accept=".json">
        <div class="section-title">استيراد من إكسل</div>
        <p style="font-size:13px;color:#6b7c78">نزّل القالب، املأه، ثم ارفعه. يعمل مع أي قائمة في النظام.</p>
        <div class="pill-row">
          <button class="btn ghost sm imp" data-type="customers">العملاء</button>
          <button class="btn ghost sm imp" data-type="suppliers">الموردون</button>
          <button class="btn ghost sm imp" data-type="products">الأصناف</button>
          <button class="btn ghost sm imp" data-type="accounts">حسابات المصروفات</button>
        </div>
        <div class="section-title">ترقيم المستندات</div>
        <div class="kv">
          <b>فواتير المبيعات</b><span>${esc(st.prefixes.sale)}-2026-0001</span>
          <b>فواتير المشتريات</b><span>${esc(st.prefixes.purchase)}-2026-0001</span>
          <b>سندات القبض</b><span>${esc(st.prefixes.receipt)}-2026-0001</span>
          <b>سندات الصرف</b><span>${esc(st.prefixes.payment)}-2026-0001</span>
        </div>
      </div>
    </div>
    ${S.user.role === 'admin' ? `<div class="section-title">سجل العمليات</div><div class="card"><div class="table-wrap"><table>
      <thead><tr><th>الوقت</th><th>المستخدم</th><th>العملية</th><th>التفاصيل</th></tr></thead>
      <tbody>${(S.audit || []).map(a => `<tr><td>${esc(new Date(a.ts).toLocaleString('ar-EG'))}</td><td>${esc(a.user)}</td><td>${esc(a.action)}</td><td>${esc(a.detail)}</td></tr>`).join('') || '<tr><td colspan="4" class="empty">لا توجد عمليات</td></tr>'}</tbody>
    </table></div></div>` : ''}`;
  const sb = $('#st-save'); if (sb) sb.addEventListener('click', async () => {
    try {
      await api('/api/settings', { method: 'PUT', body: {
        companyName: $('#st-name').value, companyPhone: $('#st-phone').value, companyAddress: $('#st-addr').value,
        currency: $('#st-cur').value, vatRate: Number($('#st-vat').value || 0), lowStockDefault: Number($('#st-low').value || 0),
        footerNote: $('#st-footer').value
      } });
      await refresh(); toast('تم حفظ الإعدادات', 'ok'); route();
    } catch (e) { toast(e.message, 'bad'); }
  });
  $('#st-backup').addEventListener('click', () => { location.href = '/api/backup'; });
  const rb = $('#st-restore'); if (rb) rb.addEventListener('click', () => $('#st-file').click());
  $('#st-file').addEventListener('change', async (e) => {
    const f = e.target.files[0]; if (!f) return;
    if (!confirm('استعادة النسخة ستستبدل كل البيانات الحالية. متابعة؟')) return;
    const b64 = await fileToBase64(f);
    try { await api('/api/restore', { method: 'POST', body: { base64: b64 } }); await refresh(); toast('تمت الاستعادة', 'ok'); route(); }
    catch (err) { toast(err.message, 'bad'); }
  });
  $$('.imp').forEach(b => b.addEventListener('click', () => importDialog(b.dataset.type)));
};

function fileToBase64(file) {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result).split(',')[1]);
    r.onerror = rej;
    r.readAsDataURL(file);
  });
}

function importDialog(type) {
  const names = { customers: 'العملاء', suppliers: 'الموردين', products: 'الأصناف', accounts: 'حسابات المصروفات' };
  const m = modal({
    title: 'استيراد ' + (names[type] || type) + ' من إكسل',
    size: 'narrow',
    body: `<p style="font-size:13.5px;color:#5b6b67">نزّل القالب واملأه بنفس ترتيب الأعمدة، ثم ارفع الملف.</p>
      <div class="pill-row" style="margin-bottom:14px"><a class="btn ghost sm" href="/api/template/${type}.xlsx">تنزيل القالب</a></div>
      ${field('ملف Excel', '<input type="file" id="im-file" accept=".xlsx,.xls">')}
      <div id="im-msg" style="font-size:13px;color:#6b7c78"></div>`,
    footer: `<button class="btn" id="im-go">استيراد</button><button class="btn ghost" data-close>إلغاء</button>`
  });
  $('#im-go').addEventListener('click', async () => {
    const f = $('#im-file').files[0];
    if (!f) return toast('اختر ملفاً', 'bad');
    try {
      $('#im-msg').textContent = 'جارٍ الاستيراد...';
      const b64 = await fileToBase64(f);
      const r = await api('/api/import/' + type, { method: 'POST', body: { base64: b64 } });
      $('#im-msg').textContent = 'تم استيراد ' + r.imported + ' صف.';
      await refresh(); toast('تم استيراد ' + r.imported + ' صف', 'ok');
    } catch (e) { $('#im-msg').textContent = e.message; toast(e.message, 'bad'); }
  });
}

/* ===== users ===== */
VIEWS.users = async () => {
  $('#page-title').textContent = 'المستخدمون والصلاحيات';
  if (S.user.role !== 'admin') { $('#view').innerHTML = '<div class="card empty">هذه الشاشة للمدير فقط.</div>'; return; }
  const perms = { admin: 'كل الصلاحيات + إدارة المستخدمين والإعدادات', manager: 'كل العمليات والتقارير، بدون إدارة المستخدمين', accountant: 'فواتير، تحصيل، مصروفات، تقارير' };
  $('#view').innerHTML = `
    <div class="toolbar"><button class="btn" id="u-new">+ مستخدم جديد</button></div>
    <div class="card"><div class="table-wrap"><table>
      <thead><tr><th>الاسم</th><th>اسم الدخول</th><th>الدور</th><th>الحالة</th><th></th></tr></thead>
      <tbody>${S.users.map(u => `<tr>
        <td><b>${esc(u.name)}</b></td><td>${esc(u.username)}</td><td>${esc(roleLabel(u.role))}</td>
        <td>${u.active ? '<span class="tag ok">نشط</span>' : '<span class="tag bad">موقوف</span>'}</td>
        <td><button class="btn ghost sm u-edit" data-id="${u.id}">تعديل</button>
        ${u.id !== S.user.id ? `<button class="btn ghost sm u-del" data-id="${u.id}" style="color:#c0392b">حذف</button>` : ''}</td></tr>`).join('')}</tbody>
    </table></div></div>
    <div class="grid c3" style="margin-top:14px">
      ${Object.keys(perms).map(r => `<div class="card"><h3>${esc(roleLabel(r))}</h3><div style="font-size:13px;color:#5b6b67">${esc(perms[r])}</div></div>`).join('')}
    </div>`;
  $('#u-new').addEventListener('click', () => userForm());
  $$('.u-edit').forEach(b => b.addEventListener('click', () => userForm(S.users.find(u => u.id === b.dataset.id))));
  $$('.u-del').forEach(b => b.addEventListener('click', async () => {
    if (!confirm('حذف المستخدم؟')) return;
    try { await api('/api/users/' + b.dataset.id, { method: 'DELETE' }); await refresh(); toast('تم الحذف', 'ok'); route(); }
    catch (e) { toast(e.message, 'bad'); }
  }));
};

function userForm(u) {
  const isNew = !u;
  u = u || { name: '', username: '', role: 'accountant', active: true };
  const m = modal({
    title: isNew ? 'مستخدم جديد' : 'تعديل المستخدم', size: 'narrow',
    body: `<div class="row">${field('الاسم', input('u-name', u.name))}${field('اسم الدخول', input('u-username', u.username))}</div>
      <div class="row">${field('الدور', select('u-role', [{ v: 'admin', t: 'مدير النظام' }, { v: 'manager', t: 'مدير' }, { v: 'accountant', t: 'محاسب' }], u.role))}
      ${field('الحالة', select('u-active', [{ v: '1', t: 'نشط' }, { v: '0', t: 'موقوف' }], u.active ? '1' : '0'))}</div>
      ${field(isNew ? 'كلمة المرور' : 'كلمة مرور جديدة (اتركها فارغة لعدم التغيير)', input('u-pass', '', 'password'))}`,
    footer: `<button class="btn" id="u-save">حفظ</button><button class="btn ghost" data-close>إلغاء</button>`
  });
  $('#u-save').addEventListener('click', async () => {
    const body = { name: $('#u-name').value.trim(), username: $('#u-username').value.trim(), role: $('#u-role').value, active: $('#u-active').value === '1' };
    if ($('#u-pass').value) body.password = $('#u-pass').value;
    if (!body.name || !body.username) return toast('الاسم واسم الدخول مطلوبان', 'bad');
    if (isNew && !body.password) return toast('كلمة المرور مطلوبة', 'bad');
    try {
      if (isNew) await api('/api/users', { method: 'POST', body });
      else await api('/api/users/' + u.id, { method: 'PUT', body });
      await refresh(); m.close(); toast('تم الحفظ', 'ok'); route();
    } catch (e) { toast(e.message, 'bad'); }
  });
}

/* ===== boot ===== */
boot();
