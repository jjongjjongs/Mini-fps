// The raised roads of the whole country, measured: wherever two roads (or a road and a railway) cross one over the
// other, the gap between them, as the game raises them. The game's own code does the raising (real.js, from
// "var NH = {}, LVH" to the height of a road along it), run here (from "the lie of the land" - the land, then the raising - to the height of a road along it) on 3 x 3 km of the raw tiles round each 1 km tile that
// has a bridge or a raised layer; only the crossings in the middle tile are counted (the 1 km round it stands in for
// the game's region, which is 2 x 2 km wherever the taxi is).
//
//   node minitaxi/web/tools/elevcheck.js <raw tiles dir (seoul_tiles.py's, with index.json)> [out.json] [--from X,Y --to X,Y]
//
// A gap under 5.9 m (4.5 m of headroom - 도로의 구조·시설 기준에 관한 규칙 제18조 - under a deck 1.4 m deep) is listed.
// Railways: a viaduct stands 9 m up as the game draws it (over a river, 0.9 m; over a raised road as high as it must),
// track on the ground 0.3 m.
'use strict';
const fs = require('fs'), path = require('path');
const args = process.argv.slice(2), tdir = args[0], out = args[1] && !args[1].startsWith('--') ? args[1] : null;
const opt = k => { const i = args.indexOf(k); return i >= 0 ? args[i + 1].split(',').map(Number) : null; };
const FROM = opt('--from'), TO = opt('--to');
const IX = JSON.parse(fs.readFileSync(path.join(tdir, 'index.json'))), T = IX.T || 1000;
const src = fs.readFileSync(path.join(__dirname, '..', 'real', 'real.js'), 'utf8');
const a0 = src.indexOf('  /* the lie of the land (region.js D.ter'), a1 = src.indexOf('\n  /* the height of a road along it');
if (a0 < 0 || a1 < 0) throw new Error('real.js: the raising code was not found');
const raise = new Function('D', 'P', 'adj', 'sigSet', 'RR', 'len2', src.slice(a0, a1) + '\n  return { NH: NH, LVH: LVH, RAILN: RAILN, BASE: BASE };');
const len2 = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
const CLR = 5.9;

// the tiles: kept a while (a window reads nine)
const cache = new Map();
function tile(x, y) { const k = x + '_' + y; if (cache.has(k)) { const v = cache.get(k); cache.delete(k); cache.set(k, v); return v; }
  const f = path.join(tdir, k + '.json'); let v = null;
  if (fs.existsSync(f)) { const d = JSON.parse(fs.readFileSync(f, 'utf8')); v = { nodes: d.nodes || {}, ways: d.ways || [], sig: d.sig || [], rails: d.rails || [], z: d.z || null }; }
  cache.set(k, v); if (cache.size > 400) cache.delete(cache.keys().next().value); return v; }

// which tiles have something raised
const list = IX.tiles.map(t => [t[0], t[1]]).filter(([x, y]) => (!FROM || (x >= FROM[0] && y >= FROM[1])) && (!TO || (x <= TO[0] && y <= TO[1])));
list.sort((a, b) => a[1] - b[1] || a[0] - b[0]);
const hot = [];
let n0 = 0; for (const [x, y] of list) { const t = tile(x, y); if (++n0 % 10000 === 0) process.stderr.write('scan ' + n0 + '/' + list.length + '\n');
  if (t && (t.ways.some(w => !w.tn && (w.br || (w.ly || 0) > 0)) || t.rails.some(r => r.br))) hot.push([x, y]); }
process.stderr.write('tiles with a bridge or a layer: ' + hot.length + '\n');

