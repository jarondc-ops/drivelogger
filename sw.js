/* Test Debrief service worker. Network-first so an online launch always gets the latest build;
   falls back to the last cached copy offline. POSTs (the debrief submit) are never intercepted. */
var CACHE = "debrief-cache-v1";
self.addEventListener("install", function(e){ self.skipWaiting(); });
self.addEventListener("activate", function(e){ e.waitUntil(self.clients.claim()); });
self.addEventListener("fetch", function(e){
  var req = e.request;
  if(req.method !== "GET") return;
  e.respondWith(
    fetch(req).then(function(res){
      try{ var copy = res.clone(); caches.open(CACHE).then(function(c){ c.put(req, copy); }); }catch(err){}
      return res;
    }).catch(function(){ return caches.match(req); })
  );
});
