// cars.js — a Korean mid-size taxi, modelled on the current Sonata taxi in the reference photos (Wikimedia Commons,
// "Hyundai Sonata Taxis (1)-(3)", "Hyundai Sonata (YF) LPi Taxi"): a low fastback sedan 4.9 m long, 1.86 m wide, 1.45 m
// tall; a light bar across the full width front and back; a yellow commercial number plate; the "TAXI" lamp on the roof;
// the red "빈차" (for hire) lamp inside the windshield. No maker's badge or model name. The body is the side profile
// extruded across the width; every panel is painted in pixels: shading, door seams, handles, glass, wheel arches.
// Seoul's own taxi colour is used for the player (꽃담황토색, orange); other taxis are white with the yellow sweep the
// photos show; private cars share the body in plain colours.
'use strict';
(function () {
  var THR = window.THREE, cache = {}, mats = {};
  /* Body types, each a side profile (front at z = -L/2, metres) extruded across the width, with its glass outline, door
     seams, pillars, handles, wheels and lamp heights. Sizes from the makers' published dimensions:
     sedan  4.9 x 1.86 x 1.45 m (the Sonata taxi in the reference photos)
     suv    4.63 x 1.865 x 1.665 m (a compact SUV of the Tucson class)
     small  3.6 x 1.595 x 1.485 m (a Korean light car, 경차, of the Morning class: the legal limit is 3.6 x 1.6 x 2.0 m) */
  var TYPES = {
    sedan: { L: 4.9, W: 1.86, Y1: 1.5, r: .34, wz: 1.45,
      P: [[-2.45, .3], [-2.47, .52], [-2.42, .68], [-2.25, .76], [-1.2, .88], [-.95, .92], [-.2, 1.42], [.55, 1.45], [1.0, 1.36], [1.75, 1.06], [2.3, 1.0], [2.44, .88], [2.47, .5], [2.4, .3]],
      G: [[-.9, .95], [-.22, 1.37], [.52, 1.4], [.95, 1.32], [1.6, 1.04]], doors: [-.92, .1, 1.08], top: .95, pil: [[.12, 3], [1.05, 2]], hand: [-.3, .62], shoulder: .98,
      hood: [-.95, -.2], rear: [.62, 1.75], fl: [.69, -2.41], rl: [.86, 2.44] },
    suv: { L: 4.63, W: 1.865, Y1: 1.7, r: .37, wz: 1.38,
      P: [[-2.3, .38], [-2.32, .62], [-2.26, .86], [-2.0, .96], [-1.15, 1.05], [-.85, 1.1], [-.3, 1.63], [1.65, 1.665], [2.2, 1.6], [2.3, 1.25], [2.32, .62], [2.25, .38]],
      G: [[-.8, 1.12], [-.28, 1.57], [1.6, 1.6], [2.12, 1.52], [2.17, 1.14]], doors: [-.85, .25, 1.28], top: 1.12, pil: [[.2, 3], [1.32, 3]], hand: [-.2, .9], shoulder: 1.14,
      hood: [-.85, -.3], rear: [2.1, 2.3], fl: [.86, -2.28], rl: [1.12, 2.3] },
    small: { L: 3.6, W: 1.595, Y1: 1.5, r: .29, wz: 1.2,
      P: [[-1.8, .3], [-1.82, .55], [-1.76, .74], [-1.45, .84], [-1.0, .96], [-.35, 1.45], [1.2, 1.485], [1.72, 1.38], [1.8, 1.0], [1.82, .55], [1.76, .3]],
      G: [[-.9, 1.0], [-.38, 1.4], [1.15, 1.43], [1.62, 1.33], [1.68, 1.03]], doors: [-.85, .2, 1.12], top: 1.0, pil: [[.16, 3], [1.15, 3]], hand: [-.25, .68], shoulder: 1.02,
      hood: [-1.0, -.35], rear: [1.62, 1.8], fl: [.8, -1.76], rl: [1.05, 1.78] },
    /* an electric crossover taxi of the Ioniq 5 kind: 4.635 x 1.89 x 1.605 m on a 3.0 m wheelbase (Hyundai's figures) */
    ev: { L: 4.635, W: 1.89, Y1: 1.65, r: .36, wz: 1.5,
      P: [[-2.3, .33], [-2.33, .6], [-2.25, .78], [-1.95, .86], [-1.15, .98], [-.9, 1.02], [-.35, 1.56], [1.75, 1.6], [2.25, 1.52], [2.32, 1.1], [2.33, .6], [2.27, .33]],
      G: [[-.85, 1.04], [-.35, 1.52], [1.7, 1.55], [2.2, 1.48], [2.22, 1.06]], doors: [-.9, .3, 1.35], top: 1.04, pil: [[.3, 3], [1.4, 3]], hand: [-.2, .95], shoulder: 1.06,
      hood: [-.9, -.35], rear: [2.15, 2.3], fl: [.78, -2.3], rl: [1.15, 2.31] } };
  var PX = 22;   // texture pixels per metre: a coarse grid, so it reads as pixel art up close
  function tex(c) { var t = new THR.CanvasTexture(c); t.magFilter = THR.NearestFilter; t.minFilter = THR.NearestFilter; t.generateMipmaps = false; t.encoding = THR.sRGBEncoding; return t; }
  var Y0 = .25;
  function fit(T) { var TW = Math.round(T.L * PX), TH = Math.round((T.Y1 - Y0) * PX);
    return { TW: TW, TH: TH, u: function (z) { return (z + T.L / 2) / T.L; }, v: function (y) { return (y - Y0) / (T.Y1 - Y0); }, tx: function (z) { return Math.round((z + T.L / 2) * PX); }, ty: function (y) { return Math.round((T.Y1 - y) * PX); } }; }

  // ---- the painted side: one canvas, used on both sides ----
  function sidePaint(T, body, stripe, tint) {
    var F = fit(T), TW = F.TW, TH = F.TH, tx = F.tx, ty = F.ty, c = MT.canvas(TW, TH), x = c.x, i, sh = T.shoulder;
    x.fillStyle = body; x.fillRect(0, 0, TW, TH);
    // light from above: the shoulder line catches it, the sills fall into shadow
    x.fillStyle = MT.shade(body, .2); x.fillRect(0, ty(sh), TW, 2); x.fillStyle = MT.shade(body, .08); x.fillRect(0, ty(sh + .05), TW, ty(sh) - ty(sh + .05));
    x.fillStyle = MT.shade(body, -.12); x.fillRect(0, ty(.52), TW, ty(.3) - ty(.52)); x.fillStyle = MT.shade(body, -.3); x.fillRect(0, ty(.38), TW, ty(.25) - ty(.38));
    x.fillStyle = MT.shade(body, -.1); x.fillRect(0, ty(sh - .24), TW, 1);   // the character line along the doors
    x.fillStyle = MT.shade(body, .1); x.fillRect(0, ty(sh - .25), TW, 1);
    if (stripe) {   // the sweep the white taxis wear: a yellow band rising from the front wheel to the rear pillar
      x.fillStyle = stripe; x.beginPath(); x.moveTo(tx(-1.6), ty(.45)); x.lineTo(tx(-1.2), ty(.45)); x.lineTo(tx(1.4), ty(1.0)); x.lineTo(tx(1.0), ty(1.0)); x.fill();
      x.fillStyle = MT.shade(stripe, -.2); x.beginPath(); x.moveTo(tx(-1.2), ty(.45)); x.lineTo(tx(-1.1), ty(.45)); x.lineTo(tx(1.5), ty(1.0)); x.lineTo(tx(1.4), ty(1.0)); x.fill();
    }
    // glass: sky reflected in the upper part, the cabin dark below, a chrome strip round it, pillars in black
    x.fillStyle = '#c9ced4'; x.beginPath(); T.G.forEach(function (p, k) { (k ? x.lineTo : x.moveTo).call(x, tx(p[0]), ty(p[1]) - 1); }); x.closePath(); x.lineWidth = 2; x.strokeStyle = '#c9ced4'; x.stroke();
    x.fillStyle = tint ? '#0c0f12' : '#1c2229'; x.beginPath(); T.G.forEach(function (p, k) { (k ? x.lineTo : x.moveTo).call(x, tx(p[0]), ty(p[1])); }); x.closePath(); x.fill();
    x.save(); x.clip(); var gt = Math.max.apply(null, T.G.map(function (p) { return p[1]; }));
    x.fillStyle = tint ? '#2c3e4c' : '#5c7f98'; x.fillRect(0, ty(gt + .1), TW, ty(gt - .2) - ty(gt + .1)); x.fillStyle = '#86aac2'; x.fillRect(0, ty(gt + .1), TW, ty(gt - .08) - ty(gt + .1));
    x.fillStyle = '#9fc0d6'; for (i = tx(-.6); i < tx(1.2); i += 11) { x.fillRect(i, ty(gt - .04), 5, 1); x.fillRect(i + 2, ty(gt - .1), 3, 1); }
    x.fillStyle = '#2b3540'; x.fillRect(0, ty(T.top + .16), TW, ty(T.top) - ty(T.top + .16));   // head rests and the dark lower cabin
    x.fillStyle = '#121418'; T.pil.forEach(function (q) { x.fillRect(tx(q[0]), 0, q[1], ty(T.top) + 1); }); x.restore();   // the pillars, inside the glass outline
    // door seams and handles: front door, rear door
    x.fillStyle = MT.shade(body, -.38); T.doors.forEach(function (z) { x.fillRect(tx(z), ty(T.top), 1, ty(.42) - ty(T.top)); }); x.fillRect(tx(T.doors[0]), ty(T.top), tx(T.doors[2]) - tx(T.doors[0]), 1);
    T.hand.forEach(function (z) { x.fillStyle = MT.shade(body, .32); x.fillRect(tx(z), ty(sh - .12), 5, 1); x.fillStyle = MT.shade(body, -.28); x.fillRect(tx(z), ty(sh - .12) + 1, 5, 1); });
    // side mirrors' shadow, sills, wheel arches (the wheels themselves are separate)
    x.fillStyle = '#16181c'; x.fillRect(tx(T.doors[0]) + 2, ty(.36), tx(T.doors[2]) - tx(T.doors[0]) - 4, 2);
    [-T.wz, T.wz].forEach(function (z) { x.fillStyle = '#16181c'; x.beginPath(); x.arc(tx(z), ty(T.r), (T.r + .09) * PX, Math.PI, 0); x.fill(); x.fillRect(tx(z) - (T.r + .09) * PX, ty(T.r), (T.r + .09) * 2 * PX, ty(Y0) - ty(T.r) + 1);
      x.strokeStyle = MT.shade(body, -.32); x.lineWidth = 1; x.beginPath(); x.arc(tx(z), ty(T.r), (T.r + .12) * PX, Math.PI, 0); x.stroke(); });
    // side indicator on the front wing, fuel flap at the back
    x.fillStyle = '#e8a030'; x.fillRect(tx(-T.L / 2 + .55), ty(sh - .15), 2, 1); x.fillStyle = MT.shade(body, -.2); x.fillRect(tx(T.L / 2 - .7), ty(sh - .1), 3, 3);
    return c.c;
  }
  // ---- the top: hood, windshield, roof, rear window, trunk, painted along the car's length ----
  function topPaint(T, body) {
    var F = fit(T), TW = F.TW, tx = F.tx, c = MT.canvas(TW, 16), x = c.x; x.fillStyle = body; x.fillRect(0, 0, TW, 16);
    x.fillStyle = MT.shade(body, .14); x.fillRect(0, 0, TW, 2); x.fillRect(0, 14, TW, 2);
    x.fillStyle = '#1c2229'; x.fillRect(tx(T.hood[0]), 1, tx(T.hood[1]) - tx(T.hood[0]), 14); x.fillRect(tx(T.rear[0]), 1, tx(T.rear[1]) - tx(T.rear[0]), 14);
    x.fillStyle = '#4f6f86'; x.fillRect(tx(T.hood[0]) + 3, 3, Math.max(2, tx(T.hood[1]) - tx(T.hood[0]) - 8), 1); x.fillRect(tx(T.rear[0]) + 2, 3, Math.max(2, tx(T.rear[1]) - tx(T.rear[0]) - 6), 1);   // a glint of sky on the glass
    x.fillStyle = MT.shade(body, -.25); x.fillRect(0, 0, 2, 16); x.fillRect(TW - 2, 0, 2, 16);   // the bumper faces
    x.fillStyle = MT.shade(body, -.12); x.fillRect(tx(-T.L / 2 + .65), 0, 1, 16); x.fillRect(tx(T.L / 2 - .25), 0, 1, 16);   // hood and trunk shut lines
    x.fillStyle = MT.shade(body, .08); x.fillRect(tx(T.hood[1]) + 2, 2, tx(T.rear[0]) - tx(T.hood[1]) - 4, 1);   // the roof catches the sky
    return c.c;
  }
  // ---- small textures: number plate, roof lamp, light bars ----
  function plateTex() { var c = MT.canvas(72, 18), x = c.x; x.fillStyle = '#e8c21e'; x.fillRect(0, 0, 72, 18); x.fillStyle = '#2a2a2a'; x.fillRect(0, 0, 72, 2); x.fillRect(0, 16, 72, 2); x.fillRect(0, 0, 2, 18); x.fillRect(70, 0, 2, 18); var t = MT.pixText('33자 1004', 12, '#1a1a1a', true); x.drawImage(t, Math.round((72 - t.width) / 2), 1); return tex(c.c); }
  function lampTex() { var c = MT.canvas(48, 16), x = c.x; x.fillStyle = '#f7f3e6'; x.fillRect(0, 0, 48, 16); x.fillStyle = '#e8b030'; x.fillRect(0, 13, 48, 3); var t = MT.pixText('TAXI', 12, '#d23a2a', true); x.drawImage(t, Math.round((48 - t.width) / 2), -1); return tex(c.c); }
  function ledTex() { var c = MT.canvas(48, 8), x = c.x; x.fillStyle = '#10141a'; x.fillRect(0, 0, 48, 8); var t = MT.pixText('TAXI', 12, '#7fd8ff', true); x.drawImage(t, Math.round((48 - t.width) / 2), -4, t.width, t.height); return tex(c.c); }
  function forHireTex() { var c = MT.canvas(32, 14), x = c.x; x.fillStyle = '#1a0606'; x.fillRect(0, 0, 32, 14); var t = MT.pixText('빈차', 12, '#ff3a2a', true); x.drawImage(t, Math.round((32 - t.width) / 2), 0); return tex(c.c); }

  function bodyGeo(name) {
    var k = 'body' + name; if (cache[k]) return cache[k]; var T = TYPES[name], F = fit(T);
    var sh = new THR.Shape(); T.P.forEach(function (p, i) { i ? sh.lineTo(p[0], p[1]) : sh.moveTo(p[0], p[1]); }); sh.closePath();
    var gen = {   // caps take the side picture by profile position; the band around takes the top picture by length
      generateTopUV: function (g, ve, a, b, c) { return [new THR.Vector2(F.u(ve[a * 3]), F.v(ve[a * 3 + 1])), new THR.Vector2(F.u(ve[b * 3]), F.v(ve[b * 3 + 1])), new THR.Vector2(F.u(ve[c * 3]), F.v(ve[c * 3 + 1]))]; },
      generateSideWallUV: function (g, ve, a, b, c, d) { var f = function (i) { return new THR.Vector2(F.u(ve[i * 3]), (ve[i * 3 + 2]) / T.W); }; return [f(a), f(b), f(c), f(d)]; } };
    var g = new THR.ExtrudeGeometry(sh, { depth: T.W, bevelEnabled: false, UVGenerator: gen });
    g.rotateY(-Math.PI / 2); g.translate(T.W / 2, 0, 0);   // shape x (along the car) -> world z, front at -z; the extrusion -> world x, centred
    cache[k] = g; return g;
  }

  // merge coloured boxes and cylinders into one vertex-coloured mesh
  function merger() {
    var parts = [], col = function (g, hex) { g = g.index ? g.toNonIndexed() : g; var c = new THR.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3); for (var i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; } g.setAttribute('color', new THR.BufferAttribute(a, 3)); g.deleteAttribute('uv'); parts.push(g); };
    return { box: function (w, h, d, x, y, z, hex) { var g = new THR.BoxGeometry(w, h, d); g.translate(x, y, z); col(g, hex); },
      wheel: function (x, y, z, r, w, hub) { var t = new THR.CylinderGeometry(r, r, w, 12); t.rotateZ(Math.PI / 2); t.translate(x, y, z); col(t, '#15171b'); var h = new THR.CylinderGeometry(r * .58, r * .58, w + .02, 10); h.rotateZ(Math.PI / 2); h.translate(x, y, z); col(h, hub || '#a9adb2'); var c = new THR.CylinderGeometry(r * .2, r * .2, w + .04, 6); c.rotateZ(Math.PI / 2); c.translate(x, y, z); col(c, '#55595e'); },
      geo: function () { var n = 0; parts.forEach(function (g) { n += g.attributes.position.count; }); var P = new Float32Array(n * 3), N = new Float32Array(n * 3), Cc = new Float32Array(n * 3), o = 0;
        parts.forEach(function (g) { P.set(g.attributes.position.array, o * 3); N.set(g.attributes.normal.array, o * 3); Cc.set(g.attributes.color.array, o * 3); o += g.attributes.position.count; });
        var out = new THR.BufferGeometry(); out.setAttribute('position', new THR.BufferAttribute(P, 3)); out.setAttribute('normal', new THR.BufferAttribute(N, 3)); out.setAttribute('color', new THR.BufferAttribute(Cc, 3)); out.computeBoundingSphere(); return out; } };
  }
  function detailGeo(name, bodyCol, taxi, wheel) {
    var T = TYPES[name], W = T.W, hl = T.L / 2, m = merger(), bx = m.box;
    [[-1, -T.wz], [1, -T.wz], [-1, T.wz], [1, T.wz]].forEach(function (s) { m.wheel(s[0] * (W / 2 - .12), T.r, s[1], T.r, .24, wheel === 'alloy' ? '#dfe3e8' : wheel === 'black' ? '#2a2d33' : null);
      if (wheel === 'alloy') { var sx = s[0] * (W / 2 - .12 + .13); for (var k = 0; k < 5; k++) { var a = k / 5 * Math.PI * 2; bx(.02, .05, T.r * .5, sx, T.r + Math.sin(a) * T.r * .3, s[1] + Math.cos(a) * T.r * .3, '#8e949b'); } } });   // spokes on alloys
    var fy = T.fl[0], fz = T.fl[1], ry = T.rl[0], rz = T.rl[1];
    bx(W - .2, .05, .04, 0, fy + .05, fz, '#f4f6ff'); bx(.36, .09, .05, -(W / 2 - .3), fy, fz - .01, '#f4f6ff'); bx(.36, .09, .05, W / 2 - .3, fy, fz - .01, '#f4f6ff');   // the light bar and the lamps
    bx(.14, .05, .05, -(W / 2 - .14), fy - .02, fz - .01, '#f0a030'); bx(.14, .05, .05, W / 2 - .14, fy - .02, fz - .01, '#f0a030');
    bx(W - .3, .2, .05, 0, .44, -hl + .03, '#15171b'); bx(W * .5, .1, .03, 0, fy - .16, fz - .02, '#2a2e34');   // lower grille, upper grille
    bx(W - .14, .06, .04, 0, ry, rz, '#d0201c'); bx(.3, .12, .04, -(W / 2 - .2), ry - .06, rz, '#e8342c'); bx(.3, .12, .04, W / 2 - .2, ry - .06, rz, '#e8342c');   // tail bar and lamps
    bx(W - .2, .14, .05, 0, .38, hl - .03, '#2a2e34');   // rear bumper strip
    if (!taxi) { bx(.52, .12, .02, 0, .42, -hl - .01, '#f2f2ee'); bx(.52, .12, .02, 0, ry - .3, hl + .01, '#f2f2ee'); }   // white private plates (taxis get their own)
    [-1, 1].forEach(function (s) { bx(.1, .1, .2, s * (W / 2 + .04), T.top + .06, T.doors[0] + .05, bodyCol); bx(.04, .08, .16, s * (W / 2 + .09), T.top + .06, T.doors[0] + .05, '#2a3038'); });
    if (name === 'suv') [-1, 1].forEach(function (s) { bx(.06, .05, 2.6, s * (W / 2 - .2), T.Y1 - .02, .4, '#2a2e34'); });   // roof rails
    return m.geo();
  }

  // ---------------- city buses and small trucks ----------------
  /* The Seoul city bus: a low-floor single-decker 11 x 2.5 x 3.4 m (Hyundai's figures for its city bus), doors on the
     right (kerb) side ahead of each axle, the destination board in amber LEDs over the windscreen. Colours by service since
     the 2004 reform: blue trunk (간선) and green branch (지선) lines, as the stop signs and the city's notices give them. */
  var BUS = { L: 11, W: 2.5, H: 3.1, px: 40 }, TRK = { L: 5.1, W: 1.74 };
  function busSide(col, right, num) {
    var L = BUS.L, P = BUS.px, w = L * P, h = Math.round((BUS.H - .3) * P), c = MT.canvas(w, h), x = c.x, i;
    var X = function (z) { return Math.round((right ? L / 2 - z : z + L / 2) * P); }, Y = function (y) { return Math.round((BUS.H - y) * P); };   // the picture as seen from that side
    x.fillStyle = col; x.fillRect(0, 0, w, h);
    x.fillStyle = '#e9ecee'; x.fillRect(0, Y(.78), w, Y(.3) - Y(.78)); x.fillStyle = MT.shade(col, -.2); x.fillRect(0, Y(.86), w, Y(.78) - Y(.86));   // the light skirt and a dark line over it
    x.fillStyle = MT.shade(col, .15); x.fillRect(0, Y(3.1), w, 4);
    x.fillStyle = '#1b2128'; x.fillRect(0, Y(2.78), w, Y(1.22) - Y(2.78));   // the window band
    x.fillStyle = '#5f84a0'; x.fillRect(0, Y(2.78), w, Y(2.45) - Y(2.78)); x.fillStyle = '#86aac2'; for (i = 8; i < w; i += 52) x.fillRect(i, Y(2.7), 20, 2);
    x.fillStyle = MT.shade(col, -.1); for (var z = -4.2; z < 5.3; z += 1.32) x.fillRect(X(z) - 3, Y(2.78), 6, Y(1.22) - Y(2.78));   // window posts
    var door = function (z0, z1) { x.fillStyle = '#2b3138'; x.fillRect(Math.min(X(z0), X(z1)), Y(2.85), Math.abs(X(z1) - X(z0)), Y(.3) - Y(2.85)); x.fillStyle = '#5f84a0'; x.fillRect(Math.min(X(z0), X(z1)) + 5, Y(2.75), Math.abs(X(z1) - X(z0)) - 10, Y(.9) - Y(2.75)); x.fillStyle = '#1b2128'; x.fillRect(Math.round((X(z0) + X(z1)) / 2) - 2, Y(2.85), 4, Y(.3) - Y(2.85)); };
    if (right) { door(-5.3, -4.25); door(.7, 1.9); var t = MT.pixText(num, 12, '#ffb020', true); x.fillStyle = '#121418'; x.fillRect(X(-3.4) - 2, Y(3.05), t.width + 4, t.height + 1); x.drawImage(t, X(-3.4), Y(3.05)); }
    else { x.fillStyle = '#2b3138'; x.fillRect(X(-5.4), Y(2.6), X(-4.3) - X(-5.4), Y(1.3) - Y(2.6)); }   // the driver's window
    [-2.9, 2.7].forEach(function (z) { x.fillStyle = '#121418'; x.beginPath(); x.arc(X(z), Y(.5), .62 * P, Math.PI, 0); x.fill(); x.fillRect(X(z) - .62 * P, Y(.5), 1.24 * P, Y(.3) - Y(.5) + 1); });
    x.fillStyle = '#f0a030'; x.fillRect(X(-5.2) - 3, Y(1.0), 6, 3); x.fillRect(X(5.2) - 3, Y(1.0), 6, 3);
    return c.c;
  }
  function busEnd(col, front, num) {
    var P = BUS.px, w = Math.round(BUS.W * P), h = Math.round((BUS.H - .3) * P), c = MT.canvas(w, h), x = c.x, Y = function (y) { return Math.round((BUS.H - y) * P); };
    x.fillStyle = col; x.fillRect(0, 0, w, h); x.fillStyle = '#e9ecee'; x.fillRect(0, Y(.78), w, Y(.3) - Y(.78));
    if (front) {
      x.fillStyle = '#121418'; x.fillRect(3, Y(3.08), w - 6, Y(2.7) - Y(3.08)); var t = MT.pixText(num + ' 시청', 12, '#ffb020', true); x.drawImage(t, Math.round((w - t.width) / 2), Y(3.07));   // the destination board: route and where it goes
      x.fillStyle = '#1b2128'; x.fillRect(1, Y(2.68), w - 2, Y(1.0) - Y(2.68)); x.fillStyle = '#5f84a0'; x.fillRect(5, Y(2.66), w - 10, Y(2.2) - Y(2.66)); x.fillStyle = '#86aac2'; x.fillRect(8, Y(2.6), w - 20, 2);
      x.fillStyle = '#2b3138'; x.fillRect(Math.round(w / 2) - 2, Y(2.68), 4, Y(1.0) - Y(2.68));
      x.fillStyle = '#f4f6ff'; x.fillRect(6, Y(.78), 16, 6); x.fillRect(w - 22, Y(.78), 16, 6); x.fillStyle = '#f0a030'; x.fillRect(6, Y(.6), 8, 3); x.fillRect(w - 14, Y(.6), 8, 3);
    } else {
      x.fillStyle = '#1b2128'; x.fillRect(8, Y(2.9), w - 16, Y(2.35) - Y(2.9)); var t2 = MT.pixText(num, 12, '#ffb020', true); x.fillStyle = '#121418'; x.fillRect(Math.round((w - t2.width) / 2) - 3, Y(2.3) - 2, t2.width + 6, t2.height + 3); x.drawImage(t2, Math.round((w - t2.width) / 2), Y(2.3));
      x.fillStyle = MT.shade(col, -.25); for (var i = 0; i < 6; i++) x.fillRect(14, Y(1.7) + i * 7, w - 28, 3);   // the engine grille
      x.fillStyle = '#e8342c'; x.fillRect(3, Y(1.35), 9, 18); x.fillRect(w - 12, Y(1.35), 9, 18);
    }
    return c.c;
  }
  function busModel(col) {
    var key = 'bus' + col, num = col === '#3b9b48' ? '6211' : '472', grp = new THR.Group(), L = BUS.L, W = BUS.W;
    if (!mats[key]) { var top = MT.canvas(8, 8); top.x.fillStyle = '#d9dcdf'; top.x.fillRect(0, 0, 8, 8);
      mats[key] = [new THR.MeshLambertMaterial({ map: tex(busSide(col, true, num)) }), new THR.MeshLambertMaterial({ map: tex(busSide(col, false, num)) }), new THR.MeshLambertMaterial({ map: tex(top.c) }), new THR.MeshLambertMaterial({ color: 0x111111 }),
        new THR.MeshLambertMaterial({ map: tex(busEnd(col, false, num)) }), new THR.MeshLambertMaterial({ map: tex(busEnd(col, true, num)) })]; }
    var g = new THR.BoxGeometry(W, BUS.H - .3, L); g.translate(0, (BUS.H + .3) / 2, 0); var body = new THR.Mesh(g, mats[key]); grp.add(body);
    if (!cache.busDet) { var m = merger(); [-2.9, 2.7].forEach(function (z) { [-1, 1].forEach(function (s) { m.wheel(s * (W / 2 - .2), .5, z, .5, .3, '#c3c7cc'); }); });
      m.box(W - .3, .32, 3.2, 0, 3.25, 1.2, '#cfd3d6'); m.box(W - .6, .12, 1.4, 0, 3.15, -3.4, '#cfd3d6');   // the air-conditioning housing and a hatch on the roof
      m.box(W + .02, .26, .2, 0, .42, -L / 2 - .02, '#2a2e34'); m.box(W + .02, .26, .2, 0, .42, L / 2 + .02, '#2a2e34');   // bumpers
      [-1, 1].forEach(function (s) { m.box(.08, .5, .08, s * (W / 2 + .2), 2.4, -L / 2 + .15, '#22262b'); m.box(.12, .35, .1, s * (W / 2 + .26), 2.2, -L / 2 + .05, '#22262b'); });   // the mirrors on their arms
      cache.busDet = m.geo(); }
    grp.add(new THR.Mesh(cache.busDet, mats.det || (mats.det = new THR.MeshLambertMaterial({ vertexColors: true }))));
    grp.add(MT.contactShadow(W, L)); grp.traverse(function (o) { if (o.isMesh) o.castShadow = true; }); grp.add(MT.headBeam(W, L, .75, 1.25)); return grp;
  }
  /* the one-ton truck seen on every Korean street (the Porter class: 5.1 x 1.74 m, a cab over the front wheels and a
     drop-side bed), blue or white */
  function truckModel(col) {
    var key = 'trk' + col, grp = new THR.Group(), W = TRK.W, L = TRK.L, P = 20;
    if (!mats[key]) {
      var side = MT.canvas(Math.round(1.7 * P), Math.round(1.55 * P)), x = side.x, Y = function (y) { return Math.round((1.97 - y) * P); };
      x.fillStyle = col; x.fillRect(0, 0, side.c.width, side.c.height); x.fillStyle = MT.shade(col, .15); x.fillRect(0, 0, side.c.width, 2);
      x.fillStyle = '#1c2229'; x.fillRect(2, Y(1.85), side.c.width - 12, Y(1.3) - Y(1.85)); x.fillStyle = '#6d90a8'; x.fillRect(3, Y(1.83), side.c.width - 14, 4);
      x.fillStyle = MT.shade(col, -.35); x.fillRect(side.c.width - 9, Y(1.85), 1, Y(.55) - Y(1.85)); x.fillRect(1, Y(1.25), side.c.width - 10, 1); x.fillStyle = '#121418'; x.beginPath(); x.arc(Math.round(.7 * P), Y(.42), .38 * P, Math.PI, 0); x.fill(); x.fillRect(Math.round(.32 * P), Y(.42), Math.round(.76 * P), side.c.height);
      x.fillStyle = MT.shade(col, .3); x.fillRect(Math.round(.25 * P), Y(1.12), 4, 1);
      var front = MT.canvas(Math.round(W * P), Math.round(1.55 * P)), f = front.x; f.fillStyle = col; f.fillRect(0, 0, front.c.width, front.c.height);
      f.fillStyle = '#1c2229'; f.fillRect(2, Y(1.88), front.c.width - 4, Y(1.25) - Y(1.88)); f.fillStyle = '#6d90a8'; f.fillRect(3, Y(1.86), front.c.width - 6, 5);
      f.fillStyle = '#2a2e34'; f.fillRect(6, Y(.95), front.c.width - 12, 5); f.fillStyle = '#f4f6ff'; f.fillRect(2, Y(.8), 6, 3); f.fillRect(front.c.width - 8, Y(.8), 6, 3); f.fillStyle = '#e8e8e4'; f.fillRect(Math.round(front.c.width / 2) - 5, Y(.62), 10, 3);
      var cm = new THR.MeshLambertMaterial({ map: tex(side.c) }), top = new THR.MeshLambertMaterial({ color: new THR.Color(MT.shade(col, .1)) });
      mats[key] = [cm, cm, top, top, top, new THR.MeshLambertMaterial({ map: tex(front.c) })]; }
    var cab = new THR.Mesh(new THR.BoxGeometry(W, 1.55, 1.7).translate(0, 1.19, -L / 2 + .85), mats[key]); grp.add(cab);
    var dk = 'trkD' + col; if (!cache[dk]) { var m = merger();
      m.wheel(-(W / 2 - .2), .32, -L / 2 + .7, .32, .22); m.wheel(W / 2 - .2, .32, -L / 2 + .7, .32, .22); m.wheel(-(W / 2 - .22), .32, 1.25, .32, .3); m.wheel(W / 2 - .22, .32, 1.25, .32, .3);
      m.box(W, .14, 3.3, 0, .78, .85, '#3a3e44'); m.box(W - .2, .3, 3.2, 0, .55, .85, '#1d2025');   // the bed floor and the frame
      [-1, 1].forEach(function (s) { m.box(.05, .42, 3.3, s * (W / 2 - .025), 1.06, .85, '#b9bcc0'); m.box(.06, .05, 3.3, s * (W / 2 - .03), 1.28, .85, '#8e9298'); });   // drop sides
      m.box(W, .42, .05, 0, 1.06, L / 2 - .02, '#b9bcc0'); m.box(W, .55, .06, 0, 1.15, -L / 2 + 1.73, '#8e9298');   // tailgate, headboard
      m.box(.9, .5, .7, -.3, 1.1, .2, '#c9a46e'); m.box(.7, .4, .6, .35, 1.05, 1.1, '#c9a46e'); m.box(.6, .3, .6, -.25, 1.5, .2, '#d8b47c');   // boxes on the bed
      m.box(W - .1, .2, .08, 0, .45, -L / 2 - .02, '#2a2e34'); m.box(.3, .1, .04, -(W / 2 - .25), .9, L / 2 + .01, '#e8342c'); m.box(.3, .1, .04, W / 2 - .25, .9, L / 2 + .01, '#e8342c');
      [-1, 1].forEach(function (s) { m.box(.06, .3, .12, s * (W / 2 + .12), 1.6, -L / 2 + .3, '#22262b'); });
      cache[dk] = m.geo(); }
    grp.add(new THR.Mesh(cache[dk], mats.det || (mats.det = new THR.MeshLambertMaterial({ vertexColors: true }))));
    grp.add(MT.contactShadow(W, L)); grp.traverse(function (o) { if (o.isMesh) o.castShadow = true; }); grp.add(MT.headBeam(W, L, .8, .9)); return grp;
  }

  var LOOK = { taxi: { body: '#e8762c' }, otaxi: { body: '#eceae4', stripe: '#f0c419' } };   /* no lettering on the doors: one picture serves both sides, so words would read backwards on one */
  /* kind: taxi, car, bus, truck; body (cars only): sedan, suv, small */
  /* kind: taxi, car, bus, truck; body (cars only): sedan, suv, small, ev. opt (the player's taxi, from the garage):
     { body, color, stripe, lamp: 'std' | 'led', wheel: 'steel' | 'alloy' | 'black', tint: bool } */
  MT.carModel = function (kind, col, bodyType, opt) {
    if (kind === 'bus') return busModel(col); if (kind === 'truck') return truckModel(col === '#2f5fae' ? col : '#e9ebec');
    opt = opt || {}; var name = kind === 'taxi' ? (TYPES[opt.body] ? opt.body : 'sedan') : TYPES[bodyType] ? bodyType : 'sedan', T = TYPES[name];
    var look = kind === 'taxi' && opt.color ? { body: opt.color, stripe: opt.stripe } : kind === 'taxi' && col !== '#d9dde0' ? LOOK.taxi : kind === 'taxi' ? LOOK.otaxi : { body: col };
    var key = name + kind + look.body + (look.stripe || '') + (opt.tint ? 't' : ''), grp = new THR.Group();
    if (!mats[key]) { bodyGeo(name); mats[key] = [new THR.MeshLambertMaterial({ map: tex(sidePaint(T, look.body, look.stripe, opt.tint)) }), new THR.MeshLambertMaterial({ map: tex(topPaint(T, look.body)) })]; }
    var body = new THR.Mesh(cache['body' + name], mats[key]); grp.add(body);
    // everything but the body in one mesh (wheels, light bars, grille, mirrors, plates), coloured per vertex: two draw calls
    // a car, so a street full of them stays cheap on a phone
    var dkey = 'd' + name + look.body + (kind === 'taxi') + (opt.wheel || ''); if (!cache[dkey]) cache[dkey] = detailGeo(name, look.body, kind === 'taxi', opt.wheel);
    var det = new THR.Mesh(cache[dkey], mats.det || (mats.det = new THR.MeshLambertMaterial({ vertexColors: true }))); grp.add(det);
    var box = function (w, h, d, m, x, y, z) { var b = new THR.Mesh(new THR.BoxGeometry(w, h, d), m); b.position.set(x, y, z); grp.add(b); return b; };
    if (kind === 'taxi') {   // the readable plates, the roof lamp and the "빈차" lamp behind the windshield (lit while the taxi is free)
      var hl = T.L / 2, roofY = Math.max.apply(null, T.P.map(function (q) { return q[1]; })), roofZ = 0; T.P.forEach(function (q) { if (q[1] === roofY) roofZ = q[0]; });
      var plate = mats.plate || (mats.plate = new THR.MeshLambertMaterial({ map: plateTex() })); box(.62, .15, .02, plate, 0, .42, -hl - .02); var rp = box(.62, .15, .02, plate, 0, T.rl[0] - .26, hl - .01); rp.rotation.y = Math.PI;
      if (opt.lamp === 'led') { var ll = mats.lampLed || (mats.lampLed = (function () { var t = new THR.MeshBasicMaterial({ map: ledTex() }), w = new THR.MeshBasicMaterial({ color: 0x1d2026 }); return [w, w, w, w, t, t]; })()); box(.95, .11, .16, ll, 0, roofY + .06, roofZ - .2); }   // a slim LED bar
      else { var lamp = mats.lamp || (mats.lamp = (function () { var t = new THR.MeshBasicMaterial({ map: lampTex() }), w = new THR.MeshBasicMaterial({ color: 0xf2eee0 }); return [w, w, w, w, t, t]; })()); box(.62, .2, .26, lamp, 0, roofY + .11, roofZ - .2); }   /* the word on the front and back only */
      var gz = T.G[0][0] + .05, gy = T.G[0][1] + .08; var fh = mats.forHire || (mats.forHire = new THR.MeshBasicMaterial({ map: forHireTex() })); grp.userData.forHire = box(.32, .12, .02, fh, .45, gy, gz); grp.userData.forHire.rotation.x = -.55;
    }
    grp.traverse(function (o) { if (o.isMesh) o.castShadow = true; });
    grp.add(MT.contactShadow(T.W, T.L)); grp.add(MT.headBeam(T.W, T.L, T.fl[0], T.rl[0]));
    return grp;
  };
  MT.carSize = function (kind, bodyType) { return kind === 'bus' ? { L: BUS.L, W: BUS.W } : kind === 'truck' ? { L: TRK.L, W: TRK.W } : TYPES[bodyType] || TYPES.sedan; };
  MT.carDims = { L: TYPES.sedan.L, W: TYPES.sedan.W };
  /* Lights at night, after how real dipped beams fall in right-hand traffic: the two lamps' pools overlap, brightest a few
     metres ahead; on the oncoming (left) side the light stops at a short, straight cut-off so as not to dazzle, on the kerb
     (right) side it reaches much further, rising at about 15 degrees (HELLA's notes on light distribution; the UK type-
     approval guide's "kick-up"). Other cars draw this as a pool on the road (no real light: dozens would be too much for a
     phone); the player's taxi has real spotlights (world3d). Lamps glow and, seen from in front, flare; tail lamps glow red.
     All materials are shared and faded in at dusk by world3d. */
  MT.beamMat = null; MT.glareMat = null; MT.tailMat = null;
  function beamTex() {
    var W = 64, H = 128, c = MT.canvas(W, H), x = c.x, img = x.createImageData(W, H);   // across: 9 m (car's right on the right); along: 30 m ahead (row 0 = far)
    for (var y = 0; y < H; y++) for (var i = 0; i < W; i++) {
      var f = 1 - (y + .5) / H, xn = (i + .5) / W * 2 - 1, reach = .78 - .18 * xn * xn;   // forward 0..1; the same both sides (a real dipped beam's longer kerb side read as lopsided on screen)
      var spread = .18 + f * 1.1, lob = Math.exp(-Math.pow((xn + .16) / spread, 2) * 1.4) + Math.exp(-Math.pow((xn - .16) / spread, 2) * 1.4), near = Math.min(1, f / .07);
      var fall = f > reach ? 0 : Math.pow(1 - f / reach, .9) * (f < .1 ? .55 + 4.5 * f : 1), edge = f > reach - .04 ? (reach - f) / .04 : 1;   // a crisp cut-off line
      var a = Math.min(1, lob * .55 * fall * near * Math.max(0, edge)), o = (y * W + i) * 4; img.data[o] = img.data[o + 1] = img.data[o + 2] = Math.round(a * 255); img.data[o + 3] = 255; }
    x.putImageData(img, 0, 0); var t = new THR.CanvasTexture(c.c); t.magFilter = t.minFilter = THR.LinearFilter; t.generateMipmaps = false; return t;
  }
  function flareTex(two) {   // a hot core in a soft halo, once or twice side by side
    var W = two ? 64 : 32, H = 32, c = MT.canvas(W, H), x = c.x, img = x.createImageData(W, H), cs = two ? [[11, 16], [53, 16]] : [[16, 16]];
    for (var y = 0; y < H; y++) for (var i = 0; i < W; i++) { var a = 0; cs.forEach(function (q) { var d = Math.hypot(i + .5 - q[0], (y + .5 - q[1]) * 1.6); a += d < 2.5 ? 1 : Math.exp(-d * d / 60) * .75; }); a = Math.min(1, a); var o = (y * W + i) * 4; img.data[o] = img.data[o + 1] = img.data[o + 2] = Math.round(a * 255); img.data[o + 3] = 255; }
    x.putImageData(img, 0, 0); var t = new THR.CanvasTexture(c.c); t.magFilter = t.minFilter = THR.LinearFilter; t.generateMipmaps = false; return t;
  }
  function lightMats() {
    if (MT.beamMat) return; var add = function (map, col) { return new THR.MeshBasicMaterial({ map: map, color: col, transparent: true, opacity: 0, blending: THR.AdditiveBlending, depthWrite: false }); };
    MT.beamMat = add(beamTex(), 0xfff4e0); MT.beamMat.polygonOffset = true; MT.beamMat.polygonOffsetFactor = -3; MT.glareMat = add(flareTex(true), 0xfff8ec); MT.tailMat = add(flareTex(true), 0xff2a1a);
  }
  /* w, l: the car's width and length; fy, ry: the heights of its head and tail lamps */
  MT.headBeam = function (w, l, fy, ry) {
    lightMats(); var g = new THR.Group(); g.userData.lights = true;
    var bg = new THR.PlaneGeometry(9, 30); bg.rotateX(-Math.PI / 2); bg.translate(0, .06, -l / 2 - 15 + .2); var beam = new THR.Mesh(bg, MT.beamMat); beam.renderOrder = 2; g.add(beam); g.userData.beam = beam;
    var fg = new THR.PlaneGeometry(w + 1.4, 1.1); fg.rotateY(Math.PI); fg.translate(0, fy || .7, -l / 2 - .06); var fl = new THR.Mesh(fg, MT.glareMat); fl.renderOrder = 3; g.add(fl);   // facing forward
    var rg = new THR.PlaneGeometry(w + .9, .8); rg.translate(0, ry || .85, l / 2 + .06); var tl = new THR.Mesh(rg, MT.tailMat); tl.renderOrder = 3; g.add(tl); g.userData.tail = tl;
    return g;
  };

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
