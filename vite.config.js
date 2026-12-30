import { defineConfig } from 'vite';
import { createHash } from 'node:crypto';

export default defineConfig({
  base: './',
  plugins: [{
    name: 'flaggerism-offline',
    generateBundle(_options, bundle) {
      const files = ['./', './index.html', './icon.svg', './manifest.webmanifest', ...Object.keys(bundle).map(name => `./${name}`)];
      const hash = createHash('sha256');
      for (const [name, item] of Object.entries(bundle)) {
        hash.update(name);
        hash.update(item.type === 'chunk' ? item.code : item.source);
      }
      const cacheName = `flaggerism-${hash.digest('hex').slice(0, 16)}`;
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: `
const CACHE = ${JSON.stringify(cacheName)};
const SHELL = ${JSON.stringify([...new Set(files)])};
self.addEventListener('install', event => event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(SHELL))));
self.addEventListener('activate', event => event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith('flaggerism-') && key !== CACHE).map(key => caches.delete(key)))).then(() => self.clients.claim())));
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET' || !SHELL.some(path => new URL(path, self.registration.scope).href === event.request.url)) return;
  event.respondWith(caches.match(event.request).then(cached => cached || fetch(event.request)));
});
` });
    }
  }]
});
