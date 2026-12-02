/* Personal OS · Mi cerebro: service worker mínimo para que la página se pueda instalar y abra sin red.
 * Solo guarda la cáscara de la página (red primero, caché de respaldo). Nunca toca las llamadas a Supabase. */
'use strict';
// OJO: subir este número en CADA cambio de la página (app.js, app.css, index.html). Es lo que hace que el celular
// detecte la versión nueva y se recargue solo.
const CACHE = 'mi-cerebro-v5';
const CASCARA = ['./', 'index.html', 'app.js', 'app.css', 'manifest.webmanifest', 'icono-192.png', 'icono-512.png', 'apple-touch-icon.png', 'favicon.png'];

self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(CASCARA)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== self.location.origin) return;   // Supabase y lo ajeno: directo a la red
  // Red primero y sin la caché HTTP del navegador (GitHub Pages da 10 min): siempre lo último publicado.
  const pedido = e.request.mode === 'navigate' ? fetch(e.request.url, { cache: 'no-cache', credentials: 'same-origin' }) : fetch(e.request, { cache: 'no-cache' });
  e.respondWith(pedido.then((r) => {
    if (r.ok) { const copia = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copia)); }
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true }).then((r) => r || caches.match('index.html'))));
});
