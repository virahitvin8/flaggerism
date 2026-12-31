import { defineConfig } from 'vite';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

export default defineConfig({
  base: './',
  plugins: [{
    name: 'flaggerism-offline',
    generateBundle(_options, bundle) {
      const files = ['./', './index.html', './icon.svg', './icon-192.png', './icon-512.png', './manifest.webmanifest', ...Object.keys(bundle).map(name => `./${name}`)];
      const hash = createHash('sha256');
      for (const file of ['icon.svg', 'icon-192.png', 'icon-512.png', 'manifest.webmanifest']) {
        hash.update(readFileSync(new URL(`./public/${file}`, import.meta.url)));
      }
      for (const [name, item] of Object.entries(bundle)) {
        hash.update(name);
        hash.update(item.type === 'chunk' ? item.code : item.source);
      }
      const cacheName = `flaggerism-v2-${hash.digest('hex').slice(0, 16)}`;
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: `
const CACHE = ${JSON.stringify(cacheName)};
const SHELL = ${JSON.stringify([...new Set(files)])};
self.addEventListener('install', event => event.waitUntil((async () => {
  const previous = await caches.keys();
  const cache = await caches.open(CACHE);
  await cache.addAll(SHELL);
  // The first release did not support in-app update messages. Activate once
  // during migration so a normal refresh can load the new workspace.
  if (previous.some(key => /^flaggerism-[a-f0-9]{16}$/.test(key))) await self.skipWaiting();
})()));
self.addEventListener('message', event => {
  if (event.data === 'ACTIVATE_UPDATE') self.skipWaiting();
});
self.addEventListener('activate', event => event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith('flaggerism-') && key !== CACHE).map(key => caches.delete(key)))).then(() => self.clients.claim())));
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET' || !SHELL.some(path => new URL(path, self.registration.scope).href === event.request.url)) return;
  event.respondWith(caches.match(event.request).then(cached => cached || fetch(event.request)));
});
` });
    }
  }]
});
