// cars.js — a Korean mid-size taxi, modelled on the current Sonata taxi in the reference photos (Wikimedia Commons,
// "Hyundai Sonata Taxis (1)-(3)", "Hyundai Sonata (YF) LPi Taxi"): a low fastback sedan 4.9 m long, 1.86 m wide, 1.45 m
// tall; a light bar across the full width front and back; a yellow commercial number plate; the "TAXI" lamp on the roof;
// the red "빈차" (for hire) lamp inside the windshield. No maker's badge or model name. The body is the side profile
// extruded across the width; every panel is painted in pixels: shading, door seams, handles, glass, wheel arches.
// Seoul's own taxi colour is used for the player (꽃담황토색, orange); other taxis are white with the yellow sweep the
// photos show; private cars share the body in plain colours.
'use strict';
(function () {
  var THR = window.THREE, L = 4.9, W = 1.86, cache = {}, mats = {};
  // side profile, front at z = -L/2, in metres (z along the car, y up); traced from the side proportions of the reference
  var PROF = [[-2.45, .3], [-2.47, .52], [-2.42, .68], [-2.25, .76], [-1.2, .88], [-.95, .92], [-.2, 1.42], [.55, 1.45], [1.0, 1.36], [1.75, 1.06], [2.3, 1.0], [2.44, .88], [2.47, .5], [2.4, .3]];
  var WIN = [[-.9, .95], [-.22, 1.37], [.52, 1.4], [.95, 1.32], [1.6, 1.04]];   // side glass, along the roof line
  var PX = 22;   // texture pixels per metre: a coarse grid, so it reads as pixel art up close
  function tex(c) { var t = new THR.CanvasTexture(c); t.magFilter = THR.NearestFilter; t.minFilter = THR.NearestFilter; t.generateMipmaps = false; t.encoding = THR.sRGBEncoding; return t; }
  var Y0 = .25, Y1 = 1.5, TW = Math.round(L * PX), TH = Math.round((Y1 - Y0) * PX);
  var u = function (z) { return (z + L / 2) / L; }, v = function (y) { return (y - Y0) / (Y1 - Y0); };
  var tx = function (z) { return Math.round((z + L / 2) * PX); }, ty = function (y) { return Math.round((Y1 - y) * PX); };

  // ---- the painted side: one canvas, used on both sides ----
  function sidePaint(body, stripe, label) {
    var c = MT.canvas(TW, TH), x = c.x, i;
    x.fillStyle = body; x.fillRect(0, 0, TW, TH);
    // light from above: the shoulder line catches it, the sills fall into shadow
    x.fillStyle = MT.shade(body, .18); x.fillRect(0, ty(.98), TW, 2); x.fillStyle = MT.shade(body, .08); x.fillRect(0, ty(1.02), TW, ty(.98) - ty(1.02));
    x.fillStyle = MT.shade(body, -.14); x.fillRect(0, ty(.5), TW, ty(.3) - ty(.5)); x.fillStyle = MT.shade(body, -.3); x.fillRect(0, ty(.36), TW, ty(.3) - ty(.36));
    x.fillStyle = MT.shade(body, -.1); x.fillRect(0, ty(.74), TW, 1);   // the character line along the doors
    if (stripe) {   // the sweep the white taxis wear: a yellow band rising from the front wheel to the rear pillar
      x.fillStyle = stripe; x.beginPath(); x.moveTo(tx(-1.6), ty(.45)); x.lineTo(tx(-1.2), ty(.45)); x.lineTo(tx(1.4), ty(1.0)); x.lineTo(tx(1.0), ty(1.0)); x.fill();
      x.fillStyle = MT.shade(stripe, -.2); x.beginPath(); x.moveTo(tx(-1.2), ty(.45)); x.lineTo(tx(-1.1), ty(.45)); x.lineTo(tx(1.5), ty(1.0)); x.lineTo(tx(1.4), ty(1.0)); x.fill();
    }
    // glass, with the sky in its upper part and a dark lower part, the B and C pillars in black
    x.fillStyle = '#20262e'; x.beginPath(); WIN.forEach(function (p, k) { (k ? x.lineTo : x.moveTo).call(x, tx(p[0]), ty(p[1])); }); x.closePath(); x.fill();
    x.save(); x.clip(); x.fillStyle = '#5c7f98'; x.fillRect(0, ty(1.5), TW, ty(1.22) - ty(1.5)); x.fillStyle = '#8fb4cc'; for (i = tx(-.6); i < tx(1.2); i += 9) x.fillRect(i, ty(1.36), 4, 1); x.restore();
    x.fillStyle = '#121418'; x.fillRect(tx(.12), ty(1.42), 3, ty(.95) - ty(1.42)); x.fillRect(tx(1.05), ty(1.3), 2, ty(1.0) - ty(1.3));
    // door seams and handles: front door, rear door
    x.fillStyle = MT.shade(body, -.38); [-.92, .1, 1.08].forEach(function (z, k) { x.fillRect(tx(z), ty(.95), 1, ty(.42) - ty(.95)); }); x.fillRect(tx(-.92), ty(.95), tx(1.08) - tx(-.92), 1);
    x.fillStyle = MT.shade(body, .3); x.fillRect(tx(-.3), ty(.86), 4, 1); x.fillRect(tx(.62), ty(.86), 4, 1); x.fillStyle = MT.shade(body, -.25); x.fillRect(tx(-.3), ty(.84), 4, 1); x.fillRect(tx(.62), ty(.84), 4, 1);
    // wheel arches (the wheels themselves are separate)
    [-1.45, 1.45].forEach(function (z) { x.fillStyle = '#16181c'; x.beginPath(); x.arc(tx(z), ty(.33), .43 * PX, Math.PI, 0); x.fill(); x.fillRect(tx(z) - .43 * PX, ty(.33), .86 * PX, ty(.25) - ty(.33) + 1); });
    // side indicator on the front wing, fuel flap at the back
    x.fillStyle = '#e8a030'; x.fillRect(tx(-1.95), ty(.8), 2, 1); x.fillStyle = MT.shade(body, -.2); x.fillRect(tx(1.75), ty(.86), 3, 3);
    if (label) { var lt = MT.pixText(label, 7, stripe ? '#2a2a2a' : '#ffffff', true); x.drawImage(lt, tx(.25), ty(.72)); }
    return c.c;
  }
  // ---- the top: hood, windshield, roof, rear window, trunk, painted along the car's length ----
  function topPaint(body) {
    var c = MT.canvas(TW, 16), x = c.x; x.fillStyle = body; x.fillRect(0, 0, TW, 16);
    x.fillStyle = MT.shade(body, .12); x.fillRect(0, 0, TW, 2); x.fillRect(0, 14, TW, 2);
    x.fillStyle = '#20262e'; x.fillRect(tx(-.95), 1, tx(-.2) - tx(-.95), 14); x.fillRect(tx(.62), 1, tx(1.75) - tx(.62), 14);
    x.fillStyle = '#5c7f98'; x.fillRect(tx(-.6), 3, tx(-.25) - tx(-.6), 10); x.fillRect(tx(.66), 3, tx(1.0) - tx(.66), 10);
    x.fillStyle = MT.shade(body, -.25); x.fillRect(tx(-2.47), 0, tx(-2.38) - tx(-2.47), 16); x.fillRect(tx(2.38), 0, tx(2.47) - tx(2.38), 16);   // the bumper faces
    x.fillStyle = MT.shade(body, -.12); x.fillRect(tx(-1.8), 0, 1, 16); x.fillRect(tx(2.25), 0, 1, 16);   // hood and trunk shut lines
    return c.c;
  }
  // ---- small textures: number plate, roof lamp, light bars ----
  function plateTex() { var c = MT.canvas(36, 9), x = c.x; x.fillStyle = '#e8c21e'; x.fillRect(0, 0, 36, 9); x.fillStyle = '#2a2a2a'; x.fillRect(0, 0, 36, 1); x.fillRect(0, 8, 36, 1); x.fillRect(0, 0, 1, 9); x.fillRect(35, 0, 1, 9); var t = MT.pixText('33자 1004', 6, '#1a1a1a', true); x.drawImage(t, Math.round((36 - t.width) / 2), 0); return tex(c.c); }
  function lampTex() { var c = MT.canvas(24, 8), x = c.x; x.fillStyle = '#f7f3e6'; x.fillRect(0, 0, 24, 8); x.fillStyle = '#e8b030'; x.fillRect(0, 6, 24, 2); var t = MT.pixText('TAXI', 6, '#d23a2a', true); x.drawImage(t, Math.round((24 - t.width) / 2), -1); return tex(c.c); }
  function forHireTex() { var c = MT.canvas(16, 6), x = c.x; x.fillStyle = '#1a0606'; x.fillRect(0, 0, 16, 6); var t = MT.pixText('빈차', 6, '#ff3a2a', true); x.drawImage(t, 1, -1); return tex(c.c); }

  function bodyGeo() {
    if (cache.body) return cache.body;
    var sh = new THR.Shape(); PROF.forEach(function (p, k) { k ? sh.lineTo(p[0], p[1]) : sh.moveTo(p[0], p[1]); }); sh.closePath();
    var gen = {   // caps take the side picture by profile position; the band around takes the top picture by length
      generateTopUV: function (g, ve, a, b, c) { return [new THR.Vector2(u(ve[a * 3]), v(ve[a * 3 + 1])), new THR.Vector2(u(ve[b * 3]), v(ve[b * 3 + 1])), new THR.Vector2(u(ve[c * 3]), v(ve[c * 3 + 1]))]; },
      generateSideWallUV: function (g, ve, a, b, c, d) { var f = function (i) { return new THR.Vector2(u(ve[i * 3]), (ve[i * 3 + 2]) / W); }; return [f(a), f(b), f(c), f(d)]; } };
    var g = new THR.ExtrudeGeometry(sh, { depth: W, bevelEnabled: false, UVGenerator: gen });
    g.rotateY(-Math.PI / 2); g.translate(W / 2, 0, 0);   // shape x (along the car) -> world z, front at -z; the extrusion -> world x, centred
    cache.body = g; return g;
  }

  function detailGeo(bodyCol) {
    var parts = [], col = function (g, hex) { g = g.index ? g.toNonIndexed() : g; var c = new THR.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3); for (var i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; } g.setAttribute('color', new THR.BufferAttribute(a, 3)); g.deleteAttribute('uv'); parts.push(g); };
    var bx = function (w, h, d, x, y, z, hex) { var g = new THR.BoxGeometry(w, h, d); g.translate(x, y, z); col(g, hex); };
    [[-1, -1.45], [1, -1.45], [-1, 1.45], [1, 1.45]].forEach(function (s) { var x = s[0] * (W / 2 - .1); var t = new THR.CylinderGeometry(.34, .34, .24, 10); t.rotateZ(Math.PI / 2); t.translate(x, .34, s[1]); col(t, '#15171b'); var r = new THR.CylinderGeometry(.2, .2, .26, 8); r.rotateZ(Math.PI / 2); r.translate(x, .34, s[1]); col(r, '#a9adb2'); });
    bx(W - .2, .05, .04, 0, .74, -2.41, '#f4f6ff'); bx(.34, .07, .05, -.72, .69, -2.42, '#f4f6ff'); bx(.34, .07, .05, .72, .69, -2.42, '#f4f6ff');
    bx(W - .3, .2, .05, 0, .44, -2.47, '#15171b'); bx(W - .14, .06, .04, 0, .86, 2.44, '#d0201c');
    bx(.62, .15, .02, 0, .42, -2.49, '#e8c21e'); bx(.62, .15, .02, 0, .62, 2.47, '#e8c21e');
    [-1, 1].forEach(function (s) { bx(.08, .1, .2, s * (W / 2 + .03), 1.0, -.88, bodyCol); });
    var n = 0; parts.forEach(function (g) { n += g.attributes.position.count; }); var P = new Float32Array(n * 3), N = new Float32Array(n * 3), Cc = new Float32Array(n * 3), o = 0;
    parts.forEach(function (g) { P.set(g.attributes.position.array, o * 3); N.set(g.attributes.normal.array, o * 3); Cc.set(g.attributes.color.array, o * 3); o += g.attributes.position.count; });
    var out = new THR.BufferGeometry(); out.setAttribute('position', new THR.BufferAttribute(P, 3)); out.setAttribute('normal', new THR.BufferAttribute(N, 3)); out.setAttribute('color', new THR.BufferAttribute(Cc, 3)); out.computeBoundingSphere(); return out;
  }
  var LOOK = { taxi: { body: '#e8762c' }, otaxi: { body: '#eceae4', stripe: '#f0c419' }, car: {} };   /* no lettering on the doors: one picture serves both sides, so words would read backwards on one */
  MT.carModel = function (kind, col) {
    var look = kind === 'taxi' && col !== '#d9dde0' ? LOOK.taxi : kind === 'taxi' ? LOOK.otaxi : { body: col }, key = kind + (look.body || col), grp = new THR.Group();
    if (!mats[key]) {
      bodyGeo();
      mats[key] = [new THR.MeshLambertMaterial({ map: tex(sidePaint(look.body, look.stripe, look.label)) }), new THR.MeshLambertMaterial({ map: tex(topPaint(look.body)) })];
    }
    var body = new THR.Mesh(cache.body, mats[key]); body.castShadow = true; grp.add(body);
    // everything but the body in one mesh (wheels, light bars, grille, mirrors, plates), coloured per vertex: two draw calls
    // a car, so a street full of them stays cheap on a phone
    var dkey = 'd' + (look.body || col); if (!cache[dkey]) cache[dkey] = detailGeo(look.body || col);
    var det = new THR.Mesh(cache[dkey], mats.det || (mats.det = new THR.MeshLambertMaterial({ vertexColors: true }))); grp.add(det);
    var box = function (w, h, d, m, x, y, z) { var b = new THR.Mesh(new THR.BoxGeometry(w, h, d), m); b.position.set(x, y, z); grp.add(b); return b; };
    if (kind === 'taxi') {   // the readable plates on the player's taxi
      var plate = mats.plate || (mats.plate = new THR.MeshLambertMaterial({ map: plateTex() })); box(.62, .15, .02, plate, 0, .42, -2.5); var rp = box(.62, .15, .02, plate, 0, .62, 2.48); rp.rotation.y = Math.PI; }
    if (kind === 'taxi') {   // the roof lamp and the "빈차" lamp behind the windshield (lit while the taxi is free)
      var lamp = mats.lamp || (mats.lamp = (function () { var t = new THR.MeshBasicMaterial({ map: lampTex() }), w = new THR.MeshBasicMaterial({ color: 0xf2eee0 }); return [w, w, w, w, t, t]; })()); var lb = box(.62, .2, .26, lamp, 0, 1.56, .2);   /* the word on the front and back only */
      var fh = mats.forHire || (mats.forHire = new THR.MeshBasicMaterial({ map: forHireTex() })); grp.userData.forHire = box(.32, .12, .02, fh, .45, 1.0, -.86); grp.userData.forHire.rotation.x = -.55;
    }
    grp.traverse(function (o) { if (o.isMesh) o.castShadow = true; });
    grp.add(MT.contactShadow(W, L));
    return grp;
  };
  MT.carDims = { L: L, W: W };
  /* the dark patch right under a car, where the sky cannot reach (ambient occlusion): without it the body seems to hover,
     because the sun's shadow falls off to one side. Drawn as a pixel blob, darkest in the middle, stepped at the edges. */
  var blobMat = null;
  MT.contactShadow = function (w, l) {
    if (!blobMat) { var c = document.createElement('canvas'); c.width = 12; c.height = 24; var x = c.getContext('2d');
      [[0, 0, 12, 24, .25], [1, 1, 10, 22, .5], [2, 2, 8, 20, .75], [3, 3, 6, 18, 1]].forEach(function (r) { x.fillStyle = 'rgba(0,0,0,' + r[4] + ')'; x.clearRect(r[0], r[1], r[2], r[3]); x.fillRect(r[0], r[1], r[2], r[3]); });
      x.clearRect(0, 0, 1, 1); x.clearRect(11, 0, 1, 1); x.clearRect(0, 23, 1, 1); x.clearRect(11, 23, 1, 1);
      var t = new THR.CanvasTexture(c); t.magFilter = t.minFilter = THR.NearestFilter; t.generateMipmaps = false;
      blobMat = new THR.MeshBasicMaterial({ map: t, color: 0x0b0c10, transparent: true, opacity: .72, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 }); }
    var g = new THR.PlaneGeometry(w + .5, l + .5); g.rotateX(-Math.PI / 2); var m = new THR.Mesh(g, blobMat); m.position.y = .04; m.renderOrder = -1; return m;
  };
})();
