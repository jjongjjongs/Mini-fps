// icon.js — draws the launcher icon in pixels (a 54 x 54 grid, each cell 2 dp of the 108 dp adaptive icon) and writes
// the Android files: an adaptive icon (background + foreground, mipmap-anydpi-v26) and full icons for older phones.
//   node minitaxi/web/tools/icon.js [preview.png]     (needs Playwright's Chromium; run from anywhere)
// The taxi faces you at night, roof lamp lit, headlights on, on a wet road under a city skyline. The taxi stays inside the
// 66 dp safe circle so no launcher's mask cuts it.
const { chromium } = require('playwright'); const fs = require('fs'), path = require('path');
const RES = path.resolve(__dirname, '../../src/main/res');
(async () => {
  const b = await chromium.launch(), pg = await b.newPage();
  const out = await pg.evaluate(() => {
    const N = 54, mk = () => { const c = document.createElement('canvas'); c.width = c.height = N; return c; };
    // ---- background: night sky, skyline with lit windows, wet road ----
    const bg = mk(), x = bg.getContext('2d'), px = (c, X, Y, w, h) => { x.fillStyle = c; x.fillRect(X, Y, w || 1, h || 1); };
    const sky = ['#141a33', '#18203d', '#1d2547', '#232a50', '#2b2f58', '#36345e', '#433a63', '#523f66'];
    for (let y = 0; y < 34; y++) px(sky[Math.min(7, Math.floor(y / 4.3))], 0, y, N, 1);
    [[6, 4], [15, 9], [44, 5], [49, 12], [31, 3], [23, 6], [39, 10]].forEach(([X, Y]) => px('#cfd8ff', X, Y));
    px('#f4ecc8', 43, 7, 3, 3); px('#f4ecc8', 42, 8, 1, 1); px('#2b2f58', 45, 7, 1, 1);   // a crescent moon
    const towers = [[0, 22, 7], [6, 17, 6], [12, 24, 5], [17, 13, 7], [24, 20, 5], [29, 15, 8], [37, 21, 5], [42, 18, 7], [49, 24, 5]];
    towers.forEach(([X, top, w], k) => { px(k % 2 ? '#1a1f36' : '#20263f', X, top, w, 34 - top);
      for (let yy = top + 2; yy < 32; yy += 3) for (let xx = X + 1; xx < X + w - 1; xx += 2) if (((xx * 7 + yy * 13 + k) % 5) < 2) px(((xx + yy) % 3) ? '#f2c96a' : '#ffe9a8', xx, yy); });
    px('#2c3444', 0, 34, N, 20);   // the road
    for (let y = 34; y < N; y++) px(y % 2 ? '#2a3240' : '#2e3646', 0, y, N, 1);
    px('#e8c547', 26, 35, 1, 3); px('#e8c547', 27, 35, 1, 3); px('#e8c547', 26, 47, 1, 7); px('#e8c547', 27, 47, 1, 7);   // the centre line, under the taxi
    for (let k = 0; k < 6; k++) px('#3a4458', 3 + k * 9, 52, 4, 1);
    // ---- foreground: the taxi from the front ----
    const fg = mk(), f = fg.getContext('2d'), q = (c, X, Y, w, h) => { f.fillStyle = c; f.fillRect(X, Y, w || 1, h || 1); };
    const O = '#14161c', B = '#e8762c', BL = '#f59a4c', BD = '#b8551c', G = '#1e2a36', GL = '#5a86a8';
    // light on the wet road under and ahead of the taxi
    for (let y = 44; y < 53; y++) { const s = (y - 44) * .7; f.fillStyle = 'rgba(255,236,170,' + (0.26 - (y - 44) * .025) + ')'; f.fillRect(Math.round(14 - s), y, Math.round(8 + s), 1); f.fillRect(33, y, Math.round(8 + s), 1); }
    // roof lamp: TAXI in 3 x 5 letters, one column apart
    const L = { T: ['111', '010', '010', '010', '010'], A: ['010', '101', '111', '101', '101'], X: ['101', '101', '010', '101', '101'], I: ['111', '010', '010', '010', '111'] };
    q(O, 19, 12, 17, 9); q('#f7f3e6', 20, 13, 15, 6); q('#e8b030', 20, 19, 15, 1);
    'TAXI'.split('').forEach((ch, i) => L[ch].forEach((row, r) => row.split('').forEach((v, c) => { if (v === '1') q('#d23a2a', 20 + i * 4 + c, 13 + r); })));
    // roof and windscreen
    q(O, 16, 21, 22, 1); q(O, 14, 22, 26, 7); q(B, 17, 21, 20, 1); q(B, 15, 22, 24, 1);
    q(G, 15, 23, 24, 5); q(GL, 16, 23, 7, 1); q(GL, 16, 24, 4, 1); q('#2c3e50', 15, 27, 24, 1);   // glass with a glint of sky, the dash
    q('#ff3a2a', 31, 25, 4, 2); q('#ffd0c8', 32, 25, 2, 1);   // the red 빈차 lamp
    // body: bonnet, light bar, headlights, grille, plate, bumper, tyres, mirrors
    q(O, 11, 29, 32, 12); q(BL, 12, 29, 30, 1); q(B, 12, 30, 30, 3); q(BD, 12, 33, 30, 1); q(B, 12, 34, 30, 4); q(BD, 12, 38, 30, 2);
    q('#fff8de', 12, 31, 7, 3); q('#ffffff', 13, 32, 4, 1); q('#fff8de', 35, 31, 7, 3); q('#ffffff', 37, 32, 4, 1);
    q('#ffe7a0', 19, 31, 16, 1);
    q('#22262c', 19, 34, 16, 3); for (let k = 0; k < 4; k++) q('#3a4048', 20 + k * 4, 35, 2, 1);
    q(O, 22, 37, 10, 4); q('#e8c21e', 23, 38, 8, 2); q('#1a1a1a', 24, 38, 2, 1); q('#1a1a1a', 27, 38, 3, 1);
    q(O, 10, 41, 34, 1); q('#2a2e34', 11, 40, 32, 1);
    q(O, 13, 41, 5, 4); q(O, 36, 41, 5, 4); q('#30343c', 14, 41, 3, 3); q('#30343c', 37, 41, 3, 3);
    q(O, 9, 28, 3, 3); q(BD, 10, 29, 1, 1); q(O, 42, 28, 3, 3); q(BD, 43, 29, 1, 1);
    // glow round the lit lamps
    [[15, 32, 1], [38, 32, 1], [27, 16, .5]].forEach(([X, Y, k]) => { for (let r = 5; r > 0; r--) { f.fillStyle = 'rgba(255,240,190,' + (.05 * k) + ')'; f.beginPath(); f.arc(X, Y, r * 1.3, 0, 7); f.fill(); } });
    // keep only hard pixels: alpha either full or a few fixed levels
    const fd = f.getImageData(0, 0, N, N); for (let i = 3; i < fd.data.length; i += 4) { const a = fd.data[i]; fd.data[i] = a > 230 ? 255 : Math.round(a / 64) * 64; } f.putImageData(fd, 0, 0);
    const scale = (src, s, crop) => { const c = document.createElement('canvas'), o = crop ? (N - crop) / 2 : 0, n = crop || N; c.width = c.height = Math.round(n * s); const g = c.getContext('2d'); g.imageSmoothingEnabled = false; g.drawImage(src, o, o, n, n, 0, 0, c.width, c.height); return c.toDataURL('image/png').split(',')[1]; };
    const both = mk(), bx = both.getContext('2d'); bx.drawImage(bg, 0, 0); bx.drawImage(fg, 0, 0);
    const R = {}; [['mdpi', 2], ['hdpi', 3], ['xhdpi', 4], ['xxhdpi', 6], ['xxxhdpi', 8]].forEach(([d, s]) => { R[d] = { bg: scale(bg, s), fg: scale(fg, s), full: scale(both, s * 48 / 72, 36) }; });
    // a preview: the icon in a circle and a rounded square, as launchers mask it
    const pv = document.createElement('canvas'); pv.width = 900; pv.height = 460; const p = pv.getContext('2d'); p.fillStyle = '#e9edf2'; p.fillRect(0, 0, 900, 460); p.imageSmoothingEnabled = false;
    [[30, 30, 'circle'], [470, 30, 'squircle']].forEach(([X, Y, m]) => { p.save(); p.beginPath(); if (m === 'circle') p.arc(X + 200, Y + 200, 200, 0, 7); else p.roundRect(X, Y, 400, 400, 90); p.clip(); p.drawImage(both, 9, 9, 36, 36, X, Y, 400, 400); p.restore(); });
    R.preview = pv.toDataURL('image/png').split(',')[1]; return R;
  });
  for (const d of ['mdpi', 'hdpi', 'xhdpi', 'xxhdpi', 'xxxhdpi']) { const dir = path.join(RES, 'mipmap-' + d); fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'ic_launcher_background.png'), Buffer.from(out[d].bg, 'base64')); fs.writeFileSync(path.join(dir, 'ic_launcher_foreground.png'), Buffer.from(out[d].fg, 'base64')); fs.writeFileSync(path.join(dir, 'ic_launcher.png'), Buffer.from(out[d].full, 'base64')); }
  const any = path.join(RES, 'mipmap-anydpi-v26'); fs.mkdirSync(any, { recursive: true });
  fs.writeFileSync(path.join(any, 'ic_launcher.xml'), '<?xml version="1.0" encoding="utf-8"?>\n<!-- drawn by minitaxi/web/tools/icon.js -->\n<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">\n    <background android:drawable="@mipmap/ic_launcher_background" />\n    <foreground android:drawable="@mipmap/ic_launcher_foreground" />\n</adaptive-icon>\n');
  if (process.argv[2]) fs.writeFileSync(process.argv[2], Buffer.from(out.preview, 'base64'));
  await b.close(); console.log('icons written to', RES);
})();
