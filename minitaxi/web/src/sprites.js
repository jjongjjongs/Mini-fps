// sprites.js — every picture is drawn here in code, pixel by pixel, once, and kept: ground tiles, buildings (seen from the
// south and above, as in a 3/4 view: the roof is the footprint lifted by the building's height, the south face hangs below
// it), cars built as stacked slices so they turn smoothly and stay pixel-sharp, people, trees, lamps, station entrances.
'use strict';
(function () {
  var TS = MT.TS = 16, canvas = MT.canvas, shade = MT.shade, T = MT.T;
  var P = MT.PAL = { grass: '#6aa84f', grass2: '#5e9a45', forest: '#3f7a3a', road: '#4a4d52', road2: '#45484d', walk: '#b9b4a8', walk2: '#a9a397', curb: '#8a857a', water: '#3d7fb8', water2: '#4b8fc8', bank: '#9d9a90', lot: '#5c5f64', path: '#d2c6a6', field: '#c9a46e', bridge: '#6d7076', yellow: '#f2c230', white: '#e9e9e4' };

  function noiseTile(base, alt, n, seed) { var t = canvas(TS, TS), R = MT.rng(seed); t.x.fillStyle = base; t.x.fillRect(0, 0, TS, TS); t.x.fillStyle = alt; for (var i = 0; i < n; i++) t.x.fillRect(R.int(0, TS - 1), R.int(0, TS - 1), 1, 1); return t.c; }
  var tiles = {};
  MT.tiles = tiles;
  MT.makeTiles = function () {
    var v, k;
    tiles.grass = []; for (v = 0; v < 4; v++) { var g = canvas(TS, TS), R = MT.rng(11 + v); g.x.drawImage(noiseTile(P.grass, P.grass2, 26, 3 + v), 0, 0); g.x.fillStyle = '#7dbb5e'; for (k = 0; k < 4; k++) { var x = R.int(0, 14), y = R.int(1, 14); g.x.fillRect(x, y, 1, 1); g.x.fillRect(x + 1, y - 1, 1, 1); } tiles.grass.push(g.c); }
    tiles.forest = []; for (v = 0; v < 4; v++) tiles.forest.push(noiseTile(P.forest, '#356b31', 40, 21 + v));
    tiles.road = []; for (v = 0; v < 4; v++) tiles.road.push(noiseTile(P.road, P.road2, 22, 31 + v));
    tiles.walk = []; for (v = 0; v < 2; v++) { var w = canvas(TS, TS); w.x.fillStyle = P.walk; w.x.fillRect(0, 0, TS, TS); w.x.fillStyle = P.walk2; for (k = 0; k < TS; k += 4) { w.x.fillRect(0, k, TS, 1); w.x.fillRect(((k / 4) % 2) * 4 + v * 2, k, 1, 4); w.x.fillRect(((k / 4) % 2) * 4 + 8 + v * 2, k, 1, 4); } tiles.walk.push(w.c); }
    tiles.lot = []; for (v = 0; v < 2; v++) tiles.lot.push(noiseTile(P.lot, '#55585d', 18, 41 + v));
    tiles.path = []; for (v = 0; v < 2; v++) tiles.path.push(noiseTile(P.path, '#c4b796', 20, 51 + v));
    tiles.field = []; for (v = 0; v < 2; v++) tiles.field.push(noiseTile(P.field, '#bf9862', 24, 61 + v));
    tiles.bank = noiseTile(P.bank, '#8e8b82', 24, 71);
    tiles.bridge = noiseTile(P.bridge, '#64676d', 20, 81);
    tiles.water = []; for (v = 0; v < 4; v++) { var wa = canvas(TS, TS), Rw = MT.rng(91 + v); wa.x.fillStyle = P.water; wa.x.fillRect(0, 0, TS, TS); wa.x.fillStyle = P.water2; for (k = 0; k < 5; k++) wa.x.fillRect(Rw.int(0, 12), Rw.int(0, 15), Rw.int(2, 4), 1); wa.x.fillStyle = '#9cc8ea'; wa.x.fillRect(Rw.int(0, 14), Rw.int(0, 15), 2, 1); tiles.water.push(wa.c); }
  };

  // ---- buildings ----
  function windows(x, X0, Y0, w, h, fw, fh, gx, gy, col, lit, R) {   // a grid of windows on a face
    for (var y = Y0; y + fh <= Y0 + h; y += gy) for (var xx = X0; xx + fw <= X0 + w; xx += gx) { x.fillStyle = lit && R() < .25 ? '#ffe9a6' : col; x.fillRect(xx, y, fw, fh); }
  }
  MT.buildingSprite = function (b, night) {
    var W = b.w * TS, D = b.d * TS, H = b.h, c = canvas(W, D + H), x = c.x, R = MT.rng(b.seed), col = b.col || '#ccc', roof = shade(col, -.18), i;
    var face = function (cc) { x.fillStyle = cc; x.fillRect(0, D, W, H); x.fillStyle = shade(cc, -.25); x.fillRect(0, D + H - 2, W, 2); };
    var top = function (cc) { x.fillStyle = cc; x.fillRect(0, 0, W, D); x.fillStyle = shade(cc, .15); x.fillRect(0, 0, W, 1); x.fillStyle = shade(cc, -.2); x.fillRect(0, D - 1, W, 1); };
    var lit = night;
    if (b.kind === 'villa') {
      top('#7d8a6a'); x.fillStyle = '#9aa38a'; x.fillRect(2, 2, W - 4, D - 4); x.fillStyle = '#5f6a52'; x.fillRect(1, 1, W - 2, 1); x.fillRect(1, D - 2, W - 2, 1);
      x.fillStyle = '#3f7fb8'; x.fillRect(W - 12, 4, 7, 6); x.fillStyle = '#2f6a9e'; x.fillRect(W - 12, 9, 7, 2);   // blue water tank
      face(col); for (i = 0; i < W; i += 4) { x.fillStyle = shade(col, -.12); x.fillRect(i, D, 1, H - 2); }
      for (var fl = 0; fl < Math.floor((H - 6) / 7); fl++) for (i = 4; i + 6 < W; i += 12) { x.fillStyle = lit && R() < .4 ? '#ffe39a' : '#2d3d4c'; x.fillRect(i, D + 3 + fl * 7, 6, 4); x.fillStyle = '#e8e2d2'; x.fillRect(i - 1, D + 7 + fl * 7, 8, 1); }
      x.fillStyle = '#5a3d2c'; x.fillRect(W / 2 - 4, D + H - 9, 8, 7); x.fillStyle = '#c9c1ad'; x.fillRect(W / 2 - 5, D + H - 10, 10, 1);
    } else if (b.kind === 'shop' || b.kind === 'mart') {
      top('#9c9a94'); for (i = 0; i < 2; i++) { x.fillStyle = '#d6d6d0'; x.fillRect(4 + i * 10, 4, 6, 4); x.fillStyle = '#8b8b86'; x.fillRect(4 + i * 10, 8, 6, 1); }
      face(col); var gf = 12; windows(x, 3, D + 3, W - 6, H - gf - 8, 5, 4, 8, 7, '#33475a', lit, R);
      x.fillStyle = lit ? '#ffe7a8' : '#7fa4bd'; x.fillRect(2, D + H - gf, W - 4, gf - 3); x.fillStyle = '#3a4954'; for (i = 2; i < W - 2; i += 8) x.fillRect(i, D + H - gf, 1, gf - 3);
      var sc = b.signC || '#d84a3a', sh = 9; x.fillStyle = sc; x.fillRect(1, D + H - gf - sh, W - 2, sh); x.fillStyle = shade(sc, -.3); x.fillRect(1, D + H - gf - 1, W - 2, 1);
      if (b.sign) { var tx = MT.pixText(b.sign, 8, '#ffffff', true); x.drawImage(tx, Math.max(1, Math.round((W - tx.width) / 2)), D + H - gf - sh - 1); }
    } else if (b.kind === 'office' || b.kind === 'cityhall') {
      top('#a7adb3'); x.fillStyle = '#8e959c'; x.fillRect(3, 3, W - 6, D - 6); x.fillStyle = '#b9bfc4'; x.fillRect(3, 3, W - 6, 1); x.fillRect(3, 3, 1, D - 6);   /* a gravel roof inside a parapet */
      for (i = 0; i < 4; i++) { var ux = 8 + (i % 2) * 18, uy = 8 + Math.floor(i / 2) * 14; if (ux + 12 > W - 6 || uy + 8 > D - 6) continue; x.fillStyle = '#d7dadd'; x.fillRect(ux, uy, 12, 8); x.fillStyle = '#6f767d'; x.fillRect(ux + 2, uy + 2, 3, 3); x.fillRect(ux + 7, uy + 2, 3, 3); x.fillStyle = '#7d848b'; x.fillRect(ux, uy + 8, 12, 2); }
      x.fillStyle = '#c9ced2'; x.fillRect(W - 22, D - 20, 14, 12); x.fillStyle = '#9aa1a8'; x.fillRect(W - 22, D - 8, 14, 3);   /* stair and lift housing */
      if (H > 100 && W > 60 && D > 60) { x.fillStyle = '#6d747b'; x.beginPath(); x.arc(W / 2, D / 2, 10, 0, 6.3); x.fill(); x.strokeStyle = '#f2c230'; x.beginPath(); x.arc(W / 2, D / 2, 9, 0, 6.3); x.stroke(); var hh = MT.pixText('H', 9, '#f4f0e6', true); x.drawImage(hh, W / 2 - hh.width / 2, D / 2 - 6); }
      if (b.kind === 'cityhall') { face(col); for (i = 4; i < W - 4; i += 8) { x.fillStyle = '#efeae0'; x.fillRect(i, D + 10, 4, H - 14); x.fillStyle = '#b8b0a0'; x.fillRect(i + 3, D + 10, 1, H - 14); } x.fillStyle = '#8c8475'; x.fillRect(0, D, W, 9); var ct = MT.pixText('시 청', 7, '#ffffff', true); x.drawImage(ct, W / 2 - ct.width / 2, D); }
      else { face(col); for (i = 0; i < W; i += 4) { x.fillStyle = shade(col, i % 8 ? .08 : -.08); x.fillRect(i, D, 3, H - 2); } for (var yy = D + 3; yy < D + H - 6; yy += 5) { x.fillStyle = shade(col, -.35); x.fillRect(0, yy, W, 1); if (lit) for (i = 0; i < W; i += 4) if (R() < .3) { x.fillStyle = '#ffe9a6'; x.fillRect(i, yy + 1, 3, 3); } } x.fillStyle = '#2f3a44'; x.fillRect(W / 2 - 8, D + H - 10, 16, 8); }
    } else if (b.kind === 'apt') {
      top('#a9aaa6'); x.fillStyle = '#8f908c'; x.fillRect(6, 3, 10, D - 6); x.fillRect(W - 16, 3, 10, D - 6);
      face(col); var floors = Math.floor((H - 10) / 4);
      for (var f = 0; f < floors; f++) { var fy = D + 8 + f * 4; x.fillStyle = shade(col, -.12); x.fillRect(0, fy + 3, W, 1); for (i = 2; i < W - 2; i += 6) { x.fillStyle = lit && R() < .45 ? '#ffe39a' : '#5d7a8c'; x.fillRect(i, fy, 4, 3); } }
      x.fillStyle = b.band || '#5b8cc2'; x.fillRect(0, D, W, 7); x.fillRect(W - 6, D, 6, H - 2);
      var no = MT.pixText(String(b.no || 101), 6, '#ffffff', true); x.drawImage(no, 4, D);
    } else if (b.kind === 'school') {
      top('#b06f4f'); x.fillStyle = '#9a5f43'; for (i = 0; i < W; i += 4) x.fillRect(i, 0, 1, D);
      face(col); windows(x, 4, D + 4, W - 8, H - 12, 7, 5, 10, 9, '#4b6a82', lit, R); x.fillStyle = '#3b5f4a'; x.fillRect(W / 2 - 6, D + H - 11, 12, 9);
      x.fillStyle = '#f5f1e6'; x.beginPath(); x.arc(W / 2, D + 4, 3, 0, 6.3); x.fill();
    } else if (b.kind === 'hospital') {
      top('#d4d6d6'); x.fillStyle = '#d8423a'; x.fillRect(W / 2 - 2, D / 2 - 7, 4, 14); x.fillRect(W / 2 - 7, D / 2 - 2, 14, 4);
      face(col); windows(x, 4, D + 12, W - 8, H - 20, 6, 4, 9, 7, '#5f8fae', lit, R); x.fillStyle = '#d8423a'; x.fillRect(0, D, W, 9); var hp = MT.pixText('중앙병원', 7, '#ffffff', true); x.drawImage(hp, W / 2 - hp.width / 2, D);
      x.fillStyle = '#9fc7dc'; x.fillRect(W / 2 - 12, D + H - 12, 24, 10);
    } else if (b.kind === 'garage') {
      top('#7d858e'); face(col); for (i = 0; i < 4; i++) { var sx = 6 + i * 38; if (sx + 30 > W) break; x.fillStyle = '#9aa2ab'; x.fillRect(sx, D + 6, 30, H - 8); x.fillStyle = '#7d858e'; for (var s = D + 8; s < D + H - 2; s += 3) x.fillRect(sx, s, 30, 1); }
      x.fillStyle = '#e8913a'; x.fillRect(0, D, W, 6); var gt = MT.pixText('미니택시', 6, '#ffffff', true); x.drawImage(gt, 4, D - 1);
    } else if (b.kind === 'lpg') {
      top('#e9e9e9'); x.fillStyle = '#2f9a58'; x.fillRect(0, 0, W, 4); face('#cfd3d6'); x.fillStyle = '#2f9a58'; x.fillRect(0, D, W, 5); var lt = MT.pixText('LPG', 6, '#ffffff', true); x.drawImage(lt, 3, D - 1);
    } else { top(roof); face(col); }
    return c.c;
  };

  // ---- cars: slices stacked one pixel apart; each slice is a top view of the car at that height ----
  // m: [width, length]; layers: list of functions(x, w, l) drawing that slice
  function carModel(kind, col) {
    var w = 9, l = 18, L = [], dk = '#1d2025', glass = '#6f9fbf', gl2 = '#4f7f9f';
    if (kind === 'bus' || kind === 'truck') { w = 11; l = kind === 'bus' ? 34 : 22; }
    var body = function (x, inset) { x.fillStyle = col; x.fillRect(inset, inset, w - 2 * inset, l - 2 * inset); x.fillRect(inset + 1, inset - 1 < 0 ? 0 : inset - 1, w - 2 * inset - 2, l - 2 * inset + 2); };
    L.push(function (x) { x.fillStyle = dk; x.fillRect(0, 2, w, 4); x.fillRect(0, l - 6, w, 4); x.fillStyle = shade(col, -.4); x.fillRect(1, 1, w - 2, l - 2); });
    if (kind === 'bus') {
      for (var z = 0; z < 7; z++) L.push(function (x) { x.fillStyle = col; x.fillRect(0, 0, w, l); x.fillStyle = '#ffffff'; x.fillRect(0, 0, w, 1); });
      L.push(function (x) { x.fillStyle = gl2; x.fillRect(0, 1, w, l - 2); x.fillStyle = col; for (var i = 4; i < l - 2; i += 5) x.fillRect(0, i, w, 1); x.fillStyle = '#ffe27a'; x.fillRect(1, 0, 2, 1); x.fillRect(w - 3, 0, 2, 1); });
      L.push(function (x) { x.fillStyle = gl2; x.fillRect(0, 1, w, l - 2); x.fillStyle = col; x.fillRect(1, 2, w - 2, l - 4); });
      L.push(function (x) { x.fillStyle = shade(col, .15); x.fillRect(0, 0, w, l); x.fillStyle = '#c9cdd2'; x.fillRect(3, 8, w - 6, 6); x.fillRect(3, 20, w - 6, 5); });
      return { w: w, l: l, L: L };
    }
    if (kind === 'truck') {   // a small blue cargo truck with a high cab and an open bed
      L.push(function (x) { x.fillStyle = col; x.fillRect(0, 0, w, 8); x.fillStyle = '#b9bcc0'; x.fillRect(0, 8, w, l - 8); x.fillStyle = '#ffe27a'; x.fillRect(1, 0, 2, 1); x.fillRect(w - 3, 0, 2, 1); });
      L.push(function (x) { x.fillStyle = col; x.fillRect(0, 0, w, 8); x.fillStyle = '#9da1a6'; x.fillRect(0, 8, w, 1); x.fillRect(0, 8, 1, l - 8); x.fillRect(w - 1, 8, 1, l - 8); x.fillRect(0, l - 1, w, 1); });
      L.push(function (x) { x.fillStyle = gl2; x.fillRect(0, 0, w, 5); x.fillStyle = col; x.fillRect(0, 5, w, 3); });
      L.push(function (x) { x.fillStyle = shade(col, .2); x.fillRect(0, 1, w, 7); });
      return { w: w, l: l, L: L };
    }
    L.push(function (x) { body(x, 0); x.fillStyle = '#fff3b0'; x.fillRect(1, 0, 2, 1); x.fillRect(w - 3, 0, 2, 1); x.fillStyle = '#d8342c'; x.fillRect(1, l - 1, 2, 1); x.fillRect(w - 3, l - 1, 2, 1); });
    L.push(function (x) { body(x, 0); x.fillStyle = shade(col, -.15); x.fillRect(0, 7, w, 1); });
    L.push(function (x) { x.fillStyle = col; x.fillRect(1, 1, w - 2, l - 2); x.fillStyle = glass; x.fillRect(1, 5, w - 2, 9); x.fillStyle = col; x.fillRect(2, 6, w - 4, 7); x.fillStyle = gl2; x.fillRect(1, 5, w - 2, 2); });
    L.push(function (x) { x.fillStyle = glass; x.fillRect(1, 5, w - 2, 9); x.fillStyle = col; x.fillRect(2, 7, w - 4, 5); x.fillStyle = gl2; x.fillRect(1, 5, w - 2, 1); });
    L.push(function (x) { x.fillStyle = shade(col, .18); x.fillRect(2, 6, w - 4, 7); });
    if (kind === 'taxi') L.push(function (x) { x.fillStyle = '#f7f3e6'; x.fillRect(3, 8, w - 6, 3); x.fillStyle = '#e0a03a'; x.fillRect(3, 10, w - 6, 1); });
    return { w: w, l: l, L: L };
  }
  // pre-render a car model at DIRS headings; heading 0 points up the screen (north), angles turn clockwise
  var DIRS = MT.DIRS = 48;
  MT.carSprites = function (kind, col) {
    var m = carModel(kind, col), S = Math.ceil(Math.hypot(m.w, m.l)) + 2, out = [], layers = m.L.map(function (f) { var c = canvas(m.w, m.l); f(c.x); return c.c; });
    for (var d = 0; d < DIRS; d++) {
      var c = canvas(S, S + layers.length + 2), a = d / DIRS * Math.PI * 2;
      for (var z = 0; z < layers.length; z++) { c.x.save(); c.x.translate(S / 2, S / 2 + layers.length - z + 1); c.x.rotate(a); c.x.drawImage(layers[z], -m.w / 2, -m.l / 2); c.x.restore(); }
      // a dark outline below, so cars read on grey roads
      out.push(c.c);
    }
    return { img: out, S: S, H: layers.length + 2, len: m.l, wid: m.w };
  };

  // ---- people: 5 x 10 pixels; frame 0/1 walking, 2 waving ----
  MT.personSprites = function (shirt, hair, pants) {
    var fr = []; for (var f = 0; f < 3; f++) { var c = canvas(7, 12), x = c.x;
      x.fillStyle = 'rgba(0,0,0,.25)'; x.fillRect(1, 11, 5, 1);
      x.fillStyle = pants; if (f === 1) { x.fillRect(2, 8, 1, 3); x.fillRect(4, 8, 1, 2); } else { x.fillRect(2, 8, 1, 2); x.fillRect(4, 8, 1, 3); }
      x.fillStyle = shirt; x.fillRect(2, 4, 3, 4); x.fillStyle = '#f0c8a0'; x.fillRect(2, 1, 3, 3); x.fillStyle = hair; x.fillRect(2, 0, 3, 2);
      x.fillStyle = shirt; if (f === 2) { x.fillRect(5, 1, 1, 4); x.fillStyle = '#f0c8a0'; x.fillRect(5, 0, 1, 1); } else { x.fillRect(1, 4, 1, 3); x.fillRect(5, 4, 1, 3); }
      fr.push(c.c); }
    return fr;
  };

  // ---- props ----
  MT.propSprite = function (p) {
    var c, x, i;
    if (p.k === 'tree') { c = canvas(16, 24); x = c.x; x.fillStyle = 'rgba(0,0,0,.22)'; x.fillRect(3, 21, 10, 3); x.fillStyle = '#6b4a2f'; x.fillRect(7, 14, 2, 8);
      var g = ['#2f6b2f', '#3f8a3a', '#56a548'], R = MT.rng(Math.floor(p.x * 7 + p.y * 13)); for (i = 0; i < 3; i++) { x.fillStyle = g[i]; x.beginPath(); x.arc(8 + (R() - .5) * 2, 9 - i * 1.5, 6 - i * 1.4, 0, 6.3); x.fill(); } return c.c; }
    if (p.k === 'lamp') { c = canvas(8, 26); x = c.x; x.fillStyle = '#3d4248'; x.fillRect(3, 4, 2, 22); x.fillRect(3, 3, 5, 2); x.fillStyle = '#fff1b8'; x.fillRect(6, 5, 2, 1); return c.c; }
    if (p.k === 'station') { var t = MT.pixText(p.name, 6, '#ffffff', true); c = canvas(Math.max(26, t.width + 6), 28); x = c.x; var W = c.c.width;
      x.fillStyle = '#5b6168'; x.fillRect(2, 10, W - 4, 16); x.fillStyle = '#2b3035'; x.fillRect(5, 14, W - 10, 12); x.fillStyle = p.col; x.fillRect(0, 6, W, 6); x.fillStyle = shade(p.col, -.3); x.fillRect(0, 11, W, 1);
      x.fillStyle = '#1f2a33'; x.fillRect(W / 2 - t.width / 2 - 2, 0, t.width + 4, 8); x.drawImage(t, W / 2 - t.width / 2, -1); return c.c; }
    if (p.k === 'aptSign') { var at = MT.pixText(p.text, 6, '#f4f0e6', true); c = canvas(at.width + 6, 14); x = c.x; x.fillStyle = '#6b6158'; x.fillRect(0, 2, at.width + 6, 10); x.fillStyle = '#857a6e'; x.fillRect(0, 2, at.width + 6, 2); x.drawImage(at, 3, 2); return c.c; }
    if (p.k === 'light') { c = canvas(6, 20); x = c.x; x.fillStyle = '#3d4248'; x.fillRect(2, 6, 2, 14); x.fillStyle = '#22262a'; x.fillRect(0, 0, 6, 7); return c.c; }
    return null;
  };
})();

// ---- the ground, one tile at a time, for the 3D ground chunks: the tile picture, then lane lines, the yellow centre line,
// crosswalks, kerbs and bridge railings painted over it ----
(function () {
  var T = MT.T, TS = MT.TS, PAL = MT.PAL;
  MT.tileImg = function (C, x, y) {
    var N = C.N, c = C.t[y * N + x], h = (x * 7 + y * 13) & 3, t = MT.tiles;
    switch (c) { case T.GRASS: return t.grass[h]; case T.FOREST: return t.forest[h]; case T.ROAD: return t.road[h]; case T.WALK: return t.walk[(x + y) & 1]; case T.LOT: return t.lot[h & 1];
      case T.PATH: return t.path[h & 1]; case T.FIELD: return t.field[h & 1]; case T.BANK: return t.bank; case T.BRIDGE: return t.bridge; case T.WATER: return t.water[h]; case T.BLD: return t.lot[0]; }
    return t.grass[0];
  };
  /* lane arrows painted behind the stop line (노면표시, as on Korean roads): at an avenue crossing the first lane, by the
     centre line, is left-turn only; elsewhere it is left-or-straight; the kerb lane straight-or-right. Drawn pointing up in
     a 16 px tile and turned to the way the lane runs */
  var LDX = [0, 1, 0, -1], LDY = [-1, 0, 1, 0];
  function laneSame(C, x, y, d) { var N = C.N; if (x < 0 || y < 0 || x >= N || y >= N) return false; var i = y * N + x, h = C.hdir[i], v = C.vdir[i]; return (d === 1 && h > 0) || (d === 3 && h < 0) || (d === 0 && v < 0) || (d === 2 && v > 0); }
  function laneArrow(sx, C, x, y, X, Y, d) {
    var N = C.N, k, J = null;   // k: 3 = the tile behind the stop line (the arrow's head), 4 = the one behind it (its tail)
    for (k = 3; k <= 4 && !J; k++) { var bx = x + LDX[d] * k, by = y + LDY[d] * k, b1x = x + LDX[d] * (k - 1), b1y = y + LDY[d] * (k - 1);
      if (bx < 0 || by < 0 || bx >= N || by >= N || !C.jid) return; if (C.jid[by * N + bx] >= 0 && C.jid[b1y * N + b1x] < 0) { J = C.junc[C.jid[by * N + bx]]; break; } }
    if (!J || !J.sig) return;
    for (var q = 1; q < k; q++) if (C.mark[(y + LDY[d] * q) * N + x + LDX[d] * q]) return;
    var l = (d + 3) % 4, r = (d + 1) % 4, Ls = laneSame(C, x + LDX[l], y + LDY[l], d), Rs = laneSame(C, x + LDX[r], y + LDY[r], d); if (Ls === Rs) return;   // one-lane roads (and middle lanes): none
    /* only the ways that exist: a T-junction with no road to the left gets no left arrow, and so on */
    var A = J.arm || {}, gl = !!A['nesw'[l]], gs = !!A['nesw'[d]], gr = !!A['nesw'[r]];
    var kinds = !Ls ? (gl && (J.kind === 'AA' || !gs) ? 'L' : gl ? 'SL' : gs ? 'S' : '') : (gr && gs ? 'SR' : gr ? 'R' : gs ? 'S' : '');
    if (!kinds) return;
    sx.save(); sx.beginPath(); sx.rect(X, Y, 16, 16); sx.clip(); sx.translate(X + 8, Y + 8); sx.rotate(d * Math.PI / 2); if (kinds === 'SR' || kinds === 'R') sx.scale(-1, 1); sx.translate(-8, -8 - (k - 3) * 16); sx.fillStyle = PAL.white;
    var R = function (a, b, w, h) { sx.fillRect(a, b, w, h); };   // drawn in a 16 x 32 strip, forward up
    /* kept inside x 4..11 of the lane's 16 px, clear of the lane lines at its edges */
    if (kinds === 'L' || kinds === 'R') { R(9, 9, 2, 21); R(6, 9, 3, 2); R(5, 7, 1, 6); R(4, 8, 1, 4); }
    else if (kinds === 'S') { R(9, 5, 2, 25); R(8, 4, 4, 1); R(9, 3, 2, 1); R(7, 5, 6, 1); }
    else { R(9, 5, 2, 25); R(8, 4, 4, 1); R(9, 3, 2, 1); R(7, 5, 6, 1); R(6, 16, 3, 2); R(5, 14, 1, 6); R(4, 15, 1, 4); }   // straight, with a branch to the left (mirrored for right)
    sx.restore();
  }
  MT.drawGround = function (sx, C, x, y, X, Y) {
    var N = C.N, i = y * N + x, c = C.t[i], hd = C.hdir[i], vd = C.vdir[i], j = C.mark[i], k;
    sx.drawImage(MT.tileImg(C, x, y), X, Y);
    if (c === T.ROAD || c === T.BRIDGE) {
      if (!j) {
        if (hd) laneArrow(sx, C, x, y, X, Y, hd > 0 ? 1 : 3); if (vd) laneArrow(sx, C, x, y, X, Y, vd < 0 ? 0 : 2);
        if (hd) { var below = C.hdir[i + N], above = C.hdir[i - N];
          if (hd < 0 && below > 0) { sx.fillStyle = PAL.yellow; sx.fillRect(X, Y + 13, 16, 1); sx.fillRect(X, Y + 15, 16, 1); }
          if (hd > 0 && above < 0) { sx.fillStyle = PAL.yellow; sx.fillRect(X, Y, 16, 1); }
          if (below === hd && !C.mark[i + N] && (x & 1)) { sx.fillStyle = PAL.white; sx.fillRect(X + 2, Y + 15, 10, 1); }
          if (C.mark[i + 1] || C.mark[i - 1]) { sx.fillStyle = PAL.white; for (k = 1; k < 16; k += 4) sx.fillRect(X + 1, Y + k, 14, 2); }
          else if (C.mark[i + 2] && hd > 0 || C.mark[i - 2] && hd < 0) { sx.fillStyle = PAL.white; sx.fillRect(hd > 0 ? X + 14 : X, Y, 2, 16); }   /* stop line */
        }
        if (vd) { var right = C.vdir[i + 1], left = C.vdir[i - 1];
          if (vd > 0 && right < 0) { sx.fillStyle = PAL.yellow; sx.fillRect(X + 13, Y, 1, 16); sx.fillRect(X + 15, Y, 1, 16); }
          if (vd < 0 && left > 0) { sx.fillStyle = PAL.yellow; sx.fillRect(X, Y, 1, 16); }
          if (right === vd && !C.mark[i + 1] && (y & 1)) { sx.fillStyle = PAL.white; sx.fillRect(X + 15, Y + 2, 1, 10); }
          if (C.mark[i + N] || C.mark[i - N]) { sx.fillStyle = PAL.white; for (k = 1; k < 16; k += 4) sx.fillRect(X + k, Y + 1, 2, 14); }
          else if (C.mark[i + 2 * N] && vd > 0 || C.mark[i - 2 * N] && vd < 0) { sx.fillStyle = PAL.white; sx.fillRect(X, vd > 0 ? Y + 14 : Y, 16, 2); }
        }
      }
    } else if (c === T.WALK) {
      sx.fillStyle = PAL.curb; var r = function (q) { return q === T.ROAD || q === T.BRIDGE; };
      if (r(C.t[i - N])) sx.fillRect(X, Y, 16, 2); if (r(C.t[i + N])) sx.fillRect(X, Y + 14, 16, 2); if (r(C.t[i - 1])) sx.fillRect(X, Y, 2, 16); if (r(C.t[i + 1])) sx.fillRect(X + 14, Y, 2, 16);
    } else if (c === T.LOT && C.zone[i] === 7 && ((x + y) % 3 === 0)) { sx.fillStyle = '#e9e9e4'; sx.fillRect(X + 1, Y + 2, 1, 12); }
    else if (c === T.BLD) { sx.fillStyle = '#3e4147'; sx.fillRect(X, Y, 16, 16); }
  };

  // ---- facade textures: one "bay" of a wall (window and the wall around it, one floor high), repeated over each face.
  // `lit` versions paint only the lit windows, for the emissive map at night ----
  var facCache = {};
  MT.facade = function (kind, col, lit) {
    var key = kind + col + (lit ? 'L' : ''); if (facCache[key]) return facCache[key];
    var c = MT.canvas(16, 16), x = c.x, R = MT.rng(key.length * 97 + col.charCodeAt(2)), win = lit ? '#000000' : '#2e4152', on = '#ffe2a0';
    x.fillStyle = lit ? '#000000' : col; x.fillRect(0, 0, 16, 16);
    var wn = function (X, Y, w, h, base) { x.fillStyle = lit ? (R() < .45 ? on : '#000') : (base || win); x.fillRect(X, Y, w, h); };
    if (kind === 'villa') { if (!lit) { x.fillStyle = MT.shade(col, -.1); for (var i = 0; i < 16; i += 4) x.fillRect(0, i, 16, 1); x.fillStyle = '#ddd5c2'; x.fillRect(3, 11, 10, 1); } wn(4, 4, 8, 6); }
    else if (kind === 'apt') { if (!lit) { x.fillStyle = MT.shade(col, -.1); x.fillRect(0, 12, 16, 2); x.fillStyle = '#c9cdd0'; x.fillRect(1, 9, 14, 3); } wn(2, 3, 12, 6, '#5d7a8c'); }
    else if (kind === 'office') { if (!lit) { x.fillStyle = MT.shade(col, .12); x.fillRect(0, 0, 16, 16); x.fillStyle = MT.shade(col, -.3); x.fillRect(0, 14, 16, 2); x.fillRect(7, 0, 1, 16); x.fillRect(15, 0, 1, 16); } else { wn(0, 0, 7, 14); wn(8, 0, 7, 14); } }
    else if (kind === 'shopGround') { if (!lit) { x.fillStyle = '#5d4a3a'; x.fillRect(0, 0, 16, 16); } wn(1, 3, 14, 13, '#86aac2'); if (!lit) { x.fillStyle = '#3a4954'; x.fillRect(7, 3, 1, 13); x.fillStyle = '#a7c4d6'; x.fillRect(2, 4, 3, 1); } }
    else { if (!lit) { x.fillStyle = MT.shade(col, -.08); x.fillRect(0, 14, 16, 2); } wn(4, 4, 8, 7); }
    var t = new THREE.CanvasTexture(c.c); t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestMipmapNearestFilter; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.encoding = THREE.sRGBEncoding; t.anisotropy = 2;
    facCache[key] = t; return t;
  };
})();

// ---- people of a Korean street, 12 x 26 pixels: front view [stand, step A, step B, wave], plus .back and .side
//      [stand, step A, step B] (the side faces right; .sideL is it mirrored) ----
// Looks seen on any Seoul pavement: office workers in dark suits with a lanyard, school uniforms with a backpack, the
// knee-length padded coat (롱패딩), a hoodie and jeans, an older woman in a purple quilted vest with permed grey hair,
// a traveller pulling a suitcase, someone carrying shopping, a delivery rider in a helmet.
(function () {
  var SK = ['#f1c9a5', '#e8b98f', '#d9a57a'], PEOPLE = [
    { n: 'suit', hair: 'short', hc: '#1c1714', top: 'suit', tc: '#2b3240', shirt: '#f2f2ee', tie: '#9e2f3a', bot: '#2b3240', shoe: '#141414', acc: 'brief' },
    { n: 'suitW', hair: 'bob', hc: '#2a1d14', top: 'suit', tc: '#3a3f4a', shirt: '#f2f2ee', bot: '#3a3f4a', skirt: true, shoe: '#141414', acc: 'bag', ac: '#8a5a3a' },
    { n: 'student', hair: 'short', hc: '#141414', top: 'blazer', tc: '#1f2f55', shirt: '#f2f2ee', tie: '#7a1f2a', bot: '#2a3a5a', shoe: '#f2f2ee', acc: 'pack', ac: '#d84a3a' },
    { n: 'studentG', hair: 'long', hc: '#1c1410', top: 'blazer', tc: '#1f2f55', shirt: '#f2f2ee', tie: '#7a1f2a', bot: '#5a4a6a', skirt: true, shoe: '#2a2a2a', acc: 'pack', ac: '#e8b0c0' },
    { n: 'padding', hair: 'long', hc: '#2a1d14', top: 'longpad', tc: '#141519', bot: '#141519', shoe: '#e9e9e4', acc: 'phone' },
    { n: 'paddingW', hair: 'short', hc: '#1c1714', top: 'longpad', tc: '#e9e5da', bot: '#2a2d33', shoe: '#2a2a2a' },
    { n: 'hoodie', hair: 'short', hc: '#3b2a1c', top: 'hoodie', tc: '#8a8f96', bot: '#3a5a8a', shoe: '#f2f2ee', acc: 'phone' },
    { n: 'grandma', hair: 'perm', hc: '#b9b6b0', top: 'vest', tc: '#7a4a9a', shirt: '#d84a6a', bot: '#4a4440', shoe: '#2a2a2a', acc: 'cart', ac: '#3a6a9a', old: true },
    { n: 'grandpa', hair: 'cap', hc: '#2f3a2a', top: 'jacket', tc: '#6a6a5a', bot: '#4a4a44', shoe: '#2a2520', old: true },
    { n: 'traveller', hair: 'cap', hc: '#d84a3a', top: 'jacket', tc: '#e8a630', bot: '#2f3a52', shoe: '#f2f2ee', acc: 'suitcase', ac: '#3a8a9a' },
    { n: 'shopper', hair: 'bob', hc: '#5a3a22', top: 'jacket', tc: '#c95a4a', bot: '#2a2d33', shoe: '#2a2a2a', acc: 'shop', ac: '#f2f2ee' },
    { n: 'rider', hair: 'helmet', hc: '#e8e8e8', top: 'jacket', tc: '#2fa0c8', bot: '#2a2d33', shoe: '#141414', acc: 'box', ac: '#2fa0c8' }];
  function draw(P, f, skin) {
    var c = MT.canvas(12, 26), x = c.x, px = function (col, X, Y, w, h) { x.fillStyle = col; x.fillRect(X, Y, w || 1, h || 1); }, dk = function (h) { return MT.shade(h, -.3); };
    var step = f === 1 ? 1 : f === 2 ? -1 : 0, oy = P.old ? 1 : 0, coatLong = P.top === 'longpad';
    px('rgba(0,0,0,.28)', 2, 25, 8, 1);
    // legs and shoes (the long coat hides the legs to the shin)
    var legTop = coatLong ? 19 : 16 + oy;
    if (P.skirt) { px(P.bot, 3, 16, 6, 4); px(dk(P.bot), 3, 19, 6, 1); px(skin, 4, 20, 1, 4 - Math.max(0, step)); px(skin, 7, 20, 1, 4 - Math.max(0, -step)); }
    else { px(P.bot, 4, legTop, 2, 24 - legTop - Math.max(0, step)); px(P.bot, 6, legTop, 2, 24 - legTop - Math.max(0, -step)); px(dk(P.bot), 6, legTop, 1, 24 - legTop); }
    px(P.shoe, 3, 24 - Math.max(0, step), 3, 1); px(P.shoe, 6, 24 - Math.max(0, -step), 3, 1);
    // body
    var tc = P.tc, top = 8 + oy;
    if (P.top === 'suit' || P.top === 'blazer') { px(tc, 3, top, 6, 8); px(P.shirt, 5, top, 2, 4); if (P.tie) px(P.tie, 5, top + 1, 1, 4); px(dk(tc), 3, top + 7, 6, 1); if (P.n.indexOf('suit') === 0) px('#4a90d0', 4, top, 1, 3); }
    else if (P.top === 'longpad') { px(tc, 3, top, 6, 12); for (var q = top + 2; q < top + 12; q += 3) px(dk(tc), 3, q, 6, 1); px(dk(tc), 6, top, 1, 12); px(MT.shade(tc, .15), 3, top, 1, 12); px(dk(tc), 4, top - 1, 4, 1); }
    else if (P.top === 'hoodie') { px(tc, 3, top, 6, 8); px(dk(tc), 4, top + 4, 4, 2); px(MT.shade(tc, .2), 5, top, 1, 3); px(MT.shade(tc, .2), 6, top, 1, 3); px(dk(tc), 3, top - 1, 6, 1); }
    else if (P.top === 'vest') { px(P.shirt, 3, top, 6, 8); px(tc, 3, top, 2, 8); px(tc, 7, top, 2, 8); for (q = top + 1; q < top + 8; q += 2) { px(dk(tc), 3, q, 2, 1); px(dk(tc), 7, q, 2, 1); } }
    else { px(tc, 3, top, 6, 8); px(dk(tc), 6, top, 1, 8); px(MT.shade(tc, .15), 3, top, 1, 8); }
    // arms: swinging while walking, one raised to hail
    var armC = P.top === 'vest' ? P.shirt : tc;
    if (f === 3) { px(armC, 9, top - 6, 1, 7); px(skin, 9, top - 7, 2, 2); } else { px(armC, 9, top + 1 - step, 1, 6); px(skin, 9, top + 7 - step, 1, 1); }
    px(armC, 2, top + 1 + step, 1, 6); px(skin, 2, top + 7 + step, 1, 1);
    // head
    var hy = 2 + oy; px(skin, 4, hy, 4, 5); px('#1a1a1a', 4, hy + 2, 1, 1); px('#1a1a1a', 7, hy + 2, 1, 1); px(MT.shade(skin, -.18), 5, hy + 4, 2, 1);
    var hc = P.hc;
    if (P.hair === 'short') { px(hc, 4, hy - 1, 4, 2); px(hc, 3, hy, 1, 2); px(hc, 8, hy, 1, 2); }
    else if (P.hair === 'bob') { px(hc, 4, hy - 1, 4, 2); px(hc, 3, hy, 1, 5); px(hc, 8, hy, 1, 5); }
    else if (P.hair === 'long') { px(hc, 4, hy - 1, 4, 2); px(hc, 3, hy, 1, 8); px(hc, 8, hy, 1, 8); }
    else if (P.hair === 'perm') { px(hc, 3, hy - 2, 6, 3); px(hc, 2, hy - 1, 1, 3); px(hc, 9, hy - 1, 1, 3); px(MT.shade(hc, .2), 4, hy - 2, 1, 1); px(MT.shade(hc, .2), 7, hy - 1, 1, 1); }
    else if (P.hair === 'cap') { px(hc, 3, hy - 2, 6, 3); px(dk(hc), 3, hy, 7, 1); }
    else if (P.hair === 'helmet') { px(hc, 3, hy - 2, 6, 4); px('#2a3440', 4, hy + 1, 4, 2); px(P.ac || '#2fa0c8', 3, hy - 1, 6, 1); }
    // what they carry
    var hy2 = top + 7 + step, a = P.ac || '#555';
    if (P.acc === 'brief') px('#2a1d14', 0, hy2, 3, 3), px('#141414', 1, hy2 - 1, 1, 1);
    else if (P.acc === 'bag') px(a, 9, top + 2, 2, 4);
    else if (P.acc === 'pack') { px(a, 2, top + 1, 1, 6); px(a, 9, top + 1, 1, 6); px(dk(a), 3, top, 6, 1); }
    else if (P.acc === 'phone' && f !== 3) { px('#1a1a1a', 8, top + 2, 1, 2); px(skin, 8, top + 4, 1, 1); }
    else if (P.acc === 'suitcase') { px(a, 9, 18, 3, 6); px(dk(a), 9, 20, 3, 1); px('#2a2a2a', 10, 14, 1, 4); px('#141414', 9, 24, 1, 1); px('#141414', 11, 24, 1, 1); }
    else if (P.acc === 'shop') { px(a, 0, hy2, 3, 4); px('#6ab04a', 0, hy2 - 1, 1, 1); px('#e8a630', 2, hy2 - 1, 1, 1); }
    else if (P.acc === 'cart') { px(a, 0, 17, 3, 6); px(dk(a), 0, 19, 3, 1); px('#141414', 0, 23, 1, 1); px('#141414', 2, 23, 1, 1); px('#5a5a5a', 1, 14, 1, 3); }
    else if (P.acc === 'box') { px(a, 3, top - 2, 6, 0); }
    return c.c;
  }
  // seen from behind: no face, the hair over the back of the head, the backpack or the coat's back seam; hands swap sides
  function drawBack(P, f, skin) {
    var c = MT.canvas(12, 26), x = c.x, px = function (col, X, Y, w, h) { x.fillStyle = col; x.fillRect(X, Y, w || 1, h || 1); }, dk = function (h) { return MT.shade(h, -.3); };
    var step = f === 1 ? 1 : f === 2 ? -1 : 0, oy = P.old ? 1 : 0, coatLong = P.top === 'longpad';
    px('rgba(0,0,0,.28)', 2, 25, 8, 1);
    var legTop = coatLong ? 19 : 16 + oy;
    if (P.skirt) { px(P.bot, 3, 16, 6, 4); px(dk(P.bot), 3, 19, 6, 1); px(skin, 4, 20, 1, 4 - Math.max(0, -step)); px(skin, 7, 20, 1, 4 - Math.max(0, step)); }
    else { px(P.bot, 4, legTop, 2, 24 - legTop - Math.max(0, -step)); px(P.bot, 6, legTop, 2, 24 - legTop - Math.max(0, step)); px(dk(P.bot), 5, legTop, 1, 24 - legTop); }
    px(dk(P.shoe), 3, 24 - Math.max(0, -step), 3, 1); px(dk(P.shoe), 6, 24 - Math.max(0, step), 3, 1);
    var tc = P.tc, top = 8 + oy, armC = P.top === 'vest' ? P.shirt : tc;
    if (coatLong) { px(tc, 3, top, 6, 12); for (var q = top + 2; q < top + 12; q += 3) px(dk(tc), 3, q, 6, 1); px(dk(tc), 3, top - 1, 6, 2); }   // the hood folded at the back
    else if (P.top === 'hoodie') { px(tc, 3, top, 6, 8); px(dk(tc), 4, top - 1, 4, 3); }
    else if (P.top === 'vest') { px(tc, 3, top, 6, 8); for (q = top + 1; q < top + 8; q += 2) px(dk(tc), 3, q, 6, 1); }
    else { px(tc, 3, top, 6, 8); px(dk(tc), 6, top + 3, 1, 5); px(dk(tc), 3, top + 7, 6, 1); }   // a jacket's back vent
    px(armC, 2, top + 1 - step, 1, 6); px(skin, 2, top + 7 - step, 1, 1); px(armC, 9, top + 1 + step, 1, 6); px(skin, 9, top + 7 + step, 1, 1);
    var hy = 2 + oy, hc = P.hc; px(skin, 4, hy, 4, 5); px(MT.shade(skin, -.15), 4, hy + 4, 4, 1);   // the neck in shade
    if (P.hair === 'short') px(hc, 3, hy - 1, 6, 5);
    else if (P.hair === 'bob') px(hc, 3, hy - 1, 6, 6);
    else if (P.hair === 'long') { px(hc, 3, hy - 1, 6, 6); px(hc, 4, hy + 5, 4, 4); }
    else if (P.hair === 'perm') { px(hc, 2, hy - 2, 8, 6); px(MT.shade(hc, .2), 4, hy - 1, 1, 1); px(MT.shade(hc, .2), 7, hy + 1, 1, 1); }
    else if (P.hair === 'cap') { px(hc, 3, hy - 2, 6, 3); px('#1a1a1a', 4, hy + 1, 4, 2); px(dk(hc), 5, hy, 2, 1); }
    else if (P.hair === 'helmet') { px(hc, 3, hy - 2, 6, 6); px(P.ac || '#2fa0c8', 3, hy - 1, 6, 1); }
    var hy2 = top + 7 - step, a = P.ac || '#555';
    if (P.acc === 'pack') { px(a, 3, top + 1, 6, 6); px(dk(a), 3, top + 5, 6, 1); px(MT.shade(a, .2), 4, top + 2, 4, 1); }
    else if (P.acc === 'brief') { px('#2a1d14', 9, hy2, 3, 3); }
    else if (P.acc === 'bag') px(a, 1, top + 2, 2, 4);
    else if (P.acc === 'suitcase') { px(a, 0, 18, 3, 6); px(dk(a), 0, 20, 3, 1); px('#2a2a2a', 1, 14, 1, 4); }
    else if (P.acc === 'shop') px(a, 9, hy2, 3, 4);
    else if (P.acc === 'cart') { px(a, 9, 17, 3, 6); px('#5a5a5a', 10, 14, 1, 3); }
    else if (P.acc === 'box') { px(a, 3, top, 6, 5); px(dk(a), 3, top + 2, 6, 1); }   // the delivery box on the back
    return c.c;
  }
  // from the side, walking to the right: a narrow body, one eye and the nose, legs and arms swinging front and back
  function drawSide(P, f, skin) {
    var c = MT.canvas(12, 26), x = c.x, px = function (col, X, Y, w, h) { x.fillStyle = col; x.fillRect(X, Y, w || 1, h || 1); }, dk = function (h) { return MT.shade(h, -.3); };
    var step = f === 1 ? 1 : f === 2 ? -1 : 0, oy = P.old ? 1 : 0, coatLong = P.top === 'longpad', bob = step ? 0 : 0;
    px('rgba(0,0,0,.28)', 3, 25, 6, 1);
    var legTop = coatLong ? 19 : 16 + oy, far = dk(P.bot);
    // the far leg, then the near one: apart in a stride, together standing
    if (step) { px(far, 6 - 2 * step, legTop + 2, 2, 22 - legTop); px(dk(P.shoe), 6 - 2 * step, 24, 3, 1); px(P.bot, 5 + 2 * step, legTop, 2, 24 - legTop); px(P.shoe, 5 + 2 * step, 24, 3, 1); px(P.bot, 5, legTop, 2, 3); }
    else { px(P.bot, 5, legTop, 2, 24 - legTop); px(P.shoe, 5, 24, 3, 1); }
    if (P.skirt) { px(P.bot, 4, 16, 4, 4); if (!coatLong) { px(skin, 5 + 2 * step, 20, 1, 4); } }
    var tc = P.tc, top = 8 + oy, armC = P.top === 'vest' ? P.shirt : tc;
    if (P.acc === 'pack') { px(P.ac, 2, top + 1, 2, 6); px(dk(P.ac), 2, top + 5, 2, 1); }   // the backpack behind
    if (P.acc === 'box') { px(P.ac, 1, top, 3, 5); }
    if (coatLong) { px(tc, 4, top, 4, 12); for (var q = top + 2; q < top + 12; q += 3) px(dk(tc), 4, q, 4, 1); px(dk(tc), 4, top - 1, 2, 2); }
    else { px(tc, 4, top, 4, 8); px(dk(tc), 4, top + 7, 4, 1); if (P.shirt && P.top !== 'vest') px(P.shirt, 7, top, 1, 3); if (P.top === 'vest') px(P.shirt, 4, top, 4, 8), px(tc, 4, top, 3, 8); if (P.top === 'hoodie') px(dk(tc), 3, top - 1, 2, 3); }
    // the near arm swings against the near leg
    var sw = -step; px(armC, 5 + sw, top + 1, 2, 5); px(skin, 5 + 2 * sw, top + 6, 1, 1); px(armC, 5 + 2 * sw, top + 5, 1, 1);
    var hy = 2 + oy, hc = P.hc; px(skin, 4, hy, 4, 5); px(skin, 8, hy + 2, 1, 1); px('#1a1a1a', 7, hy + 2, 1, 1); px(MT.shade(skin, -.18), 6, hy + 4, 2, 1);
    if (P.hair === 'short') { px(hc, 4, hy - 1, 4, 2); px(hc, 3, hy, 2, 3); }
    else if (P.hair === 'bob') { px(hc, 4, hy - 1, 4, 2); px(hc, 3, hy, 3, 5); }
    else if (P.hair === 'long') { px(hc, 4, hy - 1, 4, 2); px(hc, 3, hy, 2, 8); }
    else if (P.hair === 'perm') { px(hc, 3, hy - 2, 5, 3); px(hc, 2, hy - 1, 2, 4); }
    else if (P.hair === 'cap') { px(hc, 3, hy - 2, 5, 3); px(dk(hc), 7, hy, 3, 1); }
    else if (P.hair === 'helmet') { px(hc, 3, hy - 2, 5, 5); px('#2a3440', 7, hy + 1, 2, 2); }
    var hy2 = top + 6, a = P.ac || '#555';
    if (P.acc === 'brief') px('#2a1d14', 4 + 2 * sw, hy2 + 1, 3, 3);
    else if (P.acc === 'bag') px(a, 3, top + 2, 2, 4);
    else if (P.acc === 'phone') { px('#1a1a1a', 8, hy + 2, 1, 2); px(skin, 7, top + 1, 1, 2); }
    else if (P.acc === 'suitcase') { px(a, 0, 18, 3, 6); px(dk(a), 0, 20, 3, 1); px('#2a2a2a', 2, 14, 1, 1); px('#2a2a2a', 3, 13, 2, 1); px('#141414', 0, 24, 1, 1); px('#141414', 2, 24, 1, 1); }
    else if (P.acc === 'shop') px(a, 4 + 2 * sw, hy2 + 1, 3, 4);
    else if (P.acc === 'cart') { px(a, 9, 17, 3, 6); px('#5a5a5a', 8, 14, 1, 3); px('#141414', 9, 23, 1, 1); px('#141414', 11, 23, 1, 1); }
    return c.c;
  }
  function mirror(cv) { var c = MT.canvas(cv.width, cv.height); c.x.translate(cv.width, 0); c.x.scale(-1, 1); c.x.drawImage(cv, 0, 0); return c.c; }
  MT.people = function () { return PEOPLE.map(function (P, i) { var skin = SK[i % SK.length], fr = [0, 1, 2, 3].map(function (f) { return draw(P, f, skin); });
    fr.back = [0, 1, 2].map(function (f) { return drawBack(P, f, skin); }); fr.side = [0, 1, 2].map(function (f) { return drawSide(P, f, skin); }); fr.sideL = fr.side.map(mirror); return fr; }); };
  MT.peopleNames = PEOPLE.map(function (P) { return P.n; });
})();
