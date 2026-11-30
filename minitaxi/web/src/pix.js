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
/* text in the Galmuri pixel font at its native 12 px (24 px for big text): drawn once, then every pixel made either fully
   inked or empty, so letters stay crisp at any scale. px asks for a size: up to 13 -> 12 px, larger -> 24 px. */
MT.pixText = function (txt, px, color, bold) {
  var key = txt + '|' + px + '|' + color; if (textCache[key]) return textCache[key];
  var sz = px > 13 ? 24 : 12, font = sz + 'px "Galmuri11", "Noto Sans KR", sans-serif';
  var m = MT.canvas(8, 8); m.x.font = font; var w = Math.ceil(m.x.measureText(txt).width) + 2, h = sz + 2;
  var out = MT.canvas(w, h); out.x.font = font; out.x.fillStyle = '#fff'; out.x.textBaseline = 'top'; out.x.fillText(txt, 1, 1);
  var img = out.x.getImageData(0, 0, w, h), d = img.data, n = parseInt(color.slice(1), 16);
  for (var i = 0; i < d.length; i += 4) { if (d[i + 3] > 110) { d[i] = n >> 16; d[i + 1] = (n >> 8) & 255; d[i + 2] = n & 255; d[i + 3] = 255; } else d[i + 3] = 0; }
  out.x.putImageData(img, 0, 0); textCache[key] = out.c; return out.c;
};

MT.won = function (v) { return Math.round(v).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '원'; };
MT.clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };
