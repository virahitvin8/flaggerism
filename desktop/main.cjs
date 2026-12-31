const { app, BrowserWindow, dialog, net, protocol, session, shell, systemPreferences } = require('electron');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const appOrigin = 'app://flaggerism';
const releaseUrl = 'https://github.com/virahitvin8/flaggerism/releases';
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

function isAppDocument(url) {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'app:' && parsed.host === 'flaggerism';
  } catch {
    return false;
  }
}

function configureMicrophone() {
  session.defaultSession.setPermissionCheckHandler((contents, permission, origin, details) =>
    Boolean(contents && isAppDocument(contents.getURL()) && isAppDocument(origin) &&
      permission === 'media' && details.isMainFrame && details.mediaType === 'audio' &&
      (process.platform !== 'darwin' || systemPreferences.getMediaAccessStatus('microphone') === 'granted')));
  session.defaultSession.setPermissionRequestHandler((contents, permission, callback, details) => {
    const allowed = Boolean(contents && isAppDocument(contents.getURL()) &&
      isAppDocument(details.requestingUrl) && details.isMainFrame && permission === 'media' &&
      details.mediaTypes?.length === 1 && details.mediaTypes[0] === 'audio');
    if (allowed && process.platform === 'darwin') {
      systemPreferences.askForMediaAccess('microphone').then(callback, () => callback(false));
      return;
    }
    callback(allowed);
  });
}

async function checkForPreviewUpdate(window) {
  if (!app.isPackaged || process.platform === 'darwin' ||
      (process.platform === 'linux' && !process.env.APPIMAGE)) return;
  const { autoUpdater } = require('electron-updater');
  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = false;
  autoUpdater.allowPrerelease = true;
  autoUpdater.on('error', error => console.warn('Update check failed:', error.message));
  autoUpdater.once('update-available', async info => {
    if (window.isDestroyed()) return;
    const { response } = await dialog.showMessageBox(window, {
      type: 'info',
      title: 'Flaggerism update',
      message: `Flaggerism ${info.version} is available.`,
      detail: 'Download the new preview from GitHub Releases.',
      buttons: ['View release', 'Later'],
      defaultId: 0,
      cancelId: 1,
    });
    if (response === 0) await shell.openExternal(releaseUrl);
  });
  await autoUpdater.checkForUpdates();
}

function createWindow() {
  const window = new BrowserWindow({
    title: 'Flaggerism',
    icon: path.join(__dirname, 'icon.png'),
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
  window.loadURL(`${appOrigin}/index.html`);
  return window;
}

app.whenReady().then(() => {
  protocol.handle('app', serveBundle);
  configureMicrophone();
  const window = createWindow();
  window.webContents.once('did-finish-load', () => {
    checkForPreviewUpdate(window).catch(error => console.warn('Update check failed:', error.message));
  });
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
