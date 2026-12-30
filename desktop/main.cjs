const { app, BrowserWindow, net, protocol } = require('electron');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const webRoot = path.join(__dirname, '..', 'dist');
protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } },
]);

function serveBundle(request) {
  const url = new URL(request.url);
  if (url.host !== 'flaggerism') return new Response(null, { status: 404 });

  const pathname = decodeURIComponent(url.pathname);
  const file = path.resolve(webRoot, `.${pathname === '/' ? '/index.html' : pathname}`);
  const relative = path.relative(webRoot, file);
  if (!relative || relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) {
    return new Response(null, { status: 403 });
  }
  return net.fetch(pathToFileURL(file).href);
}

function createWindow() {
  const window = new BrowserWindow({
    title: 'Flaggerism',
    width: 1280,
    height: 860,
    minWidth: 360,
    minHeight: 480,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', (event) => event.preventDefault());
  window.loadURL('app://flaggerism/index.html');
}

app.whenReady().then(() => {
  protocol.handle('app', serveBundle);
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
