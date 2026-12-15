'use strict';

const { app, BrowserWindow, protocol, session } = require('electron');
const path = require('node:path');
const fs = require('node:fs');

const APP_ROOT = path.join(__dirname, 'app');

// بروتوكول داخلي آمن: بيخلي الكاميرا تشتغل (سياق آمن) من غير أي سيرفر أو شبكة
protocol.registerSchemesAsPrivileged([
  {
    scheme: 'app',
    privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true }
  }
]);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg'
};

function registerProtocol() {
  protocol.handle('app', (request) => {
    try {
      const url = new URL(request.url);
      let rel = decodeURIComponent(url.pathname);
      if (!rel || rel === '/') {
        rel = '/index.html';
      }
      const filePath = path.normalize(path.join(APP_ROOT, rel));
      if (!filePath.startsWith(APP_ROOT)) {
        return new Response('Forbidden', { status: 403 });
      }
      if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
        return new Response('Not found', { status: 404 });
      }
      const type = MIME[path.extname(filePath).toLowerCase()] || 'application/octet-stream';
      return new Response(fs.readFileSync(filePath), { headers: { 'content-type': type } });
    } catch (error) {
      return new Response('Error', { status: 500 });
    }
  });
}

function blockAllNetwork() {
  // أي طلب مش من جوه التطبيق بيتلغي — التطبيق مش بيعتمد على الشبكة أصلًا
  session.defaultSession.webRequest.onBeforeRequest((details, callback) => {
    const url = details.url || '';
    const local = url.startsWith('app://') || url.startsWith('blob:') ||
      url.startsWith('data:') || url.startsWith('devtools://');
    callback({ cancel: !local });
  });
}

function allowCamera() {
  session.defaultSession.setPermissionRequestHandler((webContents, permission, callback) => {
    callback(permission === 'media' || permission === 'camera' || permission === 'microphone');
  });
  session.defaultSession.setPermissionCheckHandler((webContents, permission) => {
    return permission === 'media';
  });
}

function createWindow() {
  const win = new BrowserWindow({
    width: 520,
    height: 940,
    minWidth: 380,
    minHeight: 620,
    backgroundColor: '#0A0A0C',
    autoHideMenuBar: true,
    title: 'لمحة',
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false
    }
  });

  // التطبيق قايم بذاته: مفيش نوافذ جديدة ولا ملاحة برّه
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith('app://')) {
      event.preventDefault();
    }
  });

  win.loadURL('app://lamha/index.html');
}

app.whenReady().then(() => {
  registerProtocol();
  blockAllNetwork();
  allowCamera();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
