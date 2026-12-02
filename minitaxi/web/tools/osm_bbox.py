#!/usr/bin/env python3
"""A box cut out of a bigger OpenStreetMap file (South Korea's, from geo2day.com), whole: every node in the box, every
way with a node in it (with all its nodes, also those outside), every relation with a member kept (with its members) -
so roads, rivers and boundaries that run out of the box stay whole, as seoul_tiles.py needs them.

    python3 -I minitaxi/web/tools/osm_bbox.py south_korea.pbf out.pbf  W S E N
"""
import sys, osmium
src, out = sys.argv[1], sys.argv[2]; W, S, E, N = map(float, sys.argv[3:7])
inb = lambda loc: loc.valid() and W <= loc.lon <= E and S <= loc.lat <= N
ways, nw, nn, nr = set(), 0, 0, 0
with osmium.BackReferenceWriter(out, ref_src=src, overwrite=True) as wr:
    for o in osmium.FileProcessor(src).with_locations():
        if o.is_node():
            if inb(o.location): wr.add_node(o); nn += 1
        elif o.is_way():
            if any(inb(n.location) for n in o.nodes): wr.add_way(o); ways.add(o.id); nw += 1
        elif o.is_relation():
            if any(m.type == 'w' and m.ref in ways for m in o.members): wr.add_relation(o); nr += 1
print('kept nodes', nn, 'ways', nw, 'relations', nr)
