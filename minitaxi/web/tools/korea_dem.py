#!/usr/bin/env python3
"""The lie of the land for every 1 km tile: heights above sea level on a 50 m grid, from the Copernicus DEM GLO-30
(ESA / DLR: 1 arc-second, about 30 m, free to use with credit - "produced using Copernicus WorldDEM-30 (c) DLR e.V.
2010-2014 and (c) Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA";
the 1 x 1 degree files from copernicus-dem-30m.s3.amazonaws.com).

GLO-30 is a surface model: it has the roofs of buildings and the tops of trees in it, not the ground. They are taken
out with an opening (a minimum, then a maximum, over 5 x 5 pixels: anything under about 150 m across that stands up
from the ground round it - a block of flats, a stand of trees - is cut down to the ground beside it, while hills and
mountains, much wider, keep their shape), then smoothed over 3 x 3 pixels. Over the sea the model gives about 0.

Each tile gets 'z': [n, h0, d1, d2, ...]: n x n points (n = 21: every 50 m, the tile's edges shared with its
neighbours), row by row from the tile's north-west corner (x east, then y south, as the tiles' metres run), in
decimetres - the first as it is, the rest as steps from the one before (the tiles are gzipped, and small steps pack well).

    python3 -I minitaxi/web/tools/korea_dem.py <tiles dir (index.json)> <dir of Copernicus_DSM_COG_10_*.tif>
"""
import sys, os, json, glob, math
import numpy as np, tifffile
tdir, ddir = sys.argv[1], sys.argv[2]
ix = json.load(open(os.path.join(tdir, 'index.json'))); W, N, KX, KY, T = ix['W'], ix['N'], ix['kx'], ix['ky'], ix['T']
STEP = 50; NP = int(round(T / STEP)) + 1

def filt(a, k, fn):   # a k x k sliding minimum/maximum/mean, the edges repeated
    r = k // 2; p = np.pad(a, r, mode='edge'); out = None
    for dy in range(k):
        for dx in range(k):
            s = p[dy:dy + a.shape[0], dx:dx + a.shape[1]]
            out = s.copy() if out is None else fn(out, s)
    return out / (k * k) if fn is np.add else out

dem = {}
for f in sorted(glob.glob(os.path.join(ddir, 'Copernicus_DSM_COG_10_N*_E*_DEM.tif'))):
    b = os.path.basename(f).split('_'); lat0 = int(b[4][1:]); lon0 = int(b[6][1:])   # Copernicus_DSM_COG_10_N37_00_E126_00_DEM.tif
    a = tifffile.imread(f).astype(np.float32); a[~np.isfinite(a)] = 0; a[a < -50] = 0
    o = filt(filt(a, 5, np.minimum), 5, np.maximum); o = filt(o, 3, np.add)   # the opening, then a light smoothing
    dem[(lat0, lon0)] = o; print(f, a.shape, float(a.min()), float(a.max()), '->', float(o.max()), flush=True)

def heights(lon, lat):   # arrays of points -> their heights (bilinear between the pixels' centres)
    out = np.zeros(lon.shape, np.float64); la0 = np.floor(lat).astype(int); lo0 = np.floor(lon).astype(int)
    for key in set(zip(la0.tolist(), lo0.tolist())):
        A = dem.get(key)
        if A is None: continue   # a file the source has none of: open sea
        m = (la0 == key[0]) & (lo0 == key[1]); h, w = A.shape
        fy = (key[0] + 1 - lat[m]) * h - .5; fx = (lon[m] - key[1]) * w - .5
        x0 = np.clip(np.floor(fx).astype(int), 0, w - 2); y0 = np.clip(np.floor(fy).astype(int), 0, h - 2); tx = np.clip(fx - x0, 0, 1); ty = np.clip(fy - y0, 0, 1)
        out[m] = (A[y0, x0] * (1 - tx) + A[y0, x0 + 1] * tx) * (1 - ty) + (A[y0 + 1, x0] * (1 - tx) + A[y0 + 1, x0 + 1] * tx) * ty
    return out
gi, gj = np.meshgrid(np.arange(NP), np.arange(NP))   # i east, j south; row by row
done = 0; hi = (-1e9, None)
for t in ix['tiles']:
    X, Y = t[0], t[1]; fn = os.path.join(tdir, '%d_%d.json' % (X, Y))
    if not os.path.exists(fn): continue
    x = X * T + gi.ravel() * STEP; y = Y * T + gj.ravel() * STEP; hs = heights(W + x / KX, N - y / KY); vals = [int(round(v * 10)) for v in hs.tolist()]
    k = int(np.argmax(hs))
    if hs[k] > hi[0]: hi = (float(hs[k]), (float(x[k]), float(y[k])))
    z = [NP, vals[0]] + [vals[k] - vals[k - 1] for k in range(1, len(vals))]
    d = json.load(open(fn, encoding='utf-8')); d['z'] = z
    open(fn, 'w', encoding='utf-8').write(json.dumps(d, ensure_ascii=False, separators=(',', ':')))
    done += 1
    if done % 10000 == 0: print('tiles', done, flush=True)
print('tiles', done, 'highest', round(hi[0], 1), 'at', hi[1])
