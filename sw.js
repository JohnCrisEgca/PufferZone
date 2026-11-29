/* SmokeZone Puffers service worker.
   It does ONE thing: when a page cannot load because there is no internet, show offline.html.
   It never stores products, prices, stock, orders or any account data, so what the customer
   sees is always the live shop. */
var CACHE = "pz-offline-v2";
var FILES = ["offline.html", "assets/icons/icon-192.png"];

self.addEventListener("install", function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(FILES); }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener("activate", function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener("fetch", function (e) {
  var req = e.request;
  // Only page navigations get the fallback; everything else goes straight to the network.
  if (req.mode !== "navigate") return;
  e.respondWith(
    fetch(req).catch(function () {
      return caches.match("offline.html");
    })
  );
});
