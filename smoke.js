// فحص تشغيل محلي (مش بيتحط في التطبيق النهائي)
'use strict';
const { app, BrowserWindow, protocol, session } = require('electron');
const path = require('node:path');
const fs = require('node:fs');

const APP_ROOT = path.join(__dirname, 'app');
const MIME = { '.html':'text/html; charset=utf-8', '.js':'text/javascript; charset=utf-8', '.css':'text/css; charset=utf-8', '.webmanifest':'application/manifest+json', '.svg':'image/svg+xml', '.png':'image/png' };

protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } }]);

app.whenReady().then(() => {
  protocol.handle('app', (request) => {
    const url = new URL(request.url);
    let rel = decodeURIComponent(url.pathname);
    if (!rel || rel === '/') rel = '/index.html';
    const filePath = path.normalize(path.join(APP_ROOT, rel));
    if (!filePath.startsWith(APP_ROOT) || !fs.existsSync(filePath)) {
      return new Response('Not found', { status: 404 });
    }
    return new Response(fs.readFileSync(filePath), { headers: { 'content-type': MIME[path.extname(filePath).toLowerCase()] || 'application/octet-stream' } });
  });

  session.defaultSession.setPermissionRequestHandler((wc, permission, cb) => cb(permission === 'media'));
  session.defaultSession.setPermissionCheckHandler((wc, permission) => permission === 'media');

  const win = new BrowserWindow({ width: 420, height: 880, show: true, webPreferences: { contextIsolation: true, sandbox: true } });
  win.loadURL('app://lamha/index.html');

  win.webContents.on('did-finish-load', async () => {
    await new Promise((r) => setTimeout(r, 2500));
    try {
      const result = await win.webContents.executeJavaScript(`(async () => {
        const q = (s) => document.querySelector(s);
        const sleep = (ms) => new Promise(r => setTimeout(r, ms));
        const waitFor = async (fn, ms) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { const v = fn(); if (v) return v; await sleep(150); } return null; };
        const out = [];
        out.push('hasMediaDevices=' + !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia));
        out.push('secureContext=' + window.isSecureContext);
        out.push('origin=' + location.origin);
        out.push('chips=' + document.querySelectorAll('.chip').length);
        const live = await waitFor(() => !q('#btnShutter').disabled, 8000);
        out.push('camera=' + (live ? 'live' : 'failed'));
        out.push('videoSize=' + q('#cam').videoWidth + 'x' + q('#cam').videoHeight);
        if (live) {
          q('#btnShutter').click();
          const saved = await waitFor(() => q('#galleryThumb').src.startsWith('blob:'), 6000);
          out.push('shotSaved=' + !!saved);
        }
        return out.join(' | ');
      })()`);
      console.log('SMOKE ' + result);
      const img = await win.webContents.capturePage();
      fs.writeFileSync('/downloads/lamha-windows-smoke.png', img.toPNG());
      console.log('SMOKE screenshot=/downloads/lamha-windows-smoke.png');
    } catch (e) {
      console.log('SMOKE error=' + e.message);
    }
    app.quit();
  });
});
