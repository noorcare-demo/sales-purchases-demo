'use strict';
const PDFDocument = require('pdfkit');
const path = require('path');

const F = {
  regular: path.join(__dirname, '..', 'assets', 'Tajawal-Regular.ttf'),
  bold: path.join(__dirname, '..', 'assets', 'Tajawal-Bold.ttf')
};
const AR = /[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/;

function segments(text) {
  const out = [];
  let buf = '';
  let bufAr = null;
  for (const ch of String(text)) {
    const ar = AR.test(ch);
    if (bufAr === null) { bufAr = ar; buf = ch; continue; }
    if (ar === bufAr) buf += ch;
    else { out.push({ t: buf, ar: bufAr }); buf = ch; bufAr = ar; }
  }
  if (buf) out.push({ t: buf, ar: !!bufAr });
  // merge trailing/leading spaces into neighbouring run to keep spacing natural
  return out;
}

function makeDoc(opts) {
  const o = Object.assign({ size: 'A4', margin: 36, bufferPages: true, lang: 'ar' }, opts || {});
  const doc = new PDFDocument(o);
  doc.registerFont('ar', F.regular);
  doc.registerFont('arB', F.bold);
  doc.font('ar');
  return doc;
}

function measure(doc, text, size, bold) {
  doc.font(bold ? 'arB' : 'ar').fontSize(size);
  return doc.widthOfString(String(text));
}

// draw a single line, right-aligned at xRight, segments laid out right-to-left
function line(doc, text, xRight, y, opts) {
  opts = opts || {};
  const size = opts.size || 10;
  doc.font(opts.bold ? 'arB' : 'ar').fontSize(size);
  const segs = segments(text == null ? '' : text);
  const widths = segs.map(s => doc.widthOfString(s.t));
  const total = widths.reduce((a, b) => a + b, 0);
  let x = xRight;
  for (let i = 0; i < segs.length; i++) {
    x -= widths[i];
    doc.fillColor(opts.color || '#111111');
    doc.text(segs[i].t, x, y, { lineBreak: false });
  }
  return total;
}

function wrapLines(doc, text, size, bold, maxWidth) {
  doc.font(bold ? 'arB' : 'ar').fontSize(size);
  const words = String(text).split(/\s+/).filter(Boolean);
  const lines = [];
  let cur = '';
  for (const w of words) {
    const test = cur ? cur + ' ' + w : w;
    if (doc.widthOfString(test) <= maxWidth || !cur) cur = test;
    else { lines.push(cur); cur = w; }
  }
  if (cur) lines.push(cur);
  return lines.length ? lines : [''];
}

function paragraph(doc, text, xRight, y, maxWidth, opts) {
  opts = opts || {};
  const size = opts.size || 10;
  const lh = opts.lineHeight || size * 1.65;
  const lines = wrapLines(doc, text, size, opts.bold, maxWidth);
  lines.forEach((ln, i) => line(doc, ln, xRight, y + i * lh, opts));
  return y + lines.length * lh;
}

function money(n, cur) {
  const v = Math.round((Number(n) || 0) * 100) / 100;
  const s = v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return cur ? s + ' ' + cur : s;
}

function header(doc, opts) {
  const { company, title, subtitle, meta, currency } = opts;
  const right = doc.page.width - doc.page.margins.right;
  const left = doc.page.margins.left;
  let y = doc.page.margins.top;
  doc.rect(left, y, right - left, 54).fill('#0f3d3e');
  line(doc, company || '', right - 12, y + 10, { size: 15, bold: true, color: '#ffffff' });
  line(doc, title || '', right - 12, y + 32, { size: 10, color: '#d8efe9' });
  y += 66;
  if (subtitle) { y = paragraph(doc, subtitle, right, y, right - left, { size: 9, color: '#444444' }) + 4; }
  if (meta && meta.length) {
    const colW = (right - left) / 2;
    meta.forEach((m, i) => {
      const col = i % 2;
      const xR = col === 0 ? right : right - colW;
      line(doc, m, xR - 4, y + Math.floor(i / 2) * 16, { size: 9, color: '#333333' });
    });
    y += Math.ceil(meta.length / 2) * 16 + 4;
  }
  return y;
}

// columns: [{title, key, width(relative), align:'right'|'left'|'center', type:'text'|'money'|'num'}]
function table(doc, opts) {
  const { columns, rows, currency } = opts;
  const left = doc.page.margins.left;
  const right = doc.page.width - doc.page.margins.right;
  const usable = right - left;
  const relSum = columns.reduce((a, c) => a + (c.width || 1), 0);
  const widths = columns.map(c => (c.width || 1) / relSum * usable);
  // right-to-left column x positions
  const xs = [];
  let acc = right;
  for (const w of widths) { acc -= w; xs.push({ x: acc, w }); }
  let y = opts.startY;
  const rowH = opts.rowHeight || 20;
  const headH = 22;

  const drawHead = () => {
    doc.rect(left, y, usable, headH).fill('#e8f0ee');
    columns.forEach((c, i) => {
      line(doc, c.title, xs[i].x + xs[i].w - 6, y + 6, { size: 9, bold: true, color: '#0f3d3e' });
    });
    y += headH;
    doc.moveTo(left, y).lineTo(right, y).strokeColor('#c9d8d4').stroke();
  };
  const ensure = (h) => {
    if (y + h > doc.page.height - doc.page.margins.bottom - 24) {
      doc.addPage();
      y = doc.page.margins.top;
      drawHead();
    }
  };
  drawHead();
  rows.forEach((r, idx) => {
    ensure(rowH);
    if (idx % 2 === 1) doc.rect(left, y, usable, rowH).fill('#f7faf9');
    columns.forEach((c, i) => {
      let v = r[c.key];
      if (c.type === 'money') v = money(v, '');
      if (c.type === 'num') v = String(v == null ? '' : v);
      line(doc, v == null ? '' : String(v), xs[i].x + xs[i].w - 6, y + 5, { size: 8.6, color: '#222222' });
    });
    y += rowH;
    doc.moveTo(left, y).lineTo(right, y).strokeColor('#edf2f1').stroke();
  });
  if (opts.totals) {
    ensure(rowH + 4);
    doc.rect(left, y, usable, rowH + 4).fill('#0f3d3e');
    const t = opts.totals;
    columns.forEach((c, i) => {
      let v = t[c.key];
      if (v == null) return;
      if (c.type === 'money') v = money(v, '');
      line(doc, String(v), xs[i].x + xs[i].w - 6, y + 7, { size: 9, bold: true, color: '#ffffff' });
    });
    y += rowH + 4;
  }
  return y;
}

function footers(doc, opts) {
  const range = doc.bufferedPageRange();
  const left = doc.page.margins.left;
  const right = doc.page.width - doc.page.margins.right;
  for (let i = range.start; i < range.start + range.count; i++) {
    doc.switchToPage(i);
    const y = doc.page.height - doc.page.margins.bottom + 6;
    doc.moveTo(left, y - 4).lineTo(right, y - 4).strokeColor('#c9d8d4').stroke();
    line(doc, (opts.footer || ''), right, y + 2, { size: 8, color: '#666666' });
    const total = range.count;
    doc.font('ar').fontSize(8).fillColor('#666666');
    doc.text(`Page ${i - range.start + 1} / ${total}`, left, y + 2, { lineBreak: false });
  }
}

function render(build) {
  return new Promise((resolve, reject) => {
    const doc = makeDoc();
    const chunks = [];
    doc.on('data', c => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    try { build(doc); doc.end(); } catch (e) { reject(e); }
  });
}

module.exports = { makeDoc, line, paragraph, wrapLines, table, header, footers, render, money, measure, segments };
