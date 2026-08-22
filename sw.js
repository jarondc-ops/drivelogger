/* Drive Logger service worker — network-first so an online launch always gets the
   latest build (fixes stale/cached UI like pill-shaped tags reverting). Falls back
   to the last cached copy only when offline. POSTs (e.g. to the Ops sheet) pass through. */
var CACHE = "drivelogger-cache-v1";
self.addEventListener("install", function(e){ self.skipWaiting(); });
self.addEventListener("activate", function(e){ e.waitUntil(self.clients.claim()); });
self.addEventListener("fetch", function(e){
  var req = e.request;
  if(req.method !== "GET") return;                 // never intercept POST/PUT (Ops sheet sends)
  e.respondWith(
    fetch(req).then(function(res){
      try{ var copy = res.clone(); caches.open(CACHE).then(function(c){ c.put(req, copy); }); }catch(err){}
      return res;
    }).catch(function(){ return caches.match(req); })   // offline fallback
  );
});