const found = [], stat = { windows: 0, crossings: 0, railCrossings: 0 };
const I2 = (p, q, a, b) => { const d1x = q[0] - p[0], d1y = q[1] - p[1], d2x = b[0] - a[0], d2y = b[1] - a[1], den = d1x * d2y - d1y * d2x; if (Math.abs(den) < 1e-9) return null; const t = ((a[0] - p[0]) * d2y - (a[1] - p[1]) * d2x) / den, u = ((a[0] - p[0]) * d1y - (a[1] - p[1]) * d1x) / den; return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? [t, u] : null; };
let nw = 0;
for (const [cx, cy] of hot) {
  if (++nw % 500 === 0) process.stderr.write('window ' + nw + '/' + hot.length + ', found ' + found.length + '\n');
  // the region: 3 x 3 tiles, whole ways cut to it, as region.js does
  const X0 = (cx - 1) * T, Y0 = (cy - 1) * T, W = 3 * T, nodes = {}, ways = {}, rails = {}, sigs = {};
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const t = tile(cx + i, cy + j); if (!t) continue; Object.assign(nodes, t.nodes);
    t.ways.forEach(w => { if (w.of == null) { ways[w.id] = w; return; } let W2 = ways[w.id]; if (!W2 || (W2.of == null && !W2.part)) { W2 = ways[w.id] = Object.assign({}, w, { n: [], part: 1 }); } for (let k = 0; k < w.n.length; k++) W2.n[w.of + k] = w.n[k]; });
    t.rails.forEach(r => { rails[r.id] = r; }); t.sig.forEach(s => { sigs[s] = 1; }); }
  const P = [], idx = {}, inside = p => p[0] >= X0 - 2 && p[0] <= X0 + W + 2 && p[1] >= Y0 - 2 && p[1] <= Y0 + W + 2, ix = id => { if (idx[id] == null) { idx[id] = P.length; P.push([nodes[id][0] - X0, nodes[id][1] - Y0]); } return idx[id]; };
  const D = { roads: [], rails: [], sig: [] };
  { const ST = 50, TN = Math.round(T / ST), TG = 3 * TN + 1, TZ = new Float32Array(TG * TG); let any = 0;   // the land, as region.js puts it together
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const t = tile(cx + i, cy + j); if (!t || !t.z) continue; any = 1; const z = t.z, n = z[0]; let v = z[1];
      for (let k = 0; k < n * n; k++) { if (k) v += z[k + 1]; const gx = (i + 1) * TN + k % n, gy = (j + 1) * TN + Math.floor(k / n); TZ[gy * TG + gx] = v / 10; } }
    if (any) D.ter = { st: ST, n: TG, z: TZ }; }
  Object.keys(ways).forEach(id => { const w = ways[id]; let run = []; const nn = []; for (let k = 0; k < w.n.length; k++) nn.push(w.n[k] == null ? null : w.n[k]); nn.push(null);
    nn.forEach(r => { if (r != null && nodes[r] && inside(nodes[r])) { run.push(r); return; } if (run.length > 1) D.roads.push({ id: w.id, k: w.k, nm: w.nm, br: w.br, tn: w.tn, ly: w.ly || 0, n: run.map(ix) }); run = []; }); });
  Object.keys(rails).forEach(id => { const r = rails[id]; let run = []; r.p.concat([null]).forEach(p => { if (p && inside(p)) { run.push([p[0] - X0, p[1] - Y0]); return; } if (run.length > 1) D.rails.push({ k: r.k, br: r.br, nm: r.nm, p: run }); run = []; }); });
  Object.keys(sigs).forEach(s => { if (idx[s] != null) D.sig.push(idx[s]); });
  const adj = {}; D.roads.forEach((r, ri) => { if (r.tn) return; for (let i = 0; i < r.n.length - 1; i++) { const a = r.n[i], b = r.n[i + 1]; if (a === b) continue; (adj[a] = adj[a] || []).push({ to: b, r: ri, fw: 1 }); (adj[b] = adj[b] || []).push({ to: a, r: ri, fw: 0 }); } });
  const RR = {}, res = raise(D, P, adj, new Set(D.sig), RR, len2), NH = res.NH, h = n => NH[n] || 0; stat.windows++;
  { let mh = 0, at = null; Object.keys(NH).forEach(n => { const p = P[n]; if (p[0] < T || p[0] >= 2 * T || p[1] < T || p[1] >= 2 * T) return; if (NH[n] > mh) { mh = NH[n]; at = [Math.round(p[0] + X0), Math.round(p[1] + Y0)]; } });
    if (mh > 0) { stat.hist = stat.hist || {}; const b = mh <= 7 ? '<=6.5' : mh <= 14 ? '<=13' : mh <= 20 ? '<=19.5' : mh <= 27 ? '<=26' : '>26'; stat.hist[b] = (stat.hist[b] || 0) + 1; if (mh > 27) (stat.tall = stat.tall || []).push([+mh.toFixed(1), at]); } }
  if (process.env.DBG) { const [qx, qy] = process.env.DBG.split(',').map(Number); D.roads.forEach((r, ri) => { if (r.tn) return; const near = r.n.some((n, i) => i < r.n.length - 1 && Math.hypot(P[n][0] + X0 - qx, P[n][1] + Y0 - qy) < 60);
      if (near) console.error('way', ri, 'acc' + (RR._elev.acc[ri] ? 1 : 0), 'raised' + RR.elevRaised, r.id, r.nm || r.k, 'br' + (r.br ? 1 : 0), 'ly' + r.ly, r.n.map(n => (NH[n] || 0).toFixed(1) + (RR._elev.anc[n] ? 'A' : '') + '@' + Math.round(P[n][0] + X0) + ',' + Math.round(P[n][1] + Y0)).join(' ')); }); }
  // the crossings in the middle tile
  const mx0 = T, mx1 = 2 * T, G = {}, CS = 40, put = (a, b, tag) => { for (let gx = Math.floor(Math.min(a[0], b[0]) / CS); gx <= Math.floor(Math.max(a[0], b[0]) / CS); gx++) for (let gy = Math.floor(Math.min(a[1], b[1]) / CS); gy <= Math.floor(Math.max(a[1], b[1]) / CS); gy++) (G[gx + ',' + gy] = G[gx + ',' + gy] || []).push([a, b, tag]); };
  D.roads.forEach((r, ri) => { if (r.tn) return; for (let i = 0; i < r.n.length - 1; i++) put(P[r.n[i]], P[r.n[i + 1]], { ri, a: r.n[i], b: r.n[i + 1] }); });
  D.rails.forEach((r, k) => { for (let i = 0; i < r.p.length - 1; i++) put(r.p[i], r.p[i + 1], { rail: k }); });
  const seen = new Set();
  Object.keys(G).forEach(key => { const L = G[key]; for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) { const A = L[i], B = L[j], ta = A[2], tb = B[2];
    if (ta.rail != null && tb.rail != null) continue; if (ta.ri != null && tb.ri != null && (ta.ri === tb.ri || ta.a === tb.a || ta.a === tb.b || ta.b === tb.a || ta.b === tb.b)) continue;
    const x = I2(A[0], A[1], B[0], B[1]); if (!x) continue; const cp = [A[0][0] + (A[1][0] - A[0][0]) * x[0], A[0][1] + (A[1][1] - A[0][1]) * x[0]]; if (cp[0] < mx0 || cp[0] >= mx1 || cp[1] < mx0 || cp[1] >= mx1) continue;
    const k2 = Math.round(cp[0] * 10) + ',' + Math.round(cp[1] * 10); if (seen.has(k2)) continue; seen.add(k2);
    const railH = t => { let v = D.rails[t.rail].br ? 9 : .3; res.RAILN.forEach(n => { if (Math.hypot(cp[0] - n[0], cp[1] - n[1]) < 8) v = Math.max(v, n[2]); }); return v; };   // a viaduct raised over a road (real.js RAILN)
    const hOf = (t, tt) => t.rail != null ? railH(t) + RR.TH(cp[0], cp[1]) : (t.a in res.BASE ? res.BASE[t.a] : RR.TH(P[t.a][0], P[t.a][1])) * (1 - tt) + (t.b in res.BASE ? res.BASE[t.b] : RR.TH(P[t.b][0], P[t.b][1])) * tt + h(t.a) + (h(t.b) - h(t.a)) * tt;   // above sea level
    const h1 = hOf(ta, x[0]), h2 = hOf(tb, x[1]), g0 = RR.TH(cp[0], cp[1]), rOf = (t, tt) => t.rail != null ? (D.rails[t.rail].br ? 9 : .3) : h(t.a) + (h(t.b) - h(t.a)) * tt, br = t => t.ri != null && (D.roads[t.ri].br || D.roads[t.ri].ly > 0), r1 = rOf(ta, x[0]), r2 = rOf(tb, x[1]);
    if (ta.rail == null && tb.rail == null && Math.max(r1, r2) < .3 && !br(ta) && !br(tb)) continue;   // two streets on the land crossing (a node OSM left out): not a raised road's   // two streets crossing on the ground: not a raised road's
    const isRail = ta.rail != null || tb.rail != null, road = ta.rail != null ? tb : ta, rr = ta.rail != null ? r2 : r1, rl = ta.rail != null ? r1 : r2; if (isRail && rl < 1 && rr < 1.5 && !br(road)) continue;   // a level crossing (a ramp's foot over track on the ground)   // a level crossing
    if (isRail) stat.railCrossings++; else stat.crossings++;
    const gap = Math.abs(h1 - h2); if (gap >= CLR) return;
    const nm = t => t.rail != null ? 'rail:' + (D.rails[t.rail].nm || D.rails[t.rail].k) + (D.rails[t.rail].br ? '(br)' : '') : (D.roads[t.ri].nm || D.roads[t.ri].k) + '[br' + (D.roads[t.ri].br ? 1 : 0) + ' ly' + D.roads[t.ri].ly + ']';
    found.push({ gap: +gap.toFixed(1), at: [Math.round(cp[0] + X0), Math.round(cp[1] + Y0)], a: nm(ta) + '@' + h1.toFixed(1), b: nm(tb) + '@' + h2.toFixed(1), rail: isRail, svc: !isRail && (D.roads[ta.ri].k === 'service' || D.roads[tb.ri].k === 'service') }); } }); }
found.sort((a, b) => a.gap - b.gap);
const R = Object.assign(stat, { hotTiles: hot.length, under: found.length, roads: found.filter(f => !f.rail).length, withRail: found.filter(f => f.rail).length, list: found });
if (out) fs.writeFileSync(out, JSON.stringify(R)); console.log(JSON.stringify(Object.assign({}, R, { list: found.slice(0, 30) }), null, 1));
