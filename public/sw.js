// Guarda la app en el dispositivo para que abra sin conexión (como WhatsApp o Spotify).
// Primero la red: con conexión siempre se usa la versión recién publicada y se actualiza la copia
// guardada. Sin conexión (o si la red tarda más de 3 s) se usa la copia. Solo guarda los archivos de
// la app y la biblioteca de Supabase del CDN; nunca los datos ni las llamadas a la nube (eso lo
// hace app.js con su propia copia del diario).
const CACHE = 'focus-app-v2';
const CDN = 'https://cdn.jsdelivr.net/';
const SLOW = 3000;

const ours = url => {
  const u = new URL(url, self.location.href);
  return u.origin === self.location.origin || u.href.startsWith(CDN);
};

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', event => event.waitUntil((async () => {
  for (const key of await caches.keys()) if (key !== CACHE) await caches.delete(key);
  await self.clients.claim();
})()));

// La página avisa qué archivos ya cargó (la primera visita ocurre antes de que exista esta copia).
self.addEventListener('message', event => {
  if (event.data?.type !== 'cache' || !Array.isArray(event.data.urls)) return;
  event.waitUntil(caches.open(CACHE).then(cache => Promise.all([...new Set(event.data.urls)].filter(ours).map(async url => {
    try {
      if (await cache.match(url)) return;
      const res = await fetch(url);
      if (res.ok) await cache.put(url, res);
    } catch { /* se guardará la próxima vez */ }
  }))));
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET' || !ours(req.url)) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const net = fetch(req).then(res => {
      if (res.ok && (res.type === 'basic' || res.type === 'cors')) cache.put(req, res.clone()).catch(() => {});
      return res;
    });
    event.waitUntil(net.catch(() => {}));
    const nav = req.mode === 'navigate';
    const scope = self.registration.scope;
    const cached = await cache.match(req, { ignoreSearch: nav })
      || (nav && (await cache.match(new URL('index.html', scope).href) || await cache.match(scope)));
    if (!cached) return net;
    return Promise.race([net.catch(() => cached), new Promise(resolve => setTimeout(() => resolve(cached), SLOW))]);
  })());
});

// ——— Recordatorios (ver docs/notificaciones-push.md) ———
// Cada push trae { title, body, url, tag, key }. Siempre se muestra algo: iOS lo exige.
self.addEventListener('push', event => {
  let data = {};
  try { data = event.data?.json() || {}; } catch { /* push sin contenido válido */ }
  event.waitUntil(self.registration.showNotification(data.title || 'Focus', {
    body: data.body || '',
    icon: 'icons/estoico-productivity-icon.png',
    badge: 'icons/estoico-productivity-icon.png',
    tag: data.tag || data.key || 'focus', // la nueva reemplaza a la anterior del mismo tipo
    data: { url: data.url || './index.html', key: data.key || '' },
  }));
});

// Tocar la notificación: si la app ya está abierta, se lleva ahí; si no, se abre. Solo abre páginas
// de la propia app.
self.addEventListener('notificationclick', event => {
  event.notification.close();
  const { url, key } = event.notification.data || {};
  let target = new URL(url || './index.html', self.registration.scope);
  if (target.origin !== self.location.origin) target = new URL('./index.html', self.registration.scope);
  if (key) target.searchParams.set('n', key);
  event.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const app = [self.registration.scope, new URL('index.html', self.registration.scope).href];
    const win = wins.find(w => app.includes(w.url.split(/[?#]/)[0]));
    if (win) {
      win.postMessage({ type: 'open', url: target.href });
      try { await win.focus(); } catch { /* algunos navegadores no dejan enfocar */ }
      return;
    }
    await self.clients.openWindow(target.href);
  })());
});
