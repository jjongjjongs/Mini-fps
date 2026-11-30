// pix.js — shared helpers: seeded random numbers, small canvases, crisp pixel text, colour shades.
'use strict';
var MT = window.MT = {};

// a small seeded random generator (mulberry32), so the same city comes out every time
MT.rng = function (seed) {
  var a = seed >>> 0;
  var f = function () { a = (a + 0x6D2B79F5) >>> 0; var t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  f.int = function (lo, hi) { return lo + Math.floor(f() * (hi - lo + 1)); };
  f.pick = function (arr) { return arr[Math.floor(f() * arr.length)]; };
  f.chance = function (p) { return f() < p; };
  return f;
};

MT.canvas = function (w, h) { var c = document.createElement('canvas'); c.width = Math.max(1, w | 0); c.height = Math.max(1, h | 0); var x = c.getContext('2d'); x.imageSmoothingEnabled = false; return { c: c, x: x }; };

// '#rrggbb' lighter (k > 0) or darker (k < 0)
MT.shade = function (hex, k) {
  var n = parseInt(hex.slice(1), 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255;
  var f = function (v) { return Math.max(0, Math.min(255, Math.round(k >= 0 ? v + (255 - v) * k : v * (1 + k)))); };
  return '#' + ((1 << 24) | (f(r) << 16) | (f(g) << 8) | f(b)).toString(16).slice(1);
};

// Text drawn at a small size comes out blurry on a low-resolution canvas. It is drawn large, shrunk with no smoothing and
// then every pixel is made either fully on or fully off, so signs read as pixel lettering.
var textCache = {};
MT.pixText = function (txt, px, color, bold) {
  var key = txt + '|' + px + '|' + color + '|' + bold; if (textCache[key]) return textCache[key];
  var S = 4, font = (bold ? 'bold ' : '') + (px * S) + 'px "Apple SD Gothic Neo","Noto Sans KR","Malgun Gothic",sans-serif';
  var m = MT.canvas(8, 8); m.x.font = font; var w = Math.ceil(m.x.measureText(txt).width / S) + 2, h = px + 3;
  var big = MT.canvas(w * S, h * S); big.x.font = font; big.x.fillStyle = '#fff'; big.x.textBaseline = 'middle'; big.x.fillText(txt, S, h * S / 2 + S * .3);
  var out = MT.canvas(w, h), src = big.x.getImageData(0, 0, w * S, h * S).data, img = out.x.createImageData(w, h), n = parseInt(color.slice(1), 16);
  for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) {
    var sum = 0; for (var yy = 0; yy < S; yy++) for (var xx = 0; xx < S; xx++) sum += src[((y * S + yy) * w * S + x * S + xx) * 4 + 3];
    if (sum / (S * S) > 100) { var o = (y * w + x) * 4; img.data[o] = n >> 16; img.data[o + 1] = (n >> 8) & 255; img.data[o + 2] = n & 255; img.data[o + 3] = 255; }
  }
  out.x.putImageData(img, 0, 0); textCache[key] = out.c; return out.c;
};

MT.won = function (v) { return Math.round(v).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '원'; };
MT.clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };
