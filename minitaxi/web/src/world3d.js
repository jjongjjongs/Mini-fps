// world3d.js — the city in 3D, drawn small and blown up so it stays pixel art. One tile is 5 m. The ground is painted with
// the same pixel tiles as before, in 32 x 32-tile pieces loaded around the taxi; buildings are boxes wearing pixel facades
// (lit windows glow at night), merged into a few meshes; signs come from one label sheet; cars are little box models.
// Cameras: behind the taxi, as when driving in GTA (default), or the driver's seat.
'use strict';
(function () {
  var M = 5, T = MT.T, V = MT.view = { mode: 'chase', windT: { value: 0 }, gust: { value: 0 } }, THR = window.THREE;
  var renderer, scene, cam, sun, hemi, C, PIX = 2, chunks = {}, CH = 32, mats = {}, labels = null, carGeo = {}, pedTex = new Map(), objs = { npc: new Map(), ped: new Map(), fare: new Map() };
  var tmpV = new THR.Vector3(), tmpL = new THR.Vector3(), camPos = new THR.Vector3(), camLook = new THR.Vector3(), first = true;

  // ---------- geometry builder: quads with normals, uvs and colours, turned into one BufferGeometry ----------
  function GB() { this.p = []; this.n = []; this.u = []; this.c = []; this.i = []; }
  GB.prototype.quad = function (a, b, c, d, nrm, uv, col) {   // a b c d anticlockwise seen from outside; uv: [u0, v0, u1, v1]
    var o = this.p.length / 3; [a, b, c, d].forEach(function (q) { this.p.push(q[0], q[1], q[2]); this.n.push(nrm[0], nrm[1], nrm[2]); }, this);
    this.u.push(uv[0], uv[1], uv[2], uv[1], uv[2], uv[3], uv[0], uv[3]); var cc = col || [1, 1, 1]; for (var k = 0; k < 4; k++) this.c.push(cc[0], cc[1], cc[2]);
    this.i.push(o, o + 1, o + 2, o, o + 2, o + 3);
  };
  // a box from (x0,y0,z0) to (x1,y1,z1); uvs in metres divided by (su, sv) so a facade texture repeats once per bay and floor
  GB.prototype.box = function (x0, y0, z0, x1, y1, z1, col, su, sv, faces) {
    su = su || 1; sv = sv || 1; var f = faces || 'nsewtb', vb = y0 / sv, vt = y1 / sv;
    if (f.indexOf('s') >= 0) this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], [x0 / su, vb, x1 / su, vt], col);
    if (f.indexOf('n') >= 0) this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1], [-x1 / su, vb, -x0 / su, vt], col);
    if (f.indexOf('e') >= 0) this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0], [-z1 / su, vb, -z0 / su, vt], col);
    if (f.indexOf('w') >= 0) this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], [z0 / su, vb, z1 / su, vt], col);
    if (f.indexOf('t') >= 0) this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0], [x0 / 8, z1 / 8, x1 / 8, z0 / 8], col);
    if (f.indexOf('b') >= 0) this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0], [0, 0, 1, 1], col);
  };
  GB.prototype.geo = function () {
    var g = new THR.BufferGeometry(); g.setAttribute('position', new THR.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THR.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THR.Float32BufferAttribute(this.u, 2)); g.setAttribute('color', new THR.Float32BufferAttribute(this.c, 3)); g.setIndex(this.i); g.computeBoundingSphere(); return g;
  };
  function rgb(hex) { var c = new THR.Color(hex); c.convertSRGBToLinear(); return [c.r, c.g, c.b]; }

  // ---------- one sheet of labels (shop signs, apartment numbers, station names) ----------
  function Labels() { this.cv = MT.canvas(2048, 2048); this.x = 2; this.y = 2; this.row = 0; this.tex = null; }
  Labels.prototype.add = function (text, fg, bg, px) {
    var t = MT.pixText(text, px || 8, fg, true), w = t.width + 6, h = t.height + 2;
    if (this.x + w > 2046) { this.x = 2; this.y += this.row + 2; this.row = 0; } if (this.y + h > 2046) return null;
    var c = this.cv.x; c.fillStyle = bg; c.fillRect(this.x, this.y, w, h); c.fillStyle = MT.shade(bg, -.35); c.fillRect(this.x, this.y + h - 1, w, 1); c.drawImage(t, this.x + 3, this.y + 1);
    var r = { u0: this.x / 2048, v0: 1 - (this.y + h) / 2048, u1: (this.x + w) / 2048, v1: 1 - this.y / 2048, aspect: w / h }; this.x += w + 2; this.row = Math.max(this.row, h); return r;
  };
  function tex(c, mip) { var t = new THR.CanvasTexture(c); t.magFilter = THR.NearestFilter; t.minFilter = THR.NearestFilter; t.generateMipmaps = false; t.encoding = THR.sRGBEncoding; if (mip) smoothFar(t); return t; }
  /* up close a texel stays a hard square; far off, mipmaps average it (as Minecraft's mipmap setting does) so road lines,
     crosswalks and window grids do not shimmer and crawl while driving */
  function smoothFar(t) { t.minFilter = THR.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy()); t.needsUpdate = true; return t; }
  V.smoothFar = function (t) { return renderer ? smoothFar(t) : t; };
  /* walls are seen side-on from the street: averaging blurs them, so they keep hard texels at every distance and only
     get anisotropic filtering */
  function sharpFar(t) { t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy()); t.needsUpdate = true; return t; }

  V.init = function (city, canvas) {
    C = city; renderer = new THR.WebGLRenderer({ canvas: canvas, antialias: true, powerPreference: 'high-performance' });   // edges smoothed in the sharp mode; the pixel modes draw through a target, where it costs nothing
    renderer.setPixelRatio(1); renderer.outputEncoding = THR.sRGBEncoding; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THR.PCFShadowMap;   // filtered edges: no stair-steps at full resolution
    scene = new THR.Scene(); scene.fog = new THR.Fog(0x9cc4e4, 90, 260);
    cam = new THR.PerspectiveCamera(60, 2, .2, 2400);   // far enough for the towers on the skyline
    hemi = new THR.HemisphereLight(0xd8e8ff, 0x6b6a58, .75); scene.add(hemi);
    sun = new THR.DirectionalLight(0xfff1d6, .9); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); var sc = sun.shadow.camera; sc.left = sc.bottom = -55; sc.right = sc.top = 55; sc.near = 10; sc.far = 400; sun.shadow.bias = -.002; scene.add(sun); scene.add(sun.target);
    buildCity(); V.resize();
  };
  /* how big a screen pixel is. Counted in the phone's own pixels so every block is a whole number of them (no uneven
     columns), aiming at a number of rows: 'big' ~200 (the old chunky look), 'mid' ~270, 'small' ~360. Pixel-art games on
     phones (and A Short Hike's pixelation option) let the player choose; finer pixels shimmer less when the camera moves. */
  /* 'hd' (the default): the picture at the screen's own resolution (up to 2 pixels per CSS pixel), edges smoothed, while every
     texture keeps its hard pixels: the way current pixel-art games in 3D (the HD-2D look) stay sharp on a phone */
  var ROWS = { hd: 0, big: 200, mid: 270, small: 360 };
  V.pixMode = 'hd'; try { V.pixMode = localStorage.getItem('minitaxi.pix2') || 'hd'; } catch (e) {} if (ROWS[V.pixMode] == null) V.pixMode = 'hd';
  /* dynamic resolution in the sharp mode: if the phone cannot keep about 40 frames a second, draw a little smaller (down to
     60%), and go back up when it has room again, as current console and phone games do */
  V.dyn = 1; var ftAvg = 1 / 60, ftT = 0;
  function dynRes(dt) { if (V.pixMode !== 'hd' || !(dt > 0) || dt > .5) return; ftAvg += (dt - ftAvg) * .05; ftT += dt; if (ftT < 2) return;
    if (ftAvg > 1 / 38 && V.dyn > .6) { V.dyn = Math.max(.6, V.dyn - .1); ftT = 0; V.resize(); } else if (ftAvg < 1 / 55 && V.dyn < 1) { V.dyn = Math.min(1, V.dyn + .1); ftT = 0; V.resize(); } }
  V.setPix = function (m) { V.pixMode = m; try { localStorage.setItem('minitaxi.pix2', m); } catch (e) {} V.resize(); };
  V.resize = function () {
    if (!renderer) return; var cw = innerWidth, ch = innerHeight, dpr = window.devicePixelRatio || 1, k, W, H;
    if (V.pixMode === 'hd') { var r = Math.min(dpr, 2) * V.dyn; if (cw * ch * r * r > 2.6e6) r = Math.sqrt(2.6e6 / (cw * ch)); W = Math.round(cw * r); H = Math.round(ch * r); k = dpr / r; PIX = 1 / r; }
    else { k = Math.max(1, Math.round(ch * dpr / ROWS[V.pixMode])); W = Math.ceil(cw * dpr / k); H = Math.ceil(ch * dpr / k); PIX = k / dpr; }
    renderer.setSize(W, H, false); renderer.domElement.style.width = (W * k / dpr) + 'px'; renderer.domElement.style.height = (H * k / dpr) + 'px';
    cam.aspect = W / H; cam.updateProjectionMatrix(); V.W = W; V.H = H; V.PIX = PIX;
  };

  // ---------- the static city ----------
  var HEIGHT = { villa: .42, shop: .36, office: .5, apt: .55, school: .35, hospital: .4, cityhall: .4, garage: .32, lpg: .3, mart: .34, pwall: .5, gate: .5, palace: .5, oldstation: .5, dome: .6, gold63: .9, lotte: 1, coex: .4 };
  function floorsOf(b) { return b.kind === 'apt' ? 2.8 : b.kind === 'office' ? 3.6 : 3.2; }
  function bayOf(b) { return b.kind === 'apt' ? 3 : b.kind === 'office' ? 4 : b.kind === 'villa' ? 4 : 3.5; }
  function facing(b) {   // the sides of a building that look onto a footway or a road
    var out = '', at = C.at, isSt = function (x, y) { var c = at(x, y); return c === T.WALK || c === T.ROAD || c === T.PATH; };
    var cnt = function (f) { var n = 0, k; if (f === 's') for (k = 0; k < b.w; k++) n += isSt(b.x + k, b.y + b.d) || isSt(b.x + k, b.y + b.d + 1); if (f === 'n') for (k = 0; k < b.w; k++) n += isSt(b.x + k, b.y - 1) || isSt(b.x + k, b.y - 2); if (f === 'e') for (k = 0; k < b.d; k++) n += isSt(b.x + b.w, b.y + k) || isSt(b.x + b.w + 1, b.y + k); if (f === 'w') for (k = 0; k < b.d; k++) n += isSt(b.x - 1, b.y + k) || isSt(b.x - 2, b.y + k); return n; };
    'snew'.split('').forEach(function (f) { if (cnt(f) > 1) out += f; }); return out || 's';
  }
  function mat(key, make) { return mats[key] || (mats[key] = make()); }
  function facadeMat(kind, col) { return mat('f' + kind + col, function () { var m = new THR.MeshLambertMaterial({ map: sharpFar(MT.facade(kind, col, false)), emissiveMap: sharpFar(MT.facade(kind, col, true)), emissive: new THR.Color(0xffffff), emissiveIntensity: 0 }); m.userData.night = true; return m; }); }
  /* facade materials the fog leaves alone: the skyline's towers (Lotte World Tower, the 63 Building, N Seoul Tower) stay
     in sight from across the city, as they are */
  function facadeMatNF(kind, col) { return mat('nf' + kind + col, function () { var m = facadeMat(kind, col).clone(); m.fog = false; m.userData.night = true; return m; }); }
  /* a Korean timber hall's roof: dark tiles in three slabs that step in, the eaves standing well out, a ridge, upturned
     corners, and the painted (dancheong) band under the eaves */
  function hanokRoof(g, X0, Z0, X1, Z1, y) {
    var o = 1.6, tile = rgb('#3c4148'), ridge = rgb('#2a2e33'), band = rgb('#3f8f7a');
    g.box(X0 - .3, y - .9, Z0 - .3, X1 + .3, y, Z1 + .3, band);
    g.box(X0 - o, y, Z0 - o, X1 + o, y + .6, Z1 + o, tile); g.box(X0 - o + 1.4, y + .6, Z0 - o + 1.4, X1 + o - 1.4, y + 1.6, Z1 + o - 1.4, tile);
    g.box(X0 - o + 3, y + 1.6, Z0 - o + 3, X1 + o - 3, y + 2.6, Z1 + o - 3, tile);
    if (X1 - X0 >= Z1 - Z0) g.box(X0 + 1, y + 2.6, (Z0 + Z1) / 2 - .4, X1 - 1, y + 3.3, (Z0 + Z1) / 2 + .4, ridge); else g.box((X0 + X1) / 2 - .4, y + 2.6, Z0 + 1, (X0 + X1) / 2 + .4, y + 3.3, Z1 - 1, ridge);
    [[X0 - o, Z0 - o], [X1 + o - 1.2, Z0 - o], [X0 - o, Z1 + o - 1.2], [X1 + o - 1.2, Z1 + o - 1.2]].forEach(function (q) { g.box(q[0], y + .6, q[1], q[0] + 1.2, y + 1.2, q[1] + 1.2, tile); });
    return y + 3.3;
  }
  function hall(g, X0, Z0, X1, Z1, y0, h) {   // red columns round a pale wall, under the roof
    var red = rgb('#8b2e24'), wall = rgb('#ddd2bd');
    g.box(X0 + .3, y0, Z0 + .3, X1 - .3, y0 + h, Z1 - .3, wall);
    for (var x = X0; x <= X1 + .01; x += Math.max(2.5, (X1 - X0) / Math.round((X1 - X0) / 3))) { g.box(x - .25, y0, Z0 - .25, x + .25, y0 + h, Z0 + .25, red); g.box(x - .25, y0, Z1 - .25, x + .25, y0 + h, Z1 + .25, red); }
    for (var z = Z0; z <= Z1 + .01; z += Math.max(2.5, (Z1 - Z0) / Math.round((Z1 - Z0) / 3))) { g.box(X0 - .25, y0, z - .25, X0 + .25, y0 + h, z + .25, red); g.box(X1 - .25, y0, z - .25, X1 + .25, y0 + h, z + .25, red); }
  }
  /* the expressways (highway.js): the deck - asphalt, a concrete slab edge, barriers, a median barrier, lane lines (yellow by
     the median, white dashes, white edges) - on piers; green exit signs ahead of each interchange */
  function buildHighways(lab, labels, faceLabel) {
    var H = MT.hw; if (!H || !H.strips.length) return; var g = new GB(), asph = rgb('#4b4e54'), slabC = rgb('#a9a69d'), bar = rgb('#cfcdc5'), yel = rgb('#f2c230'), wht = rgb('#ececec'), pier = rgb('#b4b1a9'), grn = rgb('#1f7a4a');
    var P = function (p, e, h) { return [(p.x + p.nx * e) * M, (p.z || 0) + h, (p.y + p.ny * e) * M]; };
    var strip = function (a, b, e0, e1, h, col) { g.quad(P(a, e0, h), P(b, e0, h), P(b, e1, h), P(a, e1, h), [0, 1, 0], [0, 0, 1, 1], col); };
    var wall = function (a, b, e, h0, h1, col) { g.quad(P(a, e, h0), P(b, e, h0), P(b, e, h1), P(a, e, h1), [a.nx, 0, a.ny], [0, 0, 1, 1], col); };
    var covered = function (st, x, y, z) {   // does another deck run here (a ramp leaving or joining)? then no barrier
      var hit = false; (H.grid[Math.floor(x) + ',' + Math.floor(y)] || []).forEach(function (q) { if (hit || q[0] === st.id) return; var o = H.strips[q[0]], pp = o.pts[q[1]], e = (x - pp.x) * pp.nx + (y - pp.y) * pp.ny; if (Math.abs(e) < o.W + .15 && Math.abs(pp.z - z) < .9 && Math.hypot(x - pp.x, y - pp.y) < o.W + .4) hit = true; }); return hit; };
    H.strips.forEach(function (st) {
      var pts = st.pts, n = pts.length, Wd = st.W, last = st.closed ? n : n - 1;
      for (var i = 0; i < last; i += 2) { var a = pts[i], b = pts[st.closed ? (i + 2) % n : Math.min(i + 2, n - 1)]; if (a === b) continue; var zz = Math.max(a.z, b.z);
        strip(a, b, -Wd, Wd, .06, asph);
        if (zz > 1) { wall(a, b, Wd, -1, .06, slabC); wall(a, b, -Wd, -1, .06, slabC); g.quad(P(a, Wd, -1), P(b, Wd, -1), P(b, -Wd, -1), P(a, -Wd, -1), [0, -1, 0], [0, 0, 1, 1], slabC); }
        [Wd, -Wd].forEach(function (e) { var mx = a.x + a.nx * e * 1.05, my = a.y + a.ny * e * 1.05; if (!covered(st, mx, my, a.z)) { wall(a, b, e, .06, .95, bar); strip(a, b, e - .03 * Math.sign(e), e, .95, bar); } });
        if (st.median) { wall(a, b, -.06, .06, .85, bar); wall(a, b, .06, .06, .85, bar); strip(a, b, -.06, .06, .85, bar);
          [-.22, .22].forEach(function (e) { strip(a, b, e - .03, e + .03, .08, yel); }); [-1.82, 1.82].forEach(function (e) { strip(a, b, e - .03, e + .03, .08, wht); });
          if ((i >> 2) % 3 === 0) [-1.05, 1.05].forEach(function (e) { strip(a, b, e - .03, e + .03, .08, wht); }); }
        else [-.38, .38].forEach(function (e) { strip(a, b, e - .03, e + .03, .08, wht); });
        if (i % 24 === 0 && a.z > 3) { var w2 = st.median ? 1.3 : .8, X = a.x * M, Zc = a.y * M; g.box(X - w2, 0, Zc - w2, X + w2, a.z - 1, Zc + w2, pier);
          var cb = function (e) { return [(a.x + a.nx * e) * M, (a.y + a.ny * e) * M]; }, c0 = cb(-Wd * .85), c1 = cb(Wd * .85); g.box(Math.min(c0[0], c1[0]) - .7, a.z - 2, Math.min(c0[1], c1[1]) - .7, Math.max(c0[0], c1[0]) + .7, a.z - 1, Math.max(c0[1], c1[1]) + .7, pier); } }
    });
    // green exit signs over the outer lane, 8 tiles before each off ramp, on a post standing on the ground beside the deck
    H.ics.forEach(function (ic) { ic.ramps.forEach(function (r) {
      var a = r.a, nn = r.n, c = ic.c, at = function (u, e) { return [(c[0] + a[0] * u + nn[0] * e) * M, (c[1] + a[1] * u + nn[1] * e) * M]; };
      var b0 = at(-30, .3), b1 = at(-30, 1.9), post = at(-30, 2.25), y0 = H.Z + 4.2, y1 = H.Z + 6.4, th = .25;
      var X0 = Math.min(b0[0], b1[0]) - (a[0] ? th : 0), X1 = Math.max(b0[0], b1[0]) + (a[0] ? th : 0), Z0 = Math.min(b0[1], b1[1]) - (a[1] ? th : 0), Z1 = Math.max(b0[1], b1[1]) + (a[1] ? th : 0);
      g.box(X0, y0, Z0, X1, y1, Z1, grn); g.box(post[0] - .25, 0, post[1] - .25, post[0] + .25, y1, post[1] + .25, rgb('#8d9298'));
      var f = a[0] > 0 ? 'w' : a[0] < 0 ? 'e' : a[1] > 0 ? 'n' : 's', lr = labels.add(ic.name + ' IC 출구 →', '#ffffff', '#1f7a4a', 10), span = Math.max(X1 - X0, Z1 - Z0);
      faceLabel(lr, f, X0, Z0, X1, Z1, y0 + .35, Math.min(span - .6, 1.5 * (lr ? lr.aspect : 4)), 1.5); }); });
    var hm = new THR.Mesh(g.geo(), new THR.MeshLambertMaterial({ vertexColors: true, side: THR.DoubleSide })); hm.castShadow = hm.receiveShadow = true; scene.add(hm);
  }
  function buildCity() {
    labels = new Labels(); var parts = {}, misc = new GB(), roof = new GB(), lab = new GB();
    var part = function (key, m) { if (!parts[key]) parts[key] = { gb: new GB(), m: m }; return parts[key].gb; };
    var sign = function (r, x0, y0, z0, x1, y1, z1, nrm) { if (!r) return; lab.quad([x0, y0, z0], [x1, y0, z1], [x1, y1, z1], [x0, y1, z0], nrm, [r.u0, r.v0, r.u1, r.v1]); };
    // a label on face f of a box, centred, given width / height in metres
    var faceLabel = function (r, f, X0, Z0, X1, Z1, y, w, h) { if (!r) return; var e = .06, cx = (X0 + X1) / 2, cz = (Z0 + Z1) / 2;
      if (f === 's') sign(r, cx - w / 2, y, Z1 + e, cx + w / 2, y + h, Z1 + e, [0, 0, 1]); if (f === 'n') sign(r, cx + w / 2, y, Z0 - e, cx - w / 2, y + h, Z0 - e, [0, 0, -1]);
      if (f === 'e') sign(r, X1 + e, y, cz + w / 2, X1 + e, y + h, cz - w / 2, [1, 0, 0]); if (f === 'w') sign(r, X0 - e, y, cz - w / 2, X0 - e, y + h, cz + w / 2, [-1, 0, 0]); };
    C.blds.forEach(function (b) {
      if (b.kind === 'none') return; var R = MT.rng(b.seed), H = Math.max(4, b.h * (HEIGHT[b.kind] || .4)), X0 = b.x * M + .4, Z0 = b.y * M + .4, X1 = (b.x + b.w) * M - .4, Z1 = (b.y + b.d) * M - .4, fl = floorsOf(b), bay = bayOf(b), col = b.col || '#cccccc', fc = facing(b);
      b.H = H; var kind = b.kind === 'mart' ? 'shop' : b.kind === 'cityhall' || b.kind === 'hospital' || b.kind === 'school' || b.kind === 'garage' || b.kind === 'lpg' ? b.kind : b.kind;
      if (b.kind === 'shop' || b.kind === 'mart') {   // a storefront floor on the street sides, a sign over it, offices or flats above
        var gH = 4.2, g = part('shopG', facadeMat('shopGround', '#5d4a3a')), up = part('f' + col, facadeMat('shop', col));
        'nsew'.split('').forEach(function (f) { if (fc.indexOf(f) >= 0) g.box(X0, 0, Z0, X1, gH, Z1, null, 3.5, gH, f); else up.box(X0, 0, Z0, X1, gH, Z1, null, bay, fl, f); });
        up.box(X0, gH, Z0, X1, H, Z1, null, bay, fl, 'nsew');
        if (b.sign) { var sr = labels.add(b.sign, '#ffffff', b.signC || '#d84a3a', 8); fc.split('').forEach(function (f) { var span = f === 'n' || f === 's' ? X1 - X0 : Z1 - Z0, sh = 1.4, sw = Math.min(span - .6, sh * (sr ? sr.aspect : 4)); faceLabel(sr, f, X0, Z0, X1, Z1, gH - .1, sw, sh); misc.box(f === 'e' ? X1 : X0 - (f === 'w' ? .05 : 0), gH - .2, f === 's' ? Z1 : Z0 - (f === 'n' ? .05 : 0), f === 'w' ? X0 : X1 + (f === 'e' ? .05 : 0), gH - .1, f === 'n' ? Z0 : Z1 + (f === 's' ? .05 : 0), rgb(MT.shade(b.signC || '#d84a3a', -.4))); }); }
      } else if (b.kind === 'apt') {
        part('f' + col + 'apt', facadeMat('apt', col)).box(X0, 0, Z0, X1, H, Z1, null, bay, fl, 'nsew');
        var bc = rgb(b.band || '#5b8cc2'); misc.box(X0 - .1, H - 2.4, Z0 - .1, X1 + .1, H, Z1 + .1, bc, 1, 1, 'nsew'); misc.box(X1 - 3, 0, Z0 - .1, X1 + .1, H, Z1 + .1, bc, 1, 1, 'nsew');
        var nr = labels.add(String(b.no || 101), '#ffffff', b.band || '#5b8cc2', 12); ['n', 's', 'w'].forEach(function (f) { faceLabel(nr, f, f === 'w' ? X0 : X0, Z0, f === 'w' ? X1 : X0 + 14, Z1, H - 2.3, 5, 2.2); });
        misc.box(X0 + 3, H, Z0 + 2, X0 + 7, H + 2.6, Z1 - 2, rgb('#c9ccce')); misc.box(X1 - 9, H, Z0 + 2, X1 - 5, H + 2.6, Z1 - 2, rgb('#c9ccce'));
        /* the balconies of a Korean apartment block: a parapet band every floor across the long sunny face, standing out
           of the wall so each floor throws a line of shadow (the look of the 1990s-2000s blocks) */
        var bw = MT.shade(col, .12), bwl = rgb(bw), bwd = rgb(MT.shade(col, -.18));
        for (var fy = fl; fy < H - 2.6; fy += fl) { if (X1 - X0 >= Z1 - Z0) { misc.box(X0 + .4, fy - .12, Z1, X1 - 3.4, fy, Z1 + .9, bwd); misc.box(X0 + .4, fy, Z1 + .78, X1 - 3.4, fy + 1.0, Z1 + .9, bwl); }
          else { misc.box(X1, fy - .12, Z0 + .4, X1 + .9, fy, Z1 - .4, bwd); misc.box(X1 + .78, fy, Z0 + .4, X1 + .9, fy + 1.0, Z1 - .4, bwl); } }
      } else if (b.kind === 'office') {
        part('f' + col + 'off', facadeMat('office', col)).box(X0, 0, Z0, X1, H, Z1, null, bay, fl, 'nsew');
        var pc = rgb(MT.shade(col, -.22)); [[X0, Z0], [X1, Z0], [X0, Z1], [X1, Z1]].forEach(function (q) { misc.box(q[0] - .35, 0, q[1] - .35, q[0] + .35, H + .3, q[1] + .35, pc); });   // corner piers
        misc.box(X0 - .25, 0, Z0 - .25, X1 + .25, 4.4, Z1 + .25, rgb(MT.shade(col, -.35)), 1, 1, 'nsew');   // a darker, deeper lobby floor
        misc.box(X0, H, Z0, X1, H + .8, Z0 + .5, rgb(MT.shade(col, -.3))); misc.box(X0, H, Z1 - .5, X1, H + .8, Z1, rgb(MT.shade(col, -.3)));
        for (var k = 0; k < 3; k++) { var ux = X0 + 3 + R() * (X1 - X0 - 8), uz = Z0 + 3 + R() * (Z1 - Z0 - 7); misc.box(ux, H, uz, ux + 3, H + 1.6, uz + 2.2, rgb('#d7dadd')); }
        misc.box((X0 + X1) / 2 - 3, H, (Z0 + Z1) / 2 - 3, (X0 + X1) / 2 + 3, H + 4, (Z0 + Z1) / 2 + 3, rgb('#aab0b6'));
      } else if (b.kind === 'villa') {
        part('f' + col + 'vil', facadeMat('villa', col)).box(X0, 0, Z0, X1, H, Z1, null, bay, fl, 'nsew');
        misc.box(X0, H, Z0, X1, H + .7, Z0 + .3, rgb('#e8e2d2')); misc.box(X0, H, Z1 - .3, X1, H + .7, Z1, rgb('#e8e2d2'));
        misc.box(X1 - 4, H, Z0 + 1, X1 - 1.5, H + 2, Z0 + 3.5, rgb('#3f7fb8'));   // the blue water tank on a villa roof
        var vf = fc[0] || 's';   // small balconies with railings on the street side, one per flat above the ground floor
        for (var vy = fl; vy < H - 1.5; vy += fl) [.3, .7].forEach(function (q) { var bwid = 2.4, rail = rgb('#3a3e44'), slab = rgb('#d8d2c4');
          if (vf === 's' || vf === 'n') { var cx = X0 + (X1 - X0) * q, zz = vf === 's' ? Z1 : Z0 - .7; misc.box(cx - bwid / 2, vy - .1, zz, cx + bwid / 2, vy + .05, zz + .7, slab); misc.box(cx - bwid / 2, vy + .05, vf === 's' ? zz + .64 : zz, cx + bwid / 2, vy + .95, vf === 's' ? zz + .7 : zz + .06, rail); }
          else { var cz = Z0 + (Z1 - Z0) * q, xx = vf === 'e' ? X1 : X0 - .7; misc.box(xx, vy - .1, cz - bwid / 2, xx + .7, vy + .05, cz + bwid / 2, slab); misc.box(vf === 'e' ? xx + .64 : xx, vy + .05, cz - bwid / 2, vf === 'e' ? xx + .7 : xx + .06, vy + .95, cz + bwid / 2, rail); } });
        misc.box((X0 + X1) / 2 - 1, 0, Z1, (X0 + X1) / 2 + 1, 2.4, Z1 + .1, rgb('#5a3d2c'));
      } else if (b.kind === 'pwall') {   // a palace wall: plastered stone, a tiled cap
        misc.box(X0 + .2, 0, Z0 + .2, X1 - .2, 3, Z1 - .2, rgb(col)); misc.box(X0 - .1, 3, Z0 - .1, X1 + .1, 3.5, Z1 + .1, rgb('#3c4148')); b.H = H = 3.5;
      } else if (b.kind === 'palace') {   // a timber hall on a stone platform; the throne hall has two storeys of roof
        var base = b.tiers === 2 ? 2.4 : 1.2; misc.box(X0 - 1.2, 0, Z0 - 1.2, X1 + 1.2, base, Z1 + 1.2, rgb('#c8c2b4'));
        var bh = b.tiers === 2 ? H * .35 : H * .5; hall(misc, X0 + 1, Z0 + 1, X1 - 1, Z1 - 1, base, bh); var ry = hanokRoof(misc, X0 + 1, Z0 + 1, X1 - 1, Z1 - 1, base + bh);
        if (b.tiers === 2) { hall(misc, X0 + 3.5, Z0 + 3.5, X1 - 3.5, Z1 - 3.5, ry - 1.2, 4); ry = hanokRoof(misc, X0 + 3.5, Z0 + 3.5, X1 - 3.5, Z1 - 3.5, ry + 2.8); } b.H = ry;
      } else if (b.kind === 'gate') {   // Gwanghwamun, Sungnyemun: a stone base with an arched way through, a two-roofed pavilion on it
        var gh = H * .42, st = rgb(col), dk = rgb('#1d1f22'); misc.box(X0, 0, Z0, X1, gh, Z1, st);
        var cxg = (X0 + X1) / 2; misc.box(cxg - 1.8, 0, Z1 - .05, cxg + 1.8, gh * .62, Z1 + .02, dk); misc.box(cxg - 1.8, 0, Z0 - .02, cxg + 1.8, gh * .62, Z0 + .05, dk);
        hall(misc, X0 + 1.5, Z0 + 1, X1 - 1.5, Z1 - 1, gh, 3.2); var gy = hanokRoof(misc, X0 + 1.5, Z0 + 1, X1 - 1.5, Z1 - 1, gh + 3.2); hall(misc, X0 + 3, Z0 + 1.6, X1 - 3, Z1 - 1.6, gy - 1.4, 2.6); b.H = hanokRoof(misc, X0 + 3, Z0 + 1.6, X1 - 3, Z1 - 1.6, gy + 1.2);
      } else if (b.kind === 'oldstation') {   // the old Seoul Station: red brick, white stone trim, a green copper dome
        part('f' + col + 'old', facadeMat('plain', col)).box(X0, 0, Z0, X1, H * .7, Z1, null, 4, 3.4, 'nsew'); [H * .2, H * .45, H * .7].forEach(function (y) { misc.box(X0 - .15, y - .4, Z0 - .15, X1 + .15, y, Z1 + .15, rgb('#e8e0d0')); });
        var cx2 = (X0 + X1) / 2, cz2 = (Z0 + Z1) / 2; [[6, 0], [4.8, 2], [3.2, 3.6], [1.6, 4.8]].forEach(function (q) { misc.box(cx2 - q[0], H * .7 + q[1], cz2 - q[0], cx2 + q[0], H * .7 + q[1] + 2, cz2 + q[0], rgb('#4f8a76')); }); b.H = H * .7 + 7;
      } else if (b.kind === 'dome') {   // the National Assembly: a white hall in a ring of columns, the green dome
        misc.box(X0, 0, Z0, X1, H * .7, Z1, rgb(col)); for (var cxx = X0 + 1; cxx < X1; cxx += 2.4) { misc.box(cxx - .35, 0, Z1, cxx + .35, H * .7, Z1 + 1.4, rgb('#f4f1ea')); misc.box(cxx - .35, 0, Z0 - 1.4, cxx + .35, H * .7, Z0, rgb('#f4f1ea')); }
        misc.box(X0 - .4, H * .7, Z0 - 1.8, X1 + .4, H * .7 + 1, Z1 + 1.8, rgb('#efebe3')); var dcx = (X0 + X1) / 2, dcz = (Z0 + Z1) / 2, dr = Math.min(X1 - X0, Z1 - Z0) * .42;
        [[1, 0], [.92, 1.6], [.78, 3.1], [.58, 4.4], [.32, 5.4]].forEach(function (q) { misc.box(dcx - dr * q[0], H * .7 + 1 + q[1], dcz - dr * q[0], dcx + dr * q[0], H * .7 + 1 + q[1] + 1.6, dcz + dr * q[0], rgb('#5c8f7f')); }); b.H = H * .7 + 8;
      } else if (b.kind === 'gold63') {   // the 63 Building: gold glass, stepping in near the top
        var gm = part('nfgold', facadeMatNF('office', col)); gm.box(X0, 0, Z0, X1, H * .86, Z1, null, 4, 3.6, 'nsew'); gm.box(X0 + 1.4, H * .86, Z0 + 1.4, X1 - 1.4, H, Z1 - 1.4, null, 4, 3.6, 'nsew');
      } else if (b.kind === 'lotte') {   // Lotte World Tower: a long slim taper of pale glass to a point
        var lm2 = part('nflotte', facadeMatNF('office', col)), cxl = (X0 + X1) / 2, czl = (Z0 + Z1) / 2, hw0 = (X1 - X0) / 2;
        for (var sg = 0; sg < 7; sg++) { var w0 = hw0 * (1 - sg * .11), y0 = H * sg / 7.6, y1 = H * (sg + 1) / 7.6; lm2.box(cxl - w0, y0, czl - w0, cxl + w0, y1, czl + w0, null, 4, 3.6, 'nsew'); }
        part('nflotteTop', facadeMatNF('office', '#e4eaf0')).box(cxl - hw0 * .2, H * 7 / 7.6, czl - hw0 * .2, cxl + hw0 * .2, H * 1.04, czl + hw0 * .2, null, 4, 3.6, 'nsew');
      } else if (b.kind === 'coex') {   // COEX: a long low glass hall with a deep roof edge
        part('f' + col + 'coex', facadeMat('office', col)).box(X0, 0, Z0, X1, H, Z1, null, 4, 3.6, 'nsew'); misc.box(X0 - 1, H, Z0 - 1, X1 + 1, H + 1.2, Z1 + 1, rgb('#d8dce0'));
        var cr = labels.add('COEX', '#ffffff', '#2d4a6a', 10); fc.split('').slice(0, 2).forEach(function (f) { faceLabel(cr, f, X0, Z0, X1, Z1, H - 3.2, 2.4 * (cr ? cr.aspect : 3), 2.4); });
      } else {
        part('f' + col + b.kind, facadeMat('plain', col)).box(X0, 0, Z0, X1, H, Z1, null, 4, 3.4, 'nsew');
        var title = { cityhall: ['시 청', '#8c8475'], hospital: ['중앙병원', '#d8423a'], garage: ['미니택시 차고지', '#e8913a'], lpg: ['LPG 충전소', '#2f9a58'], school: [b.place ? b.place.name : '학교', '#3b5f4a'] }[b.kind];
        if (title) { var tr = labels.add(title[0], '#ffffff', title[1], 10); fc.split('').slice(0, 2).forEach(function (f) { var span = f === 'n' || f === 's' ? X1 - X0 : Z1 - Z0, h2 = 2.2; faceLabel(tr, f, X0, Z0, X1, Z1, H - h2 - .6, Math.min(span - 1, h2 * tr.aspect), h2); }); }
        if (b.kind === 'hospital') { misc.box((X0 + X1) / 2 - .6, H, (Z0 + Z1) / 2 - 3, (X0 + X1) / 2 + .6, H + .3, (Z0 + Z1) / 2 + 3, rgb('#d8423a')); misc.box((X0 + X1) / 2 - 3, H, (Z0 + Z1) / 2 - .6, (X0 + X1) / 2 + 3, H + .3, (Z0 + Z1) / 2 + .6, rgb('#d8423a')); }
        if (b.kind === 'garage') for (var gx = X0 + 3; gx + 5 < X1; gx += 8) misc.box(gx, 0, Z1, gx + 5, 3.6, Z1 + .08, rgb('#9aa2ab'));
      }
      /* Korean rooftops: most low and mid-rise roofs carry green urethane waterproofing (the cheapest coating from the
         1970s-80s on, still the common choice; newer ones go grey or white), with a stair hut and a water tank on many */
      var rh = ((b.x * 73856093) ^ (b.y * 19349663)) >>> 0, low = b.kind === 'villa' || b.kind === 'shop' || b.kind === 'mart' || b.kind === 'apt';
      var rc = b.kind === 'school' ? '#b06f4f' : low && rh % 10 < 7 ? (rh % 3 ? '#3f8a70' : '#4b967b') : low && rh % 10 < 9 ? '#9da3a8' : b.kind === 'office' ? '#a7adb3' : '#c9ccce';
      if (b.kind !== 'palace' && b.kind !== 'gate' && b.kind !== 'pwall' && b.kind !== 'oldstation' && b.kind !== 'dome' && b.kind !== 'lotte') roof.quad([X0, H + .02, Z1], [X1, H + .02, Z1], [X1, H + .02, Z0], [X0, H + .02, Z0], [0, 1, 0], [X0 / 6, Z1 / 6, X1 / 6, Z0 / 6], rgb(rc));
      if (b.kind === 'shop' || b.kind === 'mart') {
        misc.box(X0, H, Z0, X1, H + .9, Z0 + .3, rgb('#d9d4c8')); misc.box(X0, H, Z1 - .3, X1, H + .9, Z1, rgb('#d9d4c8')); misc.box(X0, H, Z0, X0 + .3, H + .9, Z1, rgb('#d9d4c8')); misc.box(X1 - .3, H, Z0, X1, H + .9, Z1, rgb('#d9d4c8'));   // parapet
        if (X1 - X0 > 8 && Z1 - Z0 > 8) { misc.box(X0 + 1.2, H, Z0 + 1.2, X0 + 4.4, H + 2.6, Z0 + 4, rgb('#e4e0d6')); misc.box(X0 + 1.1, H + 2.6, Z0 + 1.1, X0 + 4.5, H + 2.8, Z0 + 4.1, rgb('#7a8088')); }   // stair hut
        if (rh % 2) { misc.box(X1 - 3.6, H, Z1 - 3.4, X1 - 1.2, H + .5, Z1 - 1, rgb('#6a6f75')); misc.box(X1 - 3.4, H + .5, Z1 - 3.2, X1 - 1.4, H + 2.3, Z1 - 1.2, rgb('#c3c8cd')); }   // a steel water tank on its stand
        if (rh % 5 < 2) misc.box(X0 + 5, H, Z1 - 2.2, X0 + 6.4, H + 1, Z1 - 1.1, rgb('#e8e8e4'));   // an air-conditioner unit
      }
    });
    // street furniture, in each prop's own frame: +z points at the road (dir 's'), turned in steps of 90 degrees
    var ANG = { s: 0, e: Math.PI / 2, n: Math.PI, w: -Math.PI / 2 };
    function obox(p, X, Z, x0, y0, z0, x1, y1, z1, col, faces) { var a = ANG[p.dir || 's'] || 0, c = Math.round(Math.cos(a)), sn = Math.round(Math.sin(a)), pts = [[x0, z0], [x1, z1]].map(function (q) { return [X + q[0] * c + q[1] * sn, Z - q[0] * sn + q[1] * c]; });
      misc.box(Math.min(pts[0][0], pts[1][0]), y0, Math.min(pts[0][1], pts[1][1]), Math.max(pts[0][0], pts[1][0]), y1, Math.max(pts[0][1], pts[1][1]), col, 1, 1, faces); }
    var STREET = {
      busstop: function (p, X, Z) {   // a Seoul shelter: glass back, blue roof, bench, the stop's pole with its sign and the arrival board
        obox(p, X, Z, -3.2, 0, -.9, 3.2, .12, .9, rgb('#8f8a80')); obox(p, X, Z, -3, .12, -.8, -2.9, 2.6, .5, rgb('#5f6670')); obox(p, X, Z, 2.9, .12, -.8, 3, 2.6, .5, rgb('#5f6670'));
        obox(p, X, Z, -2.9, .5, -.8, 2.9, 2.5, -.72, rgb('#9cc4d8')); obox(p, X, Z, -3.3, 2.5, -.9, 3.3, 2.85, .9, rgb('#2f6fc0')); obox(p, X, Z, -2, .45, -.6, 2, .55, -.1, rgb('#c9a46e'));
        obox(p, X, Z, 1.2, 1.7, -.7, 2.6, 2.2, -.62, rgb('#1d2228')); obox(p, X, Z, 3.6, 0, .4, 3.75, 3.2, .55, rgb('#4a5058')); obox(p, X, Z, 3.3, 2.5, .3, 4.1, 3.3, .65, rgb('#2f6fc0'));
        var bs = labels.add('버스정류장', '#ffffff', '#2f6fc0', 8), d = p.dir || 's', ew = d === 'e' || d === 'w';
        faceLabel(bs, d, ew ? X - .9 : X - 3.3, ew ? Z - 3.3 : Z - .9, ew ? X + .9 : X + 3.3, ew ? Z + 3.3 : Z + .9, 2.52, Math.min(3, .31 * bs.aspect), .31); },
      bin: function (p, X, Z) { obox(p, X, Z, -.3, 0, -.25, .3, .9, .25, rgb('#3a7a4a')); obox(p, X, Z, -.32, .9, -.27, .32, .98, .27, rgb('#2a5a36')); },
      vending: function (p, X, Z) { var col = ['#c8302a', '#2f6fc0', '#e8e8e4'][p.seed % 3]; obox(p, X, Z, -.5, 0, -.35, .5, 1.85, .35, rgb(col)); obox(p, X, Z, -.4, .9, .35, .4, 1.7, .37, rgb('#cfe4f0')); obox(p, X, Z, -.4, .2, .35, .4, .45, .37, rgb('#1d2025')); },
      scooter: function (p, X, Z) { var col = ['#e8e8e4', '#d84a3a', '#2f5f9e', '#1f2226'][p.seed % 4]; obox(p, X, Z, -.12, .1, -.75, .12, .55, .75, rgb(col)); obox(p, X, Z, -.12, .55, .2, .12, .8, .7, rgb('#1d2025')); obox(p, X, Z, -.05, .55, -.75, .05, 1.1, -.65, rgb('#4a5058')); obox(p, X, Z, -.35, 1.05, -.72, .35, 1.1, -.68, rgb('#1d2025'));
        obox(p, X, Z, -.08, 0, -.8, .08, .35, -.5, rgb('#141414')); obox(p, X, Z, -.08, 0, .5, .08, .35, .8, rgb('#141414')); if (p.seed % 2) obox(p, X, Z, -.25, .8, .45, .25, 1.25, .85, rgb('#e8913a')); },
      board: function (p, X, Z) { obox(p, X, Z, -.3, 0, -.12, .3, 1, .12, rgb('#2a2d33')); obox(p, X, Z, -.25, .15, .12, .25, .9, .14, rgb(['#f2c230', '#e8e8e4', '#d84a3a'][p.seed % 3])); },
      plant: function (p, X, Z) { obox(p, X, Z, -.3, 0, -.3, .3, .5, .3, rgb('#8a5a3a')); obox(p, X, Z, -.4, .5, -.4, .4, 1.2, .4, rgb('#3f8a3a')); },
      chairs: function (p, X, Z) { obox(p, X, Z, -.5, .7, -.5, .5, .76, .5, rgb('#e8e8e4')); obox(p, X, Z, -.05, 0, -.05, .05, .7, .05, rgb('#c9ccd0')); [[-.9, 0], [.9, 0]].forEach(function (o) { obox(p, X, Z, o[0] - .22, .42, o[1] - .22, o[0] + .22, .47, o[1] + .22, rgb('#2f6fc0')); obox(p, X, Z, o[0] - .22, 0, o[1] - .03, o[0] + .22, .42, o[1] + .03, rgb('#2f6fc0')); });
        obox(p, X, Z, -.08, .76, -.08, .08, 2.2, .08, rgb('#c9ccd0')); obox(p, X, Z, -1.2, 2.2, -1.2, 1.2, 2.35, 1.2, rgb(['#2e9a58', '#d84a3a', '#2f6fc0'][p.seed % 3])); },
      stall: function (p, X, Z) {   // a market stall: a table of produce under a striped awning
        var c1 = ['#d84a3a', '#2f6fc0', '#2e9a58', '#e8a630'][p.seed % 4]; obox(p, X, Z, -1.6, 0, -.8, 1.6, .85, .8, rgb('#8a6a4a')); for (var i = 0; i < 6; i++) obox(p, X, Z, -1.5 + i * .5, .85, -.7, -1.1 + i * .5, 1.05, .7, rgb(['#e04a3a', '#f2a030', '#6ab04a', '#f2d030', '#c03060', '#e8e8e0'][(p.seed + i) % 6]));
        obox(p, X, Z, -1.7, 0, -1, -1.6, 2.4, -.9, rgb('#5a5a5a')); obox(p, X, Z, 1.6, 0, -1, 1.7, 2.4, -.9, rgb('#5a5a5a')); for (var j = 0; j < 4; j++) obox(p, X, Z, -1.9 + j * .95, 2.4, -1.2, -.95 + j * .95, 2.55, 1.1, rgb(j % 2 ? '#f2f0e8' : c1)); } };
    // props
    var trees = [], lamps = [];
    C.props.forEach(function (p) {
      var X = p.x * M, Z = p.y * M;
      if (p.k === 'tree') trees.push([X, Z, .8 + ((p.x * 13 + p.y * 7) % 1) * .5]); else if (p.k === 'lamp') lamps.push([X, Z]);
      else if (p.k === 'station') { var sr2 = labels.add(p.name, '#ffffff', '#1f2a33', 9); misc.box(X - 2.2, 0, Z - 1.2, X + 2.2, 2.6, Z + 1.2, rgb('#5b6168')); misc.box(X - 2.4, 2.6, Z - 1.4, X + 2.4, 3.1, Z + 1.4, rgb(p.col)); 'nsew'.split('').forEach(function (f) { faceLabel(sr2, f, X - 2.4, Z - 1.4, X + 2.4, Z + 1.4, 3.15, Math.min(4.4, 1.2 * sr2.aspect), 1.2); }); misc.box(X - 1.4, 0, Z + 1.2, X + 1.4, 2, Z + 1.25, rgb('#1d2228')); }
      else if (p.k === 'ntower') {   // N Seoul Tower on Namsan's top: a white shaft, the round observation pod, the mast
        var hb = C.hillAt ? C.hillAt(p.x, p.y) : 0, tw = new GB(), w2 = rgb('#eef0f2'), g2 = rgb('#c4c9cf');
        /* drawn about twice life size, like the signals, so it reads across the river at this resolution */
        tw.box(X - 7, hb - 2, Z - 7, X + 7, hb + 9, Z + 7, rgb('#d8dbdf')); tw.box(X - 2.6, hb + 9, Z - 2.6, X + 2.6, hb + 70, Z + 2.6, w2);
        tw.box(X - 9, hb + 58, Z - 9, X + 9, hb + 66, Z + 9, g2); tw.box(X - 7.5, hb + 66, Z - 7.5, X + 7.5, hb + 72, Z + 7.5, w2); tw.box(X - 1.2, hb + 72, Z - 1.2, X + 1.2, hb + 110, Z + 1.2, rgb('#d8423a'));
        var tm2 = new THR.Mesh(tw.geo(), new THR.MeshLambertMaterial({ vertexColors: true, fog: false })); tm2.castShadow = true; scene.add(tm2);
      }
      else if (STREET[p.k]) STREET[p.k](p, X, Z);
      else if (p.k === 'aptSign') { var ar = labels.add(p.text, '#f4f0e6', '#6b6158', 9); misc.box(X - 4, 0, Z - .5, X + 4, 1.6, Z + .5, rgb('#6b6158')); faceLabel(ar, 's', X - 4, Z - .5, X + 4, Z + .5, .2, Math.min(7.6, 1.2 * ar.aspect), 1.2); faceLabel(ar, 'n', X - 4, Z - .5, X + 4, Z + .5, .2, Math.min(7.6, 1.2 * ar.aspect), 1.2); }
    });
    // bridge railings and the river walls
    for (var y = 1; y < C.N - 1; y++) for (var x = 1; x < C.N - 1; x++) { var i = y * C.N + x; if (C.t[i] !== T.BRIDGE) continue;
      if (C.t[i - 1] === T.WATER || C.t[i - 1] === T.BANK || C.t[i - 1] === T.GRASS) misc.box(x * M, 0, y * M, x * M + .4, 1.1, (y + 1) * M, rgb('#9aa0a6'));
      if (C.t[i + 1] === T.WATER || C.t[i + 1] === T.BANK || C.t[i + 1] === T.GRASS) misc.box((x + 1) * M - .4, 0, y * M, (x + 1) * M, 1.1, (y + 1) * M, rgb('#9aa0a6')); }
    var lm = new THR.MeshLambertMaterial({ vertexColors: true }); mats.misc = lm;
    Object.keys(parts).forEach(function (k) { var m = new THR.Mesh(parts[k].gb.geo(), parts[k].m); m.castShadow = m.receiveShadow = true; scene.add(m); });
    var mm = new THR.Mesh(misc.geo(), lm); mm.castShadow = mm.receiveShadow = true; scene.add(mm);
    var rt = MT.canvas(16, 16), R2 = MT.rng(5); rt.x.fillStyle = '#ffffff'; rt.x.fillRect(0, 0, 16, 16); rt.x.fillStyle = '#d8dadc'; for (var q = 0; q < 40; q++) rt.x.fillRect(R2.int(0, 15), R2.int(0, 15), 1, 1);
    var rtex = tex(rt.c, true); rtex.wrapS = rtex.wrapT = THR.RepeatWrapping; var rm = new THR.Mesh(roof.geo(), new THR.MeshLambertMaterial({ map: rtex, vertexColors: true })); rm.receiveShadow = true; scene.add(rm);
    buildHighways(lab, labels, faceLabel);
    labels.tex = tex(labels.cv.c); var lmat = new THR.MeshLambertMaterial({ map: labels.tex, emissive: 0xffffff, emissiveMap: labels.tex, emissiveIntensity: .15, polygonOffset: true, polygonOffsetFactor: -2 }); mats.label = lmat; scene.add(new THR.Mesh(lab.geo(), lmat));
    // trees: one instanced mesh (a trunk and two blocky crowns), lamps likewise; lamp heads glow at night
    var tg = new GB(); tg.box(-.25, 0, -.25, .25, 2.2, .25, rgb('#6b4a2f')); tg.box(-1.6, 2, -1.6, 1.6, 4.2, 1.6, rgb('#3f8a3a')); tg.box(-1.1, 4.2, -1.1, 1.1, 5.4, 1.1, rgb('#56a548'));
    /* the crowns sway in the wind (more in the rain); the trunk's foot stays put */
    var treeMat = new THR.MeshLambertMaterial({ vertexColors: true }); treeMat.onBeforeCompile = function (sh) { sh.uniforms.uTime = V.windT; sh.uniforms.uGust = V.gust;
      sh.vertexShader = 'uniform float uTime; uniform float uGust;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n float sw = max(0., position.y - 1.8) * (.05 + .07 * uGust); vec3 ip = vec3(instanceMatrix[3][0], 0., instanceMatrix[3][2]);\n transformed.x += sin(uTime * 1.6 + ip.x * .23 + ip.z * .11) * sw; transformed.z += cos(uTime * 1.2 + ip.z * .19) * sw * .6;'); };
    mats.tree = treeMat; mats.treeGeo = tg.geo();
    var tm = new THR.InstancedMesh(mats.treeGeo, treeMat, trees.length), mt = new THR.Matrix4(), qq = new THR.Quaternion(), sv = new THR.Vector3();
    trees.forEach(function (t, k) { var s = t[2]; qq.setFromAxisAngle(new THR.Vector3(0, 1, 0), (t[0] * 3 + t[1]) % 6.28); mt.compose(new THR.Vector3(t[0], 0, t[1]), qq, sv.set(s, s, s)); tm.setMatrixAt(k, mt); });
    tm.castShadow = true; scene.add(tm);
    var lg = new GB(); lg.box(-.12, 0, -.12, .12, 6, .12, rgb('#3d4248')); lg.box(-.12, 5.8, -.12, 1.6, 6, .12, rgb('#3d4248'));
    var lpm = new THR.InstancedMesh(lg.geo(), lm, lamps.length), hg = new GB(); hg.box(1.1, 5.6, -.25, 1.8, 5.85, .25, [1, 1, 1]);
    var lh = new THR.InstancedMesh(hg.geo(), new THR.MeshBasicMaterial({ color: 0x8a8a80 }), lamps.length); mats.lampHead = lh.material;
    lamps.forEach(function (l, k) { var rot = ((Math.round(l[0] / M) + Math.round(l[1] / M)) % 4) * Math.PI / 2; qq.setFromAxisAngle(new THR.Vector3(0, 1, 0), rot); mt.compose(new THR.Vector3(l[0], 0, l[1]), qq, sv.set(1, 1, 1)); lpm.setMatrixAt(k, mt); lh.setMatrixAt(k, mt); });
    scene.add(lpm); scene.add(lh);
    /* at night each street lamp throws a warm pool on the ground under its head: a stepped pixel disc added on top of the
       ground (no real light: dozens of lights would be too much for a phone), brighter on a wet road */
    var pg2 = new THR.PlaneGeometry(10, 10); pg2.rotateX(-Math.PI / 2); pg2.translate(1.45, .07, 0);
    var pool = new THR.InstancedMesh(pg2, new THR.MeshBasicMaterial({ map: glowTex(32, [[1, .1], [.8, .22], [.6, .38], [.4, .55]]), color: 0xffd9a0, transparent: true, opacity: 0, blending: THR.AdditiveBlending, depthWrite: false, fog: true, polygonOffset: true, polygonOffsetFactor: -3 }), lamps.length);
    lamps.forEach(function (l, k) { lpm.getMatrixAt(k, mt); pool.setMatrixAt(k, mt); }); pool.renderOrder = 2; scene.add(pool); mats.pool = pool.material;
    buildWater();
    buildSignals(lm);
    // the far ground beyond the map, and a water plane a little below the street so the river reads as a river
    var far = new THR.Mesh(new THR.PlaneGeometry(4000, 4000), new THR.MeshLambertMaterial({ color: 0x4f7a3f })); far.rotation.x = -Math.PI / 2; far.position.set(C.N * M / 2, -1.2, C.N * M / 2);   /* well below the street: closer, its depth fights the ground's on phones with coarse depth buffers */ scene.add(far); V.far = far;
  }

  /* a round glow in pixel rings: rings = [[radius 0..1, strength], ...] from the edge inwards */
  function glowTex(n, rings) { var c = MT.canvas(n, n), x = c.x, img = x.createImageData(n, n);
    for (var y = 0; y < n; y++) for (var i = 0; i < n; i++) { var r = Math.hypot(i + .5 - n / 2, y + .5 - n / 2) / (n / 2), a = 0; rings.forEach(function (q) { if (r <= q[0]) a = q[1]; }); var o = (y * n + i) * 4; img.data[o] = img.data[o + 1] = img.data[o + 2] = Math.round(a * 255); img.data[o + 3] = 255; }
    x.putImageData(img, 0, 0); var t = new THR.CanvasTexture(c.c); t.magFilter = t.minFilter = THR.NearestFilter; t.generateMipmaps = false; return t; }
  V.glowTex = glowTex;
  /* the river: a layer over the water tiles whose pixel ripples drift with the current */
  var waterTex = null;
  function buildWater() {
    var c = MT.canvas(32, 32), x = c.x, R = MT.rng(11); x.fillStyle = '#3d7fb8'; x.fillRect(0, 0, 32, 32); x.fillStyle = '#4b8fc6'; for (var k = 0; k < 26; k++) x.fillRect(R.int(0, 31), R.int(0, 31), R.int(2, 5), 1);
    x.fillStyle = '#8cc0e2'; for (k = 0; k < 9; k++) x.fillRect(R.int(0, 31), R.int(0, 31), R.int(1, 3), 1); x.fillStyle = '#336fa4'; for (k = 0; k < 14; k++) x.fillRect(R.int(0, 31), R.int(0, 31), R.int(2, 4), 1);
    waterTex = tex(c.c); waterTex.wrapS = waterTex.wrapT = THR.RepeatWrapping; waterTex.repeat.set(1, 1);
    var g = new GB(), n = 0; for (var y = 0; y < C.N; y++) for (var i = 0; i < C.N; i++) if (C.t[y * C.N + i] === T.WATER) { g.quad([i * M, .03, (y + 1) * M], [(i + 1) * M, .03, (y + 1) * M], [(i + 1) * M, .03, y * M], [i * M, .03, y * M], [0, 1, 0], [i / 2, (y + 1) / 2, (i + 1) / 2, y / 2], [1, 1, 1]); n++; }
    if (!n) return; var wm = new THR.Mesh(g.geo(), new THR.MeshLambertMaterial({ map: waterTex, vertexColors: true, transparent: true, opacity: .92 })); wm.receiveShadow = true; scene.add(wm); mats.water = wm.material;
  }

  // ---------- signals ----------
  // Car signals: the Korean horizontal head, red, amber, green left arrow, green from the driver's left (three lamps where
  // there is no arrow), hung from an arm over the lanes on the far side of the junction, facing the oncoming lanes.
  // People's signals: a red standing figure over a green walking one, on a post at each end of a crosswalk, facing across;
  // the green one blinks in its last seconds. Lamps are instanced and recoloured each frame from the junction's plan.
  var plates = [], lampsC = [], lampsP = [], imC = null, imA = null, imP = null, DXY = [[0, -1], [1, 0], [0, 1], [-1, 0]];
  function lampTexOf(kind) {
    var c = MT.canvas(16, 16), x = c.x; x.fillStyle = '#000'; x.fillRect(0, 0, 16, 16); x.fillStyle = '#fff';
    if (kind === 'disc') { x.beginPath(); x.arc(8, 8, 6.5, 0, 6.3); x.fill(); }
    else if (kind === 'arrow') { x.beginPath(); x.moveTo(2, 8); x.lineTo(8, 2); x.lineTo(8, 6); x.lineTo(14, 6); x.lineTo(14, 10); x.lineTo(8, 10); x.lineTo(8, 14); x.closePath(); x.fill(); }
    else if (kind === 'stand') { x.fillRect(7, 2, 3, 3); x.fillRect(5, 5, 7, 5); x.fillRect(6, 10, 2, 5); x.fillRect(9, 10, 2, 5); }
    else if (kind === 'walk') { x.fillRect(7, 1, 3, 3); x.fillRect(6, 4, 4, 5); x.fillRect(4, 5, 2, 3); x.fillRect(10, 6, 2, 3); x.fillRect(5, 9, 2, 3); x.fillRect(4, 12, 2, 3); x.fillRect(9, 9, 2, 3); x.fillRect(10, 12, 2, 3); }
    return tex(c.c);
  }
  function unprotTex() {
    var c = MT.canvas(40, 48), x = c.x; x.fillStyle = '#fff'; x.fillRect(0, 0, 40, 48); x.fillStyle = '#1d5fbf'; x.fillRect(2, 2, 36, 44);
    x.fillStyle = '#fff'; x.fillRect(22, 11, 6, 20); x.fillRect(13, 11, 15, 6); x.beginPath(); x.moveTo(5, 14); x.lineTo(15, 5); x.lineTo(15, 23); x.closePath(); x.fill();   // the left-turn arrow
    x.font = '12px Galmuri11, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('비보호', 20, 39);
    return tex(c.c);
  }
  function buildSignals(lm) {
    var poles = new GB(), cg = new THR.BoxGeometry(.56, .56, .06), dark = new THR.Color(0x2a2a2a), pg = new THR.BoxGeometry(.42, .42, .06);
    C.junc.forEach(function (J) {
      if (!J.sig) return; var cx = J.cx * M, cz = J.cy * M, hw = (J.x1 - J.x0 + 1) * M / 2, hd = (J.y1 - J.y0 + 1) * M / 2;
      [0, 1, 2, 3].forEach(function (d) {   // cars arriving heading d (0 north ... 3 west) come in on the opposite arm
        var from = 'snwe'[[0, 3, 1, 2][d]] || 's'; from = d === 0 ? 's' : d === 1 ? 'w' : d === 2 ? 'n' : 'e'; if (!J.arm[from]) return;
        var f = DXY[d], r = [-f[1], f[0]], half = d % 2 ? hw : hd, side = d % 2 ? hd : hw;   // forward, right; depth of the box along f, half width across
        var fx = cx + f[0] * (half + 1.2), fz = cz + f[1] * (half + 1.2);                    // the far side, beyond the far crosswalk
        var hx = fx + r[0] * side * .5, hz = fz + r[1] * side * .5, px = fx + r[0] * (side + 2.2), pz = fz + r[1] * (side + 2.2);
        poles.box(px - .14, 0, pz - .14, px + .14, 6.2, pz + .14, rgb('#4a5058'));
        var ax0 = Math.min(px, hx - r[0] * 1), ax1 = Math.max(px, hx - r[0] * 1), az0 = Math.min(pz, hz - r[1] * 1), az1 = Math.max(pz, hz - r[1] * 1);
        poles.box(ax0 - .08, 5.9, az0 - .08, ax1 + .08, 6.1, az1 + .08, rgb('#4a5058'));
        var n = J.kind === 'AA' ? 4 : 3, w = n * .64 + .14;   /* drawn about 1.8x life size, so a light reads from a block away at this resolution */
        poles.box(hx - Math.abs(r[0]) * w / 2 - Math.abs(f[0]) * .22, 5.08, hz - Math.abs(r[1]) * w / 2 - Math.abs(f[1]) * .18, hx + Math.abs(r[0]) * w / 2 + Math.abs(f[0]) * .22, 5.82, hz + Math.abs(r[1]) * w / 2 + Math.abs(f[1]) * .18, rgb('#16191c'));
        var kinds = n === 4 ? ['R', 'Y', 'A', 'G'] : ['R', 'Y', 'G'];
        kinds.forEach(function (k, i) { var o = (i - (n - 1) / 2) * .64, lx = hx + r[0] * o - f[0] * .24, lz = hz + r[1] * o - f[1] * .24;   // red on the driver's left; facing back down the lanes
          lampsC.push({ J: J, axis: d % 2 ? 'ew' : 'ns', k: k, x: lx, z: lz, rot: Math.atan2(-f[0], -f[1]) }); });
        /* 비보호 좌회전 sign (지시표지 329: blue, a white left-turn arrow, the word 비보호) under the lights, where a left is possible */
        if (J.unprot && J.arm['nesw'[(d + 3) % 4]]) plates.push({ x: hx - f[0] * .2, y: 4.1, z: hz - f[1] * .2, rot: Math.atan2(-f[0], -f[1]) });
      });
      J.cw.forEach(function (c) { [[c.a, c.b], [c.b, c.a]].forEach(function (e) {
        var X = e[0][0] * M, Z = e[0][1] * M, dx = e[1][0] - e[0][0], dz = e[1][1] - e[0][1], l = Math.hypot(dx, dz); dx /= l; dz /= l;
        var X2 = X - dz * 1.6 - dx * .8, Z2 = Z + dx * 1.6 - dz * .8;   // on the corner, beside the crosswalk, facing the far end
        poles.box(X2 - .07, 0, Z2 - .07, X2 + .07, 2.6, Z2 + .07, rgb('#4a5058')); poles.box(X2 - .28, 2.1, Z2 - .28, X2 + .28, 3.2, Z2 + .28, rgb('#16191c'));
        var rot = Math.atan2(-dx, -dz); [['stand', 2.9], ['walk', 2.4]].forEach(function (q) { lampsP.push({ J: J, c: c, k: q[0], x: X2 - dx * .3, y: q[1], z: Z2 - dz * .3, rot: rot + Math.PI }); });
      }); });
    });
    scene.add(new THR.Mesh(poles.geo(), lm));
    var mk = function (list, geo, texK, flt) { var sub = list.filter(flt); if (!sub.length) return null; var m = new THR.InstancedMesh(geo, new THR.MeshBasicMaterial({ map: lampTexOf(texK) }), sub.length), mt = new THR.Matrix4(), q = new THR.Quaternion(), up = new THR.Vector3(0, 1, 0), one = new THR.Vector3(1, 1, 1);
      sub.forEach(function (L, i) { q.setFromAxisAngle(up, L.rot); mt.compose(new THR.Vector3(L.x, L.y || 5.45, L.z), q, one); m.setMatrixAt(i, mt); m.setColorAt(i, dark); L.i = i; L.m = m; }); scene.add(m); return m; };
    imC = mk(lampsC, cg, 'disc', function (L) { return L.k !== 'A'; }); imA = mk(lampsC, cg, 'arrow', function (L) { return L.k === 'A'; });
    if (plates.length) { var pm = new THR.InstancedMesh(new THR.BoxGeometry(1.5, 1.8, .05), (function () { var g = new THR.MeshBasicMaterial({ color: 0x8a9098 }), f = new THR.MeshBasicMaterial({ map: unprotTex() }); return [g, g, g, g, f, g]; })(), plates.length)   /* the face to the driver; a plain grey back */, m4 = new THR.Matrix4(), q4 = new THR.Quaternion(), up4 = new THR.Vector3(0, 1, 0), one4 = new THR.Vector3(1, 1, 1);
      plates.forEach(function (L, i) { q4.setFromAxisAngle(up4, L.rot); m4.compose(new THR.Vector3(L.x, L.y, L.z), q4, one4); pm.setMatrixAt(i, m4); }); scene.add(pm); }
    mk(lampsP, pg, 'stand', function (L) { return L.k === 'stand'; }); mk(lampsP, pg, 'walk', function (L) { return L.k === 'walk'; });
  }
  var LC = { R: new THR.Color(0xff3a2a), Y: new THR.Color(0xffc21a), A: new THR.Color(0x3cff78), G: new THR.Color(0x3cff78), off: new THR.Color(0x2a2a2a), pr: new THR.Color(0xff3a2a), pg: new THR.Color(0x3cff78) };
  function paintSignals() {
    var touched = new Set(), blink = Math.floor(performance.now() / 400) % 2;
    lampsC.forEach(function (L) { var st = MT.sigOf(L.J)[L.axis], on = L.k === 'R' ? st === 'R' : L.k === 'Y' ? (st === 'Y' || st === 'LY') : L.k === 'A' ? st === 'L' : st === 'G';
      if (L.on !== on) { L.on = on; L.m.setColorAt(L.i, on ? LC[L.k] : LC.off); touched.add(L.m); } });
    lampsP.forEach(function (L) { var s = MT.sigOf(L.J), walk = s[L.c.cross] === 'G', on = L.k === 'walk' ? walk && (s.left > 5 || blink) : !walk;
      if (L.on !== on) { L.on = on; L.m.setColorAt(L.i, on ? (L.k === 'walk' ? LC.pg : LC.pr) : LC.off); touched.add(L.m); } });
    touched.forEach(function (m) { m.instanceColor.needsUpdate = true; });
  }

  // ---------- ground pieces, painted from the pixel tiles, kept loaded around the taxi ----------
  function chunk(cx, cy) {
    var cv = MT.canvas(CH * 16, CH * 16), x, y;
    for (y = 0; y < CH; y++) for (x = 0; x < CH; x++) { var tx = cx * CH + x, ty = cy * CH + y; if (tx < C.N && ty < C.N) MT.drawGround(cv.x, C, tx, ty, x * 16, y * 16); }
    var t = tex(cv.c, true), m = new THR.Mesh(new THR.PlaneGeometry(CH * M, CH * M), new THR.MeshLambertMaterial({ map: t }));
    m.rotation.x = -Math.PI / 2; m.position.set((cx + .5) * CH * M, 0, (cy + .5) * CH * M); m.receiveShadow = true; scene.add(m);
    /* the hills of this chunk: a terraced block on each wooded tile (tops in greens by height, earth-brown sides only
       where the next tile is lower), and trees on the slopes */
    m.userData.extra = [];
    if (C.hill) { var hg = new GB(), tr = [], H2 = function (xx, yy) { return xx < 0 || yy < 0 || xx >= C.N || yy >= C.N ? 0 : Math.round(C.hill[yy * C.N + xx] / 1.2) * 1.2; };
      for (y = 0; y < CH; y++) for (x = 0; x < CH; x++) { var tx2 = cx * CH + x, ty2 = cy * CH + y, h = H2(tx2, ty2); if (h <= 0) continue;
        var X0 = tx2 * M, Z0 = ty2 * M, X1 = X0 + M, Z1 = Z0 + M, sh = ((tx2 * 7 + ty2 * 13) % 3) * .03, top = rgb(h > 18 ? '#3f7a3c' : h > 8 ? '#4a8a44' : '#58984c'); top = [top[0] + sh, top[1] + sh, top[2] + sh]; var side = rgb('#6d5a3e');
        hg.quad([X0, h, Z1], [X1, h, Z1], [X1, h, Z0], [X0, h, Z0], [0, 1, 0], [0, 0, 1, 1], top);
        var hs = H2(tx2, ty2 + 1); if (hs < h) hg.quad([X0, hs, Z1], [X1, hs, Z1], [X1, h, Z1], [X0, h, Z1], [0, 0, 1], [0, 0, 1, 1], side);
        var hn = H2(tx2, ty2 - 1); if (hn < h) hg.quad([X1, hn, Z0], [X0, hn, Z0], [X0, h, Z0], [X1, h, Z0], [0, 0, -1], [0, 0, 1, 1], side);
        var he = H2(tx2 + 1, ty2); if (he < h) hg.quad([X1, he, Z1], [X1, he, Z0], [X1, h, Z0], [X1, h, Z1], [1, 0, 0], [0, 0, 1, 1], side);
        var hw = H2(tx2 - 1, ty2); if (hw < h) hg.quad([X0, hw, Z0], [X0, hw, Z1], [X0, h, Z1], [X0, h, Z0], [-1, 0, 0], [0, 0, 1, 1], side);
        var hh = ((tx2 * 73856093) ^ (ty2 * 19349663)) >>> 0; if (hh % 3 === 0) tr.push([X0 + 1 + (hh % 7) * .45, h, Z0 + 1 + ((hh >> 3) % 7) * .45, .9 + (hh % 5) * .12]); }
      if (hg.p.length) { var hm = new THR.Mesh(hg.geo(), mats.misc); hm.receiveShadow = true; scene.add(hm); m.userData.extra.push(hm); }
      if (tr.length && mats.treeGeo) { var ti = new THR.InstancedMesh(mats.treeGeo, mats.tree, tr.length), m4 = new THR.Matrix4(), q4 = new THR.Quaternion(), s4 = new THR.Vector3(), up = new THR.Vector3(0, 1, 0);
        tr.forEach(function (q, k) { q4.setFromAxisAngle(up, (q[0] + q[2]) % 6.28); m4.compose(new THR.Vector3(q[0], q[1], q[2]), q4, s4.set(q[3], q[3], q[3])); ti.setMatrixAt(k, m4); }); ti.castShadow = true; scene.add(ti); m.userData.extra.push(ti); } }
    return m;
  }
  function streamGround(px, pz) {
    var ccx = Math.floor(px / (CH * M)), ccy = Math.floor(pz / (CH * M)), want = {}, made = 0, n = Math.ceil(C.N / CH);
    for (var dy = -2; dy <= 2; dy++) for (var dx = -2; dx <= 2; dx++) { var x = ccx + dx, y = ccy + dy; if (x < 0 || y < 0 || x >= n || y >= n) continue; var k = x + ',' + y; want[k] = 1; if (!chunks[k] && (made < 2 || first)) { chunks[k] = chunk(x, y); made++; } }
    Object.keys(chunks).forEach(function (k) { if (want[k]) return; var m = chunks[k]; scene.remove(m); m.material.map.dispose(); m.material.dispose(); m.geometry.dispose(); (m.userData.extra || []).forEach(function (e) { scene.remove(e); if (!e.isInstancedMesh) e.geometry.dispose(); else e.dispose && e.dispose(); }); delete chunks[k]; });
  }

  // ---------- cars: the painted models of cars.js (sedans, SUVs, light cars, taxis, city buses, one-ton trucks) ----------
  var BODIES = ['sedan', 'sedan', 'suv', 'suv', 'small'];
  function bodyOf(o, seed) { if (!o.body) o.body = BODIES[Math.abs(Math.floor(seed)) % BODIES.length]; return o.body; }
  function carMesh(kind, col, body) { var g = MT.carModel(kind, col, body); scene.add(g); return g; }
  V.carLen = function (kind, body) { return MT.carSize(kind, body).L; };

  // ---------- people and markers: pixel sprites that always face the camera ----------
  function spriteTex(c) { var t = pedTex.get(c); if (!t) { t = tex(c); pedTex.set(c, t); } return t; }
  function pedSprite(fr) { var s = new THR.Sprite(new THR.SpriteMaterial({ map: spriteTex(fr[0]), fog: true, alphaTest: .5 })); s.center.set(.5, .04); s.scale.set(.98, 2.1, 1); scene.add(s); return s; }
  var badge = null, beacon = null, arrowM = null;
  function markers() {
    if (badge) return; var b = MT.canvas(9, 11); b.x.fillStyle = '#1b1d21'; b.x.fillRect(0, 0, 9, 9); b.x.fillStyle = '#ffd23a'; b.x.fillRect(1, 1, 7, 7); b.x.fillStyle = '#3a2a0a'; b.x.fillRect(4, 2, 1, 3); b.x.fillRect(4, 6, 1, 1); b.x.fillStyle = '#1b1d21'; b.x.fillRect(3, 9, 3, 2);
    badge = tex(b.c);
    beacon = new THR.Mesh(new THR.CylinderGeometry(2.4, 2.4, 14, 16, 1, true), new THR.MeshBasicMaterial({ color: 0xff4a3a, transparent: true, opacity: .35, depthWrite: false, side: THR.DoubleSide, fog: false })); beacon.visible = false; scene.add(beacon);
    /* the way to go: a flat pixel arrow painted on the road a few metres ahead, like a navigation arrow, following the
       route's next turns rather than the straight line; it lies on the road, so it never hides what is in front */
    var ac = MT.canvas(16, 24), ax2 = ac.x; ax2.fillStyle = '#fff';
    ax2.beginPath(); ax2.moveTo(8, 1); ax2.lineTo(15, 10); ax2.lineTo(11, 10); ax2.lineTo(11, 23); ax2.lineTo(5, 23); ax2.lineTo(5, 10); ax2.lineTo(1, 10); ax2.closePath(); ax2.fill();
    ax2.globalCompositeOperation = 'destination-out'; ax2.fillRect(5, 14, 6, 2); ax2.fillRect(5, 19, 6, 2);   // gaps, as road arrows have
    var at = tex(ac.c), ag = new THR.PlaneGeometry(2.4, 3.6); ag.rotateX(-Math.PI / 2);
    arrowM = new THR.Mesh(ag, new THR.MeshBasicMaterial({ map: at, color: 0xffd23a, transparent: true, opacity: .75, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 })); arrowM.renderOrder = 4; arrowM.visible = false; scene.add(arrowM);
  }

  // ---------- day and night ----------
  function nightK(clock) { var h = (clock / 60) % 24; return h < 5 ? 1 : h < 6.5 ? 1 - (h - 5) / 1.5 : h < 18.5 ? 0 : h < 20 ? (h - 18.5) / 1.5 : 1; }
  /* the sky: deeper blue overhead fading to the haze colour at the horizon (the fog colour), so distant blocks melt into it */
  var dome = null;
  function skyDome(hz, nk) {
    if (!dome) { dome = new THR.Mesh(new THR.SphereGeometry(450, 16, 10), new THR.ShaderMaterial({ side: THR.BackSide, depthWrite: false, fog: false,
      uniforms: { top: { value: new THR.Color() }, hz: { value: new THR.Color() } },
      vertexShader: 'varying float h; void main() { h = normalize(position).y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: 'uniform vec3 top, hz; varying float h; void main() { float k = smoothstep(0., .55, h); gl_FragColor = vec4(mix(hz, top, k), 1.); }' })); dome.renderOrder = -10; dome.frustumCulled = false; scene.add(dome); }
    dome.material.uniforms.hz.value.copy(hz); dome.material.uniforms.top.value.setRGB(.32, .55, .86).lerp(new THR.Color(0x050914), nk); dome.position.copy(cam.position);
  }
  var skyDay = new THR.Color(0xb9d4ea), skyDusk = new THR.Color(0xe8a070), skyNight = new THR.Color(0x0d1428), tmpC = new THR.Color();
  function light(G) {
    var nk = nightK(G.clock), h = (G.clock / 60) % 24, dusk = Math.max(0, 1 - Math.abs(h - 19) / 1.3) + Math.max(0, 1 - Math.abs(h - 5.8) / 1.1);
    tmpC.copy(skyDay).lerp(skyNight, nk).lerp(skyDusk, Math.min(.6, dusk * .6)); scene.background = tmpC.clone(); scene.fog.color.copy(tmpC); skyDome(tmpC, nk);
    hemi.intensity = .58 - nk * .36; sun.intensity = 1.2 * (1 - nk) + .05;   /* a stronger sun against a weaker sky fill: sunny and shaded walls differ, so the blocks read as solid */ sun.color.setHex(dusk > .2 ? 0xffc890 : 0xfff1d6);
    var ang = ((h - 6) / 12) * Math.PI; sun.position.set(camLook.x + Math.cos(ang) * 120, 60 + Math.max(0, Math.sin(ang)) * 160, camLook.z - 80); sun.target.position.copy(camLook);
    var e = nk * 1.1; Object.keys(mats).forEach(function (k) { var m = mats[k]; if (m && m.userData && m.userData.night) m.emissiveIntensity = e; }); mats.label.emissiveIntensity = .15 + nk * .8;
    mats.lampHead.color.setHex(nk > .3 ? 0xfff0b8 : 0x8a8a80);
    /* rain: a greyer, darker sky, a weaker sun, nearer haze, and roads darkened by water, on which every light spreads
       further; at night the lamp pools and headlight beams fade in */
    var rn = Math.max(0, Math.min(1, G.rain || 0)), grey = new THR.Color(nk > .5 ? 0x101318 : 0x7d8590);
    if (rn > 0) { scene.background.lerp(grey, rn * .65); scene.fog.color.lerp(grey, rn * .65); skyDome(scene.fog.color, Math.max(nk, rn * .5)); sun.intensity *= 1 - rn * .65; hemi.intensity *= 1 - rn * .2; }
    scene.fog.near = 90 - rn * 55; scene.fog.far = 260 - rn * 120;
    var wet = 1 - rn * .38; Object.keys(chunks).forEach(function (k) { chunks[k].material.color.setRGB(wet, wet, wet * (1 + rn * .06)); });
    var glow = Math.max(0, (nk - .25) / .75); mats.pool.opacity = glow * (.55 + rn * .45); if (MT.beamMat) { MT.beamMat.opacity = glow * (.5 + rn * .3); MT.glareMat.opacity = glow * .95; MT.tailMat.opacity = glow * .75; }
    if (myLights) { myLights.forEach(function (L) { L.intensity = glow * (L.userData.far ? 2.2 : 1.6) * (1 + rn * .25); }); if (myTail) myTail.material.opacity = Math.min(1, glow * .75 + (G.braking ? .55 : 0)); }
    if (mats.water) mats.water.color.setRGB(1 - nk * .7, 1 - nk * .7, 1 - nk * .6);
  }
  /* falling rain: streaks in a box that follows the camera, wrapped round as they fall out of it */
  var rain = null, RN = 1600, RB = [60, 30, 60];
  function updRain(G, dt) {
    var rn = Math.max(0, Math.min(1, G.rain || 0));
    if (!rain) { var pos = new Float32Array(RN * 6); for (var i = 0; i < RN; i++) { var x = Math.random() * RB[0], y = Math.random() * RB[1], z = Math.random() * RB[2]; pos.set([x, y, z, x - .1, y + .9, z], i * 6); }
      var g = new THR.BufferGeometry(); g.setAttribute('position', new THR.BufferAttribute(pos, 3)); rain = new THR.LineSegments(g, new THR.LineBasicMaterial({ color: 0xc8d4e0, transparent: true, opacity: 0, fog: false, depthWrite: false })); rain.frustumCulled = false; scene.add(rain); }
    rain.visible = rn > .03; if (!rain.visible) return; rain.material.opacity = .25 + rn * .4;
    var a = rain.geometry.attributes.position.array, fall = 26 * dt, n = Math.floor(RN * rn);
    for (var k = 0; k < RN; k++) { var o = k * 6; if (k >= n) { a[o + 1] = a[o + 4] = -999; continue; } if (a[o + 1] < -50) { a[o + 1] = Math.random() * RB[1]; a[o + 4] = a[o + 1] + .9; }
      a[o + 1] -= fall; a[o + 4] -= fall; a[o] -= fall * .08; a[o + 3] -= fall * .08; if (a[o + 1] < 0) { a[o + 1] += RB[1]; a[o + 4] += RB[1]; } if (a[o] < 0) { a[o] += RB[0]; a[o + 3] += RB[0]; } }
    rain.geometry.attributes.position.needsUpdate = true; rain.position.set(cam.position.x - RB[0] / 2, cam.position.y - RB[1] * .6, cam.position.z - RB[2] / 2);
  }

  // ---------- the camera ----------
  function solidAt(x, z, y) { var tx = Math.floor(x / M), ty = Math.floor(z / M), c = C.at(tx, ty); if (c !== T.BLD) return false; for (var i = 0; i < C.blds.length; i++) { var b = C.blds[i]; if (tx >= b.x && tx < b.x + b.w && ty >= b.y && ty < b.y + b.d) return y < (b.H || 10); } return false; }
  /* the tycoon view: high over the street, looking down at an angle on the point it follows (a fleet car or the depot) */
  var tycT = new THR.Vector3(), tycP = new THR.Vector3();
  function tycCam(G, dt) {
    var f = V.tyc, x = f.x * M, z = f.y * M, h = f.h || 70, k = first ? 1 : Math.min(1, dt * 2.5); first = false;
    tycT.set(x, 0, z); tycP.set(x - h * .35, h, z + h * .75); camLook.lerp(tycT, k); camPos.lerp(tycP, k); cam.position.copy(camPos); cam.fov = 42; cam.lookAt(camLook); cam.updateProjectionMatrix();
  }
  function fleetLabel(fl) {
    var t = MT.pixText(fl.no + '호차 ' + fl.name, 12, '#ffffff', true), c = MT.canvas(t.width + 8, t.height + 9), x = c.x; x.fillStyle = '#e8762c'; x.fillRect(0, 0, c.c.width, c.c.height - 5); x.fillStyle = '#7a3a12'; x.fillRect(0, c.c.height - 6, c.c.width, 1);
    x.beginPath(); x.moveTo(c.c.width / 2 - 4, c.c.height - 5); x.lineTo(c.c.width / 2 + 4, c.c.height - 5); x.lineTo(c.c.width / 2, c.c.height); x.fillStyle = '#e8762c'; x.fill(); x.drawImage(t, 4, 2);
    var sp = new THR.Sprite(new THR.SpriteMaterial({ map: tex(c.c), depthTest: false, fog: false })); sp.scale.set(c.c.width * .085, c.c.height * .085, 1); sp.center.set(.5, 0); sp.renderOrder = 9; return sp;
  }
  function placeCam(G, dt) {
    var p = G.car, X = p.x * M, Z = p.y * M, fx = Math.sin(p.ra), fz = -Math.cos(p.ra), k = first ? 1 : Math.min(1, dt * 5);
    if (V.mode === 'cab') {   // the driver's seat: Korean cars are left-hand drive
      cam.fov = 72; var pz0 = p.z || 0; cam.position.set(X + fx * .1 - fz * -.38, 1.85 + pz0, Z + fz * .1 + fx * -.38); cam.position.x = X + fx * .1 + fz * .38; cam.position.z = Z + fz * .1 - fx * .38;
      camLook.set(X + fx * 20, .7 + pz0, Z + fz * 20);   /* eye raised (was 1.25 m) and tipped down a little, so the road ahead shows over the dash */ cam.lookAt(camLook); cam.updateProjectionMatrix(); return;
    }
    cam.fov = 60; var dist = 8.5, hgt = 3.6, sp = Math.abs(p.v), O = V.orbit;
    /* looking around: a finger dragged over the open screen swings the camera round the taxi (yaw) and up or down (pitch);
       let go and after a moment it drifts back behind the car, as third-person driving games do */
    if (!O.held) { O.idle += dt; if (O.idle > 1.2) { var kb = Math.min(1, dt * 2.2); O.yaw -= O.yaw * kb; O.pitch -= O.pitch * kb; if (Math.abs(O.yaw) < .002) O.yaw = 0; if (Math.abs(O.pitch) < .002) O.pitch = 0; } }
    var cy0 = Math.cos(O.yaw), sy0 = Math.sin(O.yaw), rx = fx * cy0 - fz * sy0, rz = fx * sy0 + fz * cy0;
    hgt = Math.max(1.3, Math.min(14, hgt + O.pitch * 9)); dist += sp * .35 * Math.max(0, cy0); if (O.pitch > 0) dist += O.pitch * 3;
    // pull in when a building stands between the taxi and the camera
    if (!(p.z > 1)) for (var s = 1; s <= 10; s++) { var d = dist * s / 10; if (solidAt(X - rx * d, Z - rz * d, hgt * s / 10 + .5)) { dist = Math.max(3.5, d - 1); break; } }
    var ahead = 5 * Math.max(0, cy0);
    var pz = p.z || 0; tmpV.set(X - rx * dist, hgt + pz, Z - rz * dist); camPos.lerp(tmpV, first ? 1 : O.held ? Math.min(1, dt * 14) : k); tmpL.set(X + rx * ahead, 1.4 - Math.min(0, O.pitch) * 1.5 + pz, Z + rz * ahead); camLook.lerp(tmpL, first ? 1 : Math.min(1, dt * (O.held ? 14 : 8)));
    cam.position.copy(camPos); cam.lookAt(camLook); cam.updateProjectionMatrix();
  }

  /* ---------- outlines ----------
     3D pixel-art games (t3ssel8r's look and its remakes) draw a one-pixel line where a near thing stands in front of a far
     one, in a darker shade of the near thing, found from the depth buffer of the low-resolution picture with the four
     neighbours only. The test is on 1/depth, which is flat across any plane, so the road does not grow lines at a distance. */
  var post = null;
  function makePost() {
    var rt = new THR.WebGLRenderTarget(4, 4, { minFilter: THR.NearestFilter, magFilter: THR.NearestFilter, format: THR.RGBAFormat });
    rt.texture.encoding = THR.sRGBEncoding; rt.depthTexture = new THR.DepthTexture(); rt.depthTexture.type = THR.UnsignedIntType;
    var mat = new THR.ShaderMaterial({ uniforms: { tC: { value: rt.texture }, tD: { value: rt.depthTexture }, px: { value: new THR.Vector2() }, nf: { value: new THR.Vector2(.2, 600) }, on: { value: 1 } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }',
      fragmentShader: [
        'uniform sampler2D tC, tD; uniform vec2 px, nf; uniform float on; varying vec2 vUv;',
        'float iw(vec2 u) { float d = texture2D(tD, u).x; if (d >= 1.) return 0.; float z = d * 2. - 1.; return (nf.y + nf.x - z * (nf.y - nf.x)) / (2. * nf.x * nf.y); }',   // 1 / view depth
        'void main() { vec4 c = texture2D(tC, vUv); float w = iw(vUv); if (on < .5 || w <= 0.) { gl_FragColor = c; return; }',
        '  float l = iw(vUv + vec2(px.x, 0.)), r = iw(vUv - vec2(px.x, 0.)), u = iw(vUv + vec2(0., px.y)), d = iw(vUv - vec2(0., px.y));',
        '  float lap = (l + r + u + d - 4. * w) / w, nearer = max(max(w - l, w - r), max(w - u, w - d)) / w;',   // nearer: how much this pixel stands in front of a neighbour
        '  float edge = step(.12, -lap) * step(.25, nearer) * step(.006, w);',   // within ~170 m
        '  float crest = (1. - edge) * step(.025, -lap) * step(nearer, .25) * step(.012, w);',   // a convex fold (a box corner, a roof edge) facing the camera: a bright line
        '  vec3 col = mix(c.rgb, c.rgb * vec3(.42, .42, .5), edge); col = mix(col, min(vec3(1.), c.rgb * 1.32 + .05), crest * .85);',
        '  gl_FragColor = vec4(col, 1.); }'].join('\n'), depthTest: false, depthWrite: false });
    var q = new THR.Mesh(new THR.PlaneGeometry(2, 2), mat), sc = new THR.Scene(); q.frustumCulled = false; sc.add(q);
    return { rt: rt, mat: mat, scene: sc, cam: new THR.OrthographicCamera(-1, 1, 1, -1, 0, 1) };
  }
  V.outline = true; try { V.outline = localStorage.getItem('minitaxi.outline') !== '0'; } catch (e) {}
  function draw() {
    if (!post) { try { post = makePost(); } catch (e) { post = false; } }
    if (!post || V.pixMode === 'hd') { renderer.setRenderTarget(null); renderer.render(scene, cam); return; }   // the sharp mode draws straight to the screen, smoothed
    var W = V.W, H = V.H; if (post.rt.width !== W || post.rt.height !== H) post.rt.setSize(W, H);
    post.mat.uniforms.px.value.set(1 / W, 1 / H); post.mat.uniforms.nf.value.set(cam.near, cam.far); post.mat.uniforms.on.value = V.outline ? 1 : 0;
    renderer.setRenderTarget(post.rt); renderer.render(scene, cam); renderer.setRenderTarget(null); renderer.render(post.scene, post.cam);
  }

  /* the player's headlights are real lights: two spots from the lamp positions, the left one dipped short (the oncoming
     side's cut-off), the right one reaching further along the kerb; they light the road, cars, people and walls ahead, in the
     chase view and from the driver's seat alike. The painted pool is dropped for this car; its tail lamps brighten on braking. */
  var myLights = null, myTail = null;
  /* the player's taxi as the garage has it (career.js: MT.myLook); rebuilt when anything changes */
  function makeMe() { var look = MT.myLook ? MT.myLook() : {}; me = MT.carModel('taxi', '#e8913a', null, look); scene.add(me); me.userData.half = MT.carSize('taxi', look.body || 'sedan').L / 2; fitMyLights(me); }
  V.rebuildMe = function () { if (!me) return; var p = me.position.clone(), r = me.rotation.y; scene.remove(me); me = null; myLights = null; myTail = null; makeMe(); me.position.copy(p); me.rotation.y = r; };
  /* the garage: the camera circles the taxi slowly, from close, in daylight, the taxi a little right of centre (the panel is on the left) */
  V.showroom = function (t) {
    if (!renderer) return; markers(); var g = MT.career && MT.career.base ? MT.career.base() : C.garage; if (V._srG !== g) { V._srG = g; first = true; }   /* a new place (moved house): load all the ground round it at once */ if (!me) makeMe(); me.visible = true; me.children.forEach(function (o) { o.visible = true; }); me.position.set(g.x * M, 0, g.y * M); me.rotation.y = -(g.a || Math.PI / 2);
    streamGround(g.x * M, g.y * M); first = false; var a = t * .22 + .8; cam.fov = 40; cam.position.set(g.x * M + Math.cos(a) * 10.5, 3.2, g.y * M + Math.sin(a) * 10.5);
    tmpV.set(-Math.sin(a), 0, Math.cos(a)); camLook.set(g.x * M + tmpV.x * 2.6, .7, g.y * M + tmpV.z * 2.6); cam.lookAt(camLook); cam.updateProjectionMatrix();
    light({ clock: 13 * 60 }); draw();
  };
  function fitMyLights(g) {
    var lg = null; g.children.forEach(function (o) { if (o.userData.lights) lg = o; }); if (lg) { lg.userData.beam.visible = false; myTail = lg.userData.tail; myTail.material = MT.tailMat.clone(); }
    myLights = [[-.62, -11, -1.2, false], [.62, -24, 1.6, true]].map(function (q, i) { var L = new THR.SpotLight(0xfff2dc, 0, q[3] ? 58 : 34, q[3] ? .36 : .5, .55, 1.1); L.position.set(q[0], .72, -(g.userData.half || 2.45) + .1); L.target.position.set(q[2], 0, q[1]); L.userData.far = q[3]; g.add(L); g.add(L.target); g.userData['lt' + i] = L.target; return L; });
  }

  // ---------- each frame: move the things that move, then draw ----------
  var me = null, meOcc = null;
  V.frame = function (G, dt) {
    if (!renderer) return; dynRes(dt); markers(); var p = G.car, X = p.x * M, Z = p.y * M;
    streamGround(X, Z); first = false;
    if (!me) makeMe(); me.visible = !G.ghost; me.position.set(X, p.z || 0, Z); me.rotation.y = -p.ra; me.children.forEach(function (o) { o.visible = V.mode !== 'cab' || !!o.userData.lights || o.isLight || o === me.userData.lt0 || o === me.userData.lt1; });   /* from the driver's seat only the headlights' pool shows */
    if (me.userData.forHire) me.userData.forHire.visible = !p.occ && V.mode !== 'cab';
    // traffic
    var live = new Set(); G.npcs.concat(MT.hw ? MT.hw.cars : []).forEach(function (n) { var m = objs.npc.get(n); if (m && m.userData.col !== n.col) { scene.remove(m); objs.npc.delete(n); if (n._lab) { scene.remove(n._lab); n._lab = null; } m = null; }   // repainted (a car taken into your fleet)
      if (!m) { m = carMesh(n.kind, n.col, n.body); m.userData.col = n.col; objs.npc.set(n, m); } m.position.set(n.x * M, n.z || 0, n.y * M); m.rotation.y = -n.ra; live.add(n);
      if (n.fleet && V.tyc) { if (!n._lab) { n._lab = fleetLabel(n.fleet); scene.add(n._lab); } n._lab.visible = true; n._lab.position.set(n.x * M, 4.6, n.y * M); } else if (n._lab) n._lab.visible = false; });
    objs.npc.forEach(function (m, n) { if (!live.has(n)) { scene.remove(m); objs.npc.delete(n); if (n._lab) { scene.remove(n._lab); n._lab = null; } } });
    // people
    live = new Set(); G.peds.forEach(function (q) { var s = objs.ped.get(q); if (!s) { s = pedSprite(q.sp); objs.ped.set(q, s); } s.position.set(q.x * M, 0, q.y * M);
      /* which way the person faces, from how they move (or their heading standing still), against where the camera sees
         them from: walking away shows the back, towards the camera the front, across the side (mirrored for leftwards) */
      if (q._px != null && (Math.abs(q.x - q._px) + Math.abs(q.y - q._py)) > 1e-4) { q._hx = q.x - q._px; q._hy = q.y - q._py; } q._px = q.x; q._py = q.y;
      var hx = q._hx != null ? q._hx : [0, 1, 0, -1][q.d || 0], hy = q._hy != null ? q._hy : [-1, 0, 1, 0][q.d || 0], hl = Math.hypot(hx, hy) || 1, vx = q.x * M - cam.position.x, vz = q.y * M - cam.position.z, vl = Math.hypot(vx, vz) || 1;
      hx /= hl; hy /= hl; vx /= vl; vz /= vl; var fw = hx * vx + hy * vz, rt = hx * -vz + hy * vx, set = fw > .6 ? q.sp.back : fw < -.6 ? null : rt > 0 ? q.sp.side : q.sp.sideL, k = q.v > .05 ? 1 + (Math.floor(q.t * 4) & 1) : 0;
      var fr = set ? set[k] : q.sp[k]; if (s.material.map !== spriteTex(fr)) s.material.map = spriteTex(fr); live.add(q); });
    objs.ped.forEach(function (s, q) { if (!live.has(q)) { scene.remove(s); s.material.dispose(); objs.ped.delete(q); } });
    // parked cars near the taxi (the city has a few thousand; only those within ~120 m are built)
    if (!V.parkT || performance.now() - V.parkT > 400) { V.parkT = performance.now(); objs.park = objs.park || new Map();
      C.parked.forEach(function (q) { var near = Math.abs(q.x - p.x) < 24 && Math.abs(q.y - p.y) < 24, m = objs.park.get(q);
        if (near && !m) { m = MT.carModel('car', q.col, bodyOf(q, q.x * 7 + q.y * 13)); m.children.forEach(function (o) { if (o.userData.lights) o.visible = false; });   /* parked: lights off */ m.position.set(q.x * M, 0, q.y * M); m.rotation.y = q.a; scene.add(m); objs.park.set(q, m); }
        else if (!near && m) { scene.remove(m); objs.park.delete(q); } }); }
    // waiting fares: a waving person and a yellow badge above
    live = new Set(); G.fares.forEach(function (f) { var o = objs.fare.get(f); if (!o) { o = { s: pedSprite(f.sp), b: new THR.Sprite(new THR.SpriteMaterial({ map: badge, depthTest: false, fog: false })) }; o.b.scale.set(1.6, 1.95, 1); o.b.renderOrder = 8; scene.add(o.b); objs.fare.set(f, o); }
      o.s.position.set(f.x * M, 0, f.y * M); var fr = f.sp[Math.floor(f.t * 2.5) % 2 ? 3 : 0]; o.s.material.map = spriteTex(fr); o.b.position.set(f.x * M, 3.4 + Math.sin(f.t * 4) * .25, f.y * M); live.add(f); });
    objs.fare.forEach(function (o, f) { if (!live.has(f)) { scene.remove(o.s); scene.remove(o.b); objs.fare.delete(f); } });
    // the destination: a red column of light at the kerb
    var o = p.occ; beacon.visible = !!o; if (o) { beacon.position.set(o.dk.x * M, 7, o.dk.y * M); beacon.material.opacity = .25 + Math.sin(performance.now() / 300) * .08; }
    // a chevron over the taxi pointing at the fare or the destination (chase view)
    var tgt = o ? o.dk : G.nearFare, aim = tgt;
    if (o && G.route && G.route.length) { var bi = 0, bd = 1e9; G.route.forEach(function (ti, k) { var d = Math.abs(ti % C.N + .5 - p.x) + Math.abs(Math.floor(ti / C.N) + .5 - p.y); if (d < bd) { bd = d; bi = k; } });
      var ti2 = G.route[Math.min(G.route.length - 1, bi + 3)]; aim = { x: ti2 % C.N + .5, y: Math.floor(ti2 / C.N) + .5 }; }   // three tiles along the route
    var adist = tgt ? Math.hypot(tgt.x - p.x, tgt.y - p.y) : 0; arrowM.visible = !!tgt && adist > 2.2;
    if (arrowM.visible) { var ax = aim.x * M - X, az = aim.y * M - Z, al = Math.hypot(ax, az) || 1, reach = Math.min(11, al); arrowM.position.set(X + ax / al * reach, .09, Z + az / al * reach); arrowM.rotation.y = Math.atan2(-ax, -az);
      arrowM.material.color.setHex(o ? 0xff7a3a : 0xffd23a); arrowM.material.opacity = .72 + Math.sin(performance.now() / 260) * .14; }
    paintSignals();
    V.windT.value += dt; V.gust.value = Math.min(1, (G.rain || 0) + .15 * Math.sin(V.windT.value * .2)); if (waterTex) waterTex.offset.set((V.windT.value * .05) % 1, (V.windT.value * .012) % 1);
    if (V.tyc) tycCam(G, dt); else placeCam(G, dt); light(G); updRain(G, dt); draw();
  };
  V.add = function (o) { scene.add(o); return o; };
  /* home: a sign over the building you live in (career.js), and the spot in front where the taxi is parked */
  var homeSign = null;
  V.setHome = function (h) {
    if (homeSign) { scene.remove(homeSign); homeSign = null; } if (!h) return;
    var t = MT.pixText('우리 집 · ' + h.name, 12, '#ffffff', true), c = MT.canvas(t.width + 10, t.height + 12), x = c.x; x.fillStyle = '#2f7a4a'; x.fillRect(0, 0, c.c.width, c.c.height - 6); x.fillStyle = '#1d4a2e'; x.fillRect(0, c.c.height - 8, c.c.width, 2);
    x.beginPath(); x.moveTo(c.c.width / 2 - 5, c.c.height - 6); x.lineTo(c.c.width / 2 + 5, c.c.height - 6); x.lineTo(c.c.width / 2, c.c.height); x.fillStyle = '#2f7a4a'; x.fill(); x.drawImage(t, 5, 3);
    homeSign = new THR.Sprite(new THR.SpriteMaterial({ map: tex(c.c), depthTest: true, fog: false })); var sc = .09; homeSign.scale.set(c.c.width * sc, c.c.height * sc, 1);
    homeSign.position.set(h.bx * M, (h.bh || 12) + 3, h.by * M); homeSign.renderOrder = 6; scene.add(homeSign);
  };   // tests: put a model in the scene
  V.px = function (k, x, y) { var c = chunks[k].material.map.image; return Array.from(c.getContext('2d').getImageData(x, y, 1, 1).data); };
  V.shot = function (px, py, pz, lx, ly, lz) { var f = scene.fog; scene.fog = null; cam.position.set(px, py, pz); cam.lookAt(lx, ly, lz); cam.updateProjectionMatrix(); draw(); scene.fog = f; };   // tests: a picture from anywhere, no fog
  V.debug = function () { return { chunks: Object.keys(chunks).map(function (k) { var m = chunks[k]; return k + ':' + (scene.children.indexOf(m) >= 0) + ':' + m.position.x + ',' + m.position.z + ':' + (m.material.map && m.material.map.image.width); }), n: scene.children.length }; };
  V.screenOf = function (x, y) { tmpV.set(x * M, 1, y * M).project(cam); return { x: (tmpV.x + 1) / 2, y: (1 - tmpV.y) / 2, front: tmpV.z < 1 }; };
  V.orbit = { yaw: 0, pitch: 0, held: false, idle: 9 };
  V.look = function (dx, dy) { var O = V.orbit; O.yaw = ((O.yaw - dx * .008 + Math.PI * 3) % (Math.PI * 2)) - Math.PI; O.pitch = Math.max(-.25, Math.min(1.1, O.pitch + dy * .006)); };
  V.canvas = function () { return renderer && renderer.domElement; };
  V.toggle = function () { V.mode = V.mode === 'chase' ? 'cab' : 'chase'; first = true; return V.mode; };
  V.title = function (t) {   // the title screen: the camera circles the taxi at the depot
    /* at home (a private driver's save): the taxi parked in front of the house, the camera on the street side swaying a
       little, so the house stands behind it; at the depot the camera circles */
    if (!renderer) return; markers(); var g = MT.career && MT.career.base ? MT.career.base() : C.garage, atHome = g !== C.garage;
    if (V._tG !== g) { V._tG = g; first = true; if (me) V.rebuildMe(); } if (!me) makeMe(); me.visible = true; me.children.forEach(function (o) { o.visible = true; }); me.position.set(g.x * M, 0, g.y * M);
    var a; if (atHome) { var hd = g.a || 0; me.rotation.y = -hd; a = Math.atan2(-Math.cos(hd), Math.sin(hd)) + Math.sin(t * .18) * .3; } else { me.rotation.y = t * .1; a = t * .25; }
    streamGround(g.x * M, g.y * M); first = false; var rad = atHome ? 10 : 12, cx = g.x * M + Math.cos(a) * rad, cz = g.y * M + Math.sin(a) * rad, dx = -Math.cos(a), dz = -Math.sin(a);
    /* the menu covers the left of the screen: aim a little to the car's left so it stands in the open right half */
    cam.fov = 45; cam.position.set(cx, atHome ? 3.4 : 3.2, cz); camLook.set(g.x * M + dz * 4.6, atHome ? 1.8 : 1.4, g.y * M - dx * 4.6); cam.lookAt(camLook); cam.updateProjectionMatrix();
    light({ clock: 19.4 * 60 }); draw();
  };
})();
