'use strict';
const XLSX = require('xlsx');

function build(sheets) {
  const wb = XLSX.utils.book_new();
  for (const s of sheets) {
    const aoa = [];
    if (s.title) { aoa.push([s.title]); aoa.push([]); }
    if (s.meta) s.meta.forEach(m => aoa.push([m]));
    if (s.meta) aoa.push([]);
    aoa.push(s.header);
    (s.rows || []).forEach(r => aoa.push(r));
    if (s.totals) { aoa.push([]); aoa.push(s.totals); }
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws['!cols'] = s.header.map((h, i) => ({ wch: Math.max(12, String(h).length + 4) }));
    XLSX.utils.book_append_sheet(wb, ws, (s.name || 'Sheet1').slice(0, 30));
  }
  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
}

function parse(buffer) {
  const wb = XLSX.read(buffer, { type: 'buffer' });
  const out = {};
  for (const name of wb.SheetNames) {
    const rows = XLSX.utils.sheet_to_json(wb.Sheets[name], { defval: '' });
    out[name] = rows;
  }
  return out;
}

function firstSheetRows(buffer) {
  const wb = XLSX.read(buffer, { type: 'buffer' });
  const ws = wb.Sheets[wb.SheetNames[0]];
  return XLSX.utils.sheet_to_json(ws, { defval: '', raw: false });
}

module.exports = { build, parse, firstSheetRows, XLSX };
