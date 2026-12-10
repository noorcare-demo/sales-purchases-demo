'use strict';
const { app, BrowserWindow, Menu, dialog, shell, clipboard } = require('electron');
const path = require('path');
const net = require('net');
const os = require('os');
const http = require('http');
const fs = require('fs');

// Which build this is. Baked in at packaging time: the client build says 'clean',
// the practice build says 'demo'. It decides both the seed and the data folder.
const VARIANT = 'demo';
const CLEAN = VARIANT === 'clean';

// Keep the two variants apart in Windows itself (taskbar, shortcuts, Electron caches).
app.setName(CLEAN ? 'SalesSystem Clean' : 'SalesSystem');

// Each variant owns its own data folder, so a demo database can never be read by
// the client build even when both are run by the same Windows user.
//   clean -> %APPDATA%\\SalesSystem-Clean\\data
//   demo  -> %APPDATA%\\SalesSystem\\data
function dataDirFor(variant) {
  const root = variant === 'clean' ? 'SalesSystem-Clean' : 'SalesSystem';
  return path.join(app.getPath('appData'), root, 'data');
}

// Earlier builds stored data in Electron's default userData folder
// (%APPDATA%\\sales-purchases\\data). If such a database exists and the demo build
// has not created its own yet, copy it over once. Nothing is deleted or overwritten,
// and the clean build never looks at it.
function adoptLegacyDatabase(targetDir) {
  try {
    const legacy = path.join(app.getPath('appData'), 'sales-purchases', 'data', 'db.json');
    const target = path.join(targetDir, 'db.json');
    if (fs.existsSync(target) || !fs.existsSync(legacy)) return;
    fs.mkdirSync(targetDir, { recursive: true });
    fs.copyFileSync(legacy, target);
  } catch (e) { /* a failed copy must never stop the app from starting */ }
}

let win = null;
let PORT = 34567;

function freePort(start) {
  return new Promise(resolve => {
    const srv = net.createServer();
    srv.once('error', () => resolve(freePort(start + 1)));
    srv.listen(start, '0.0.0.0', () => {
      const p = srv.address().port;
      srv.close(() => resolve(p));
    });
  });
}

function lanAddress() {
  const nets = os.networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const ni of nets[name] || []) {
      if (ni.family === 'IPv4' && !ni.internal) return ni.address;
    }
  }
  return '127.0.0.1';
}

function waitServer(port, tries) {
  return new Promise((resolve, reject) => {
    const attempt = (n) => {
      const req = http.get({ host: '127.0.0.1', port, path: '/api/me' }, res => {
        res.resume();
        resolve(true);
      });
      req.on('error', () => {
        if (n <= 0) return reject(new Error('server did not start'));
        setTimeout(() => attempt(n - 1), 300);
      });
    };
    attempt(tries || 60);
  });
}

async function start() {
  PORT = await freePort(PORT);
  process.env.PORT = String(PORT);
  process.env.HOST = '0.0.0.0';
  process.env.SEED_MODE = VARIANT;
  process.env.DATA_DIR = dataDirFor(VARIANT);
  if (!CLEAN) adoptLegacyDatabase(process.env.DATA_DIR);
  require(path.join(__dirname, '..', 'server.js'));
  await waitServer(PORT, 80);

  win = new BrowserWindow({
    width: 1400, height: 900, minWidth: 1000, minHeight: 640,
    backgroundColor: '#f4f6f8',
    title: 'نظام المبيعات والمشتريات',
    webPreferences: { contextIsolation: true, nodeIntegration: false }
  });
  win.loadURL('http://127.0.0.1:' + PORT + '/');
  win.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' }; });

  const shareUrl = 'http://' + lanAddress() + ':' + PORT + '/';
  const template = [
    {
      label: 'النظام',
      submenu: [
        { label: 'تحديث الصفحة', accelerator: 'F5', click: () => win.reload() },
        { label: 'فتح في المتصفح', click: () => shell.openExternal('http://127.0.0.1:' + PORT + '/') },
        { type: 'separator' },
        { label: 'مكان حفظ البيانات', click: () => dialog.showMessageBox({ type: 'info', title: 'مكان البيانات', message: 'تُحفظ كل البيانات على هذا الجهاز في:', detail: process.env.DATA_DIR }) },
        { type: 'separator' },
        { label: 'خروج', role: 'quit' }
      ]
    },
    {
      label: 'الشبكة المحلية',
      submenu: [
        {
          label: 'مشاركة النظام مع أجهزة أخرى على نفس الواي فاي',
          click: () => {
            clipboard.writeText(shareUrl);
            dialog.showMessageBox({
              type: 'info', title: 'مشاركة على الشبكة المحلية',
              message: 'افتح هذا الرابط من أي جهاز متصل بنفس الشبكة:',
              detail: shareUrl + '\n\n(تم نسخ الرابط) — يلزم أن يكون هذا الجهاز مفتوحاً، وأن تسمح نافذة الحماية في ويندوز بالاتصال عند أول مرة.'
            });
          }
        }
      ]
    },
    { label: 'مساعدة', submenu: [{ label: 'حول البرنامج', click: () => dialog.showMessageBox({ type: 'info', title: 'حول', message: 'نظام المبيعات والمشتريات', detail: 'إصدار 1.0 — يعمل بدون إنترنت، والبيانات محفوظة على هذا الجهاز.' }) }] }
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

app.whenReady().then(start).catch(err => {
  dialog.showErrorBox('تعذر بدء النظام', String((err && err.message) || err));
  app.quit();
});
app.on('window-all-closed', () => app.quit());
