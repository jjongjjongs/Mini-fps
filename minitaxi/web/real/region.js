/* The real-roads mode's map is all of Seoul, cut into 1 km tiles (tools/seoul_tiles.py, seoul_marks.py; gzipped JSON in
   assets/seoul/). The mode builds a region of 2 x 2 tiles round the taxi - roads, lanes, junctions, buildings, all of
   real.js - and when the taxi comes within 250 m of the region's edge (where Seoul goes on) it carries the taxi over:
   its place, heading and speed are kept and the next region is built round it. Here the tiles are fetched and put
   together into the one block of data real.js reads (window.OSMDATA, SEOULARROWS, SEOULLINES), in the region's own
   metres (x east, y south from its north-west corner); then real.js is run. */
(function () {
  var RG = window.REGION = { T: 1000, n: 2 }; (window.TM = window.TM || []).push(['page', performance.now()]);
  function gunzip(buf) {
    if (typeof DecompressionStream === 'undefined') return Promise.reject(new Error('no DecompressionStream'));
    return new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).text(); }
  /* a file of the map: gzipped in the web build; the Android build un-gzips assets and drops the '.gz' (aapt), so the app
     has the plain .json - try that when the .gz is not there */
  function getJ(path) { return fetch(path + '.gz').then(function (r) { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); }).then(gunzip)
    .catch(function () { return fetch(path).then(function (r) { if (!r.ok) throw new Error(r.status); return r.text(); }); }); }
  /* the files' text is kept (40 at most): the next region shares half its tiles with this one, and a tile fetched ahead
     (RG.prefetch, as the taxi nears an edge) is ready when it is wanted. Each build parses its own copy, as it changes it */
  var CACHE = {}, order = [], cached = function (path) { if (!CACHE[path]) { CACHE[path] = getJ(path).catch(function () { return null; }); order.push(path); if (order.length > 40) delete CACHE[order.shift()]; } return CACHE[path]; };
  var parse = function (t) { try { return t ? JSON.parse(t) : null; } catch (e) { return null; } };
  function getTile(ix, iy) { return cached('seoul/' + ix + '_' + iy + '.json').then(parse); }
  /* where to build: where the taxi was carried over from (this page reloading itself at a region's edge), else where the
     saved game left it, else by Gwanghwamun */
  var st = null; try { st = JSON.parse(sessionStorage.getItem('minitaxi.region') || 'null'); } catch (e) {} RG.carried = !!st;
  if (!st) try { var sv = JSON.parse(localStorage.getItem('minitaxi.save.v1') || 'null'); if (sv && sv.pos) st = { x: sv.pos.x, y: sv.pos.y, a: sv.pos.a, v: 0 }; } catch (e) {}
  var IXP = fetch('seoul/index.json').then(function (r) { return r.json(); }).then(function (IX) { var have = {}; IX.tiles.forEach(function (t) { have[t[0] + '_' + t[1]] = 1; }); RG.index = IX; RG.have = have; return IX; });
  /* the region's tiles: the 2 x 2 whose middle is nearest (cx, cy) (absolute metres) */
  function regionAt(cx, cy) { var T = RG.T, tx0 = Math.round(cx / T) - 1, ty0 = Math.round(cy / T) - 1, want = []; for (var i = 0; i < RG.n; i++) for (var j = 0; j < RG.n; j++) if (RG.have[(tx0 + i) + '_' + (ty0 + j)]) want.push([tx0 + i, ty0 + j]); return { tx0: tx0, ty0: ty0, want: want }; }
  RG.load = function (st) { return IXP.then(function (IX) {
    var T = IX.T, have = RG.have;
    /* where to be: where the taxi was carried over from, else Sejong-daero by Gwanghwamun (37.5720 N, 126.9768 E) */
    var cx = st ? st.x : (126.9768 - IX.W) * IX.kx, cy = st ? st.y : (IX.N - 37.5720) * IX.ky;
    var ra = regionAt(cx, cy), tx0 = ra.tx0, ty0 = ra.ty0; RG.X0 = tx0 * T; RG.Y0 = ty0 * T; RG.tx0 = tx0; RG.ty0 = ty0;
    RG.start = st ? { x: st.x - RG.X0, y: st.y - RG.Y0, a: st.a, v: st.v || 0, keep: st.keep || null } : null;
    var want = ra.want;
    return Promise.all(want.map(function (t) { return getTile(t[0], t[1]); })).then(function (tl) { tl = tl.filter(Boolean); if (!tl.length) throw new Error('구역 데이터 없음');
      /* a big river is kept once, in w/<id>.json.gz; fetch each the region's tiles name */
      var ids = {}; tl.forEach(function (t) { ['water', 'islands'].forEach(function (k) { (t[k] || []).forEach(function (it) { if (it.f) ids[it.id] = 1; }); }); });
      (window.TM = window.TM || []).push(['tiles got', performance.now()]); var ks = Object.keys(ids), big = {};
      return Promise.all(ks.map(function (id) { return cached('seoul/w/' + id + '.json').then(parse).then(function (p) { big[id] = p; }).catch(function () {}); }))
        .then(function () { tl.forEach(function (t) { ['water', 'islands'].forEach(function (k) { (t[k] || []).forEach(function (it) { if (it.f) it.p = big[it.id]; }); t[k] = (t[k] || []).filter(function (it) { return !it.f || it.p; }); }); }); build(tl, IX); }); });
  }).catch(function (e) { document.body.insertAdjacentHTML('beforeend', '<div class="chip" style="left:50%;top:45%;transform:translateX(-50%)">지도를 불러오지 못했어요: ' + e + '</div>'); }); };
  RG.load(st);
  function build(tl, IX) {
    var X0 = RG.X0, Y0 = RG.Y0, Wr = RG.n * RG.T, Hr = RG.n * RG.T, sh = function (p) { return [Math.round((p[0] - X0) * 10) / 10, Math.round((p[1] - Y0) * 10) / 10]; };
    var nodes = {}, ways = {}, D = { name: '서울', w: Wr, h: Hr, pts: [], sig: [], roads: [], blds: [], parks: [], water: [], plazas: [], islands: [], walls: [], trees: [], monu: [], pois: [], stops: [], exits: [], restr: [], rails: [], woods: [], gb: [], credit: IX.credit, region: { X0: X0, Y0: Y0 } };
    var arrows = [], lines = {}, rails = {}, sigs = {}, restr = {}, whole = { water: {}, islands: {} };
    tl.forEach(function (t) { var nd = t.nodes || {}; for (var k in nd) nodes[k] = nd[k]; (t.ways || []).forEach(function (w) { ways[w.id] = w; }); (t.sig || []).forEach(function (s) { sigs[s] = 1; }); (t.restr || []).forEach(function (r) { restr[r.f + '>' + r.v + '>' + r.to + r.t] = r; });
      (t.blds || []).forEach(function (b) { b.p = b.p.map(sh); D.blds.push(b); }); ['parks', 'plazas'].forEach(function (k) { (t[k] || []).forEach(function (r) { D[k].push(r.map(sh)); }); });
      ['water', 'islands'].forEach(function (k) { (t[k] || []).forEach(function (it) { if (it.p) whole[k][it.id] = it.p; else D[k].push(it.map(sh)); }); });   /* water comes whole (one river is one shape), cut to the region below */
      (t.rails || []).forEach(function (r) { rails[r.id] = r; }); (t.woods || []).forEach(function (r) { D.woods.push(r.map(sh)); });
      (t.gb || []).forEach(function (q) { var p = sh([q[0], q[1]]); D.gb.push([p[0], p[1], q[2], q[3]]); });   /* the register's buildings OSM lacks (tools/seoul_fill.py) */
      (t.walls || []).forEach(function (w) { D.walls.push(w.map(sh)); }); (t.trees || []).forEach(function (p) { D.trees.push(sh(p)); });
      ['monu', 'pois', 'stops', 'exits'].forEach(function (k) { (t[k] || []).forEach(function (q) { var p = sh([q.x, q.y]); q.x = p[0]; q.y = p[1]; D[k].push(q); }); });
      (t.arrows || []).forEach(function (a) { var p = sh([a.x, a.y]); a.x = p[0]; a.y = p[1]; arrows.push(a); }); (t.lines || []).forEach(function (l) { if (!lines[l.i]) { l.p = l.p.map(sh); lines[l.i] = l; } }); });
    var clip = function (r) { var out = r; [[1, 0, 0], [-1, 0, -Wr], [0, 1, 0], [0, -1, -Hr]].forEach(function (E) { if (!out.length) return; var inp = out; out = []; for (var i = 0; i < inp.length; i++) { var A = inp[i], B = inp[(i + 1) % inp.length], da = A[0] * E[0] + A[1] * E[1] - E[2], db = B[0] * E[0] + B[1] * E[1] - E[2];
      if (da >= 0) out.push(A); if ((da >= 0) !== (db >= 0)) { var t = da / (da - db); out.push([A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t]); } } }); return out; };
    ['water', 'islands'].forEach(function (k) { Object.keys(whole[k]).forEach(function (id) { var c = clip(whole[k][id].map(sh)); if (c.length > 2) D[k].push(c); }); });
    // the roads: whole ways from the tiles, cut to the parts inside the region (as osm2game.py cut them to its box)
    var idx = {}, inside = function (p) { return p[0] >= X0 - 2 && p[0] <= X0 + Wr + 2 && p[1] >= Y0 - 2 && p[1] <= Y0 + Hr + 2; }, ix = function (id) { if (idx[id] == null) { idx[id] = D.pts.length; D.pts.push(sh(nodes[id])); } return idx[id]; };
    Object.keys(ways).forEach(function (id) { var w = ways[id], run = [];
      w.n.concat([null]).forEach(function (r) { if (r != null && nodes[r] && inside(nodes[r])) { run.push(r); return; } if (run.length > 1) D.roads.push({ id: w.id, k: w.k, l: w.l, o: w.o, n: run.map(ix), nm: w.nm, br: w.br, tn: w.tn, ly: w.ly || 0 }); run = []; }); });
    /* the railways, cut to the parts inside the region */
    Object.keys(rails).forEach(function (id) { var r = rails[id], run = []; r.p.concat([null]).forEach(function (p) { if (p && inside(p)) { run.push(sh(p)); return; } if (run.length > 1) D.rails.push({ k: r.k, br: r.br, sv: r.sv, p: run }); run = []; }); });
    Object.keys(sigs).forEach(function (s) { if (idx[s] != null) D.sig.push(idx[s]); });
    Object.keys(restr).forEach(function (k) { var r = restr[k]; if (idx[r.v] != null) D.restr.push({ t: r.t, f: r.f, v: idx[r.v], to: r.to }); });
    (window.TM = window.TM || []).push(['tiles fetched+merged', performance.now()]); window.OSMDATA = D; window.SEOULARROWS = arrows; window.SEOULLINES = Object.keys(lines).map(function (k) { return lines[k]; });
    if (window.realWorld) window.realWorld(); else { var s = document.createElement('script'); s.src = 'real.js'; document.body.appendChild(s); } }
  /* carrying the taxi over: called by real.js when the taxi nears the edge of the region and Seoul goes on that way */
  /* carrying the taxi over: the next region is built on this page (no reload), the chip shown meanwhile */
  RG.carry = function (x, y, a, v, keep) { window.TM = [['carry', performance.now()]]; var st2 = { x: x + RG.X0, y: y + RG.Y0, a: a, v: v, keep: keep }; RG.carried = true; RG.t0 = performance.now();
    var chip = document.getElementById('rgchip'); if (!chip) { document.body.insertAdjacentHTML('beforeend', '<div id="rgchip" class="chip" style="left:50%;top:45%;transform:translateX(-50%);font-size:16px;z-index:9">다음 구역 불러오는 중…</div>'); chip = document.getElementById('rgchip'); } chip.hidden = false;
    setTimeout(function () { RG.load(st2).then(function () { (function hide() { if (window.RR && RR.ready) { chip.hidden = true; RG.lastSwap = performance.now() - RG.t0; } else requestAnimationFrame(hide); })(); }); }, 30); };
  /* ahead of an edge: the tiles of the region the taxi would go on into are fetched now (they are kept), so at the edge
     only the building is left to do */
  RG.prefetch = function (x, y, a) { if (!RG.have) return; var ax = x + RG.X0 + Math.sin(a) * 250, ay = y + RG.Y0 - Math.cos(a) * 250, ra = regionAt(ax, ay);
    ra.want.forEach(function (t) { cached('seoul/' + t[0] + '_' + t[1] + '.json'); }); };
  RG.edgeNear = function (x, y) { var T = RG.T, m = 250, Wr = RG.n * T; if (x > m && y > m && x < Wr - m && y < Wr - m) return false;
    var tx = Math.floor((x + RG.X0) / T), ty = Math.floor((y + RG.Y0) / T), dx = x < m ? -1 : x > Wr - m ? 1 : 0, dy = y < m ? -1 : y > Wr - m ? 1 : 0;
    return !!(RG.have[(tx + dx) + '_' + (ty + dy)] || RG.have[(tx + dx) + '_' + ty] || RG.have[tx + '_' + (ty + dy)]); };
})();
