/**
 * KEEPCOOL WORLD TOUR — sw.js
 * Permet d'installer le site comme une appli. Toujours le réseau d'abord :
 * la dernière version des pages s'affiche dès qu'il y a Internet. Sans réseau,
 * la dernière page vue reste lisible. Les échanges avec Supabase ne sont
 * jamais gardés.
 */
var CACHE = 'kcwt-v2';
self.addEventListener('install', function () { self.skipWaiting(); });
self.addEventListener('activate', function (e) { e.waitUntil(self.clients.claim()); });
self.addEventListener('fetch', function (e) {
  var r = e.request;
  if (r.method !== 'GET' || new URL(r.url).origin !== self.location.origin) return;
  e.respondWith(fetch(r).then(function (rep) {
    if (rep.ok) { var copie = rep.clone(); caches.open(CACHE).then(function (c) { c.put(r, copie); }); }
    return rep;
  }).catch(function () { return caches.match(r); }));
});
