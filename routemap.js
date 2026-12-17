/* Shared route drawing for the debrief logger (index.html) and the route map page (route.html).
   Needs Leaflet (window.L). Points: {t: seconds, label, lat, lng, mph, state: "E"|"M"|"P"|"", acc}.
   Events: {time, lat, lng, mph, state, category, what, location}. */
(function(){
  "use strict";
  var LEAFLET_JS = "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js";
  var LEAFLET_CSS = "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.css";

  var STATE_NAME = { E:"Autonomy engaged", M:"Manual", P:"Paused", "":"Not recorded" };
  var STATE_COLOR = { E:"#1e9e55", M:"#2f66ff", P:"#e8a200", "":"#8a99ad" };
  var SPEED_BINS = [
    { max:1,   color:"#8a99ad", label:"Stopped" },
    { max:15,  color:"#2f66ff", label:"1 to 15 mph" },
    { max:30,  color:"#1e9e55", label:"15 to 30 mph" },
    { max:45,  color:"#e8a200", label:"30 to 45 mph" },
    { max:999, color:"#e5484d", label:"45 mph and up" }
  ];
  var CAT_COLOR = { Safety:"#e5484d", Blocker:"#e8a200", Observation:"#3d8bfd", "":"#ff5a3c" };

  function speedBin(mph){ if(mph == null) return { color:"#8a99ad", label:"No speed" }; for(var i=0;i<SPEED_BINS.length;i++) if(mph < SPEED_BINS[i].max) return SPEED_BINS[i]; return SPEED_BINS[SPEED_BINS.length-1]; }
  function stateCode(s){ s = String(s||""); if(STATE_NAME[s] && s.length < 2) return s; if(/engag/i.test(s)) return "E"; if(/manual/i.test(s)) return "M"; if(/pause/i.test(s)) return "P"; return ""; }
  function esc(s){ return String(s==null?"":s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;"); }

  function metersBetween(a, b){
    var R = 6371000, r = Math.PI/180, dLat = (b.lat-a.lat)*r, dLng = (b.lng-a.lng)*r;
    var s = Math.sin(dLat/2)*Math.sin(dLat/2) + Math.cos(a.lat*r)*Math.cos(b.lat*r)*Math.sin(dLng/2)*Math.sin(dLng/2);
    return 2*R*Math.asin(Math.min(1, Math.sqrt(s)));
  }

  function stats(points){
    var m = 0, eng = 0, top = 0;
    for(var i=1;i<points.length;i++){
      var a = points[i-1], b = points[i];
      if((a.acc != null && a.acc > 160) || (b.acc != null && b.acc > 160)) continue;
      var d = metersBetween(a, b), dt = b.t - a.t;
      if(dt > 60) continue;   // a gap (app closed or screen locked): no straight-line miles across it
      if(dt > 0 && (d/1609.344)/(dt/3600) > 120) continue;
      m += d; if(a.state === "E" && b.state === "E") eng += d;
    }
    points.forEach(function(p){ if(p.mph != null && (p.acc == null || p.acc <= 160) && p.mph > top) top = p.mph; });
    return { miles: m/1609.344, engagedMiles: eng/1609.344, top: top };
  }

  var _loading = null;
  function loadLeaflet(){
    if(window.L) return Promise.resolve(window.L);
    if(_loading) return _loading;
    _loading = new Promise(function(res, rej){
      var css = document.createElement("link"); css.rel = "stylesheet"; css.href = LEAFLET_CSS; document.head.appendChild(css);
      var s = document.createElement("script"); s.src = LEAFLET_JS;
      s.onload = function(){ res(window.L); }; s.onerror = function(){ _loading = null; rej(new Error("map library did not load")); };
      document.head.appendChild(s);
    });
    return _loading;
  }

  /* Draws or redraws the route. Returns a handle with .map and .setMode(mode). mode: "state" or "speed". */
  function draw(el, points, events, opts){
    opts = opts || {};
    var L = window.L;
    var map = el._routeMap;
    if(!map){
      map = L.map(el, { zoomControl:true, attributionControl:true, preferCanvas:true });
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom:19, attribution:"&copy; OpenStreetMap contributors" }).addTo(map);
      el._routeMap = map;
    }
    if(el._routeLayer) map.removeLayer(el._routeLayer);
    var layer = L.layerGroup().addTo(map); el._routeLayer = layer;
    var mode = opts.mode || "state", bounds = [];

    function colorOf(p){ return mode === "speed" ? speedBin(p.mph).color : STATE_COLOR[p.state || ""]; }
    // Each stretch between two points takes the color of the point it starts from.
    var seg = [], segColor = null, segCount = 0;
    function flush(){ if(seg.length > 1){ L.polyline(seg, { color:segColor, weight:5, opacity:.9 }).addTo(layer); segCount++; } }
    for(var i=0;i<points.length;i++){
      var p = points[i], ll = [p.lat, p.lng];
      bounds.push(ll);
      if(i === 0){ seg = [ll]; segColor = colorOf(p); continue; }
      var q = points[i-1], gap = (p.t - q.t) > 90 && metersBetween(q, p) > 250;
      if(gap){
        flush();
        L.polyline([[q.lat,q.lng], ll], { color:"#8a99ad", weight:2, dashArray:"4 6", opacity:.8 }).bindTooltip("GPS gap").addTo(layer);
        seg = [ll]; segColor = colorOf(p); continue;
      }
      var c = colorOf(q);
      if(c !== segColor){ flush(); seg = [[q.lat,q.lng]]; segColor = c; }
      seg.push(ll);
    }
    flush();
    el._segCount = segCount;
    if(points.length){
      var s0 = points[0], s1 = points[points.length-1];
      L.circleMarker([s0.lat,s0.lng], { radius:6, color:"#fff", weight:2, fillColor:"#1e9e55", fillOpacity:1 }).bindTooltip("Start " + (s0.label||"")).addTo(layer);
      L.circleMarker([s1.lat,s1.lng], { radius:6, color:"#fff", weight:2, fillColor:"#111", fillOpacity:1 }).bindTooltip("End " + (s1.label||"")).addTo(layer);
    }
    (events||[]).forEach(function(e, i){
      if(e.lat == null || e.lng == null) return;
      bounds.push([e.lat, e.lng]);
      var cat = e.category || "";
      var html = "<b>" + esc(e.time||"") + (cat ? " · " + esc(cat) : "") + "</b><br>" +
        (e.mph != null ? esc(Math.round(e.mph)) + " mph · " : "") + esc(STATE_NAME[stateCode(e.state)]) +
        (e.location ? "<br>" + esc(e.location) : "") + (e.what ? "<br>" + esc(e.what) : "");
      var mk = L.circleMarker([e.lat, e.lng], { radius:9, color:"#fff", weight:2, fillColor:CAT_COLOR[cat] || CAT_COLOR[""], fillOpacity:1 }).bindPopup(html).addTo(layer);
      e._marker = mk;
    });
    if(bounds.length === 1) map.setView(bounds[0], 17);
    else if(bounds.length) map.fitBounds(bounds, { padding:[24,24], maxZoom:18 });
    else map.setView([37.77, -122.42], 11);
    setTimeout(function(){ map.invalidateSize(); }, 50);
    return { map: map };
  }

  function legend(mode){
    var items = mode === "speed" ? SPEED_BINS.map(function(b){ return [b.color, b.label]; })
      : ["E","M","P",""].map(function(k){ return [STATE_COLOR[k], STATE_NAME[k]]; });
    items = items.concat([[CAT_COLOR.Safety,"Safety event"],[CAT_COLOR.Blocker,"Blocker event"],[CAT_COLOR.Observation,"Observation event"]]);
    return items.map(function(it, i){
      var dot = i >= items.length - 3 ? "border-radius:50%;width:12px;height:12px" : "width:18px;height:5px;border-radius:3px";
      return '<span style="display:inline-flex;align-items:center;gap:6px;margin:2px 10px 2px 0;white-space:nowrap"><i style="display:inline-block;' + dot + ';background:' + it[0] + '"></i>' + esc(it[1]) + '</span>';
    }).join("");
  }

  window.RouteMap = { load: loadLeaflet, draw: draw, legend: legend, stats: stats, stateCode: stateCode,
    STATE_NAME: STATE_NAME, STATE_COLOR: STATE_COLOR, CAT_COLOR: CAT_COLOR, metersBetween: metersBetween };
})();
