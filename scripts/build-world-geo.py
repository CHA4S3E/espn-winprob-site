# Builds docs/cinematics/world-geo.json: the map shapes for the kickoff roll-call
# dioramas (scripts/render-cinematics.js --rollcall, docs/desk-world.js).
#
#   branford:  the town of Branford, CT and its neighbors (Census ZIP-code
#              shapes, which follow the real shoreline), plus a "shallows"
#              band just off the coast.
#   northeast: land around New England / New York / Pennsylvania (Natural
#              Earth 1:10m) and the outlines of those states (US Atlas).
#
# Public map data only, fetched from cdn.jsdelivr.net. Run when the shapes
# need rebuilding (rarely):  pip install shapely && python3 scripts/build-world-geo.py
import json, os, urllib.request
from shapely.geometry import shape, box, Polygon, MultiPolygon, mapping
from shapely.ops import unary_union

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'docs', 'cinematics', 'world-geo.json')
SRC = {
    'zip': 'https://cdn.jsdelivr.net/gh/OpenDataDE/State-zip-code-GeoJSON@master/ct_connecticut_zip_codes_geo.min.json',
    'land': 'https://cdn.jsdelivr.net/npm/world-atlas@2.0.2/land-10m.json',
    'states': 'https://cdn.jsdelivr.net/npm/us-atlas@3.0.1/states-10m.json',
}
def fetch(url):
    with urllib.request.urlopen(url) as r:
        return json.load(r)

# ---- TopoJSON -> shapely (enough of the format for these two files)
def topo_geoms(topo, obj):
    sx, sy = topo['transform']['scale']; tx, ty = topo['transform']['translate']
    arcs = []
    for arc in topo['arcs']:
        x = y = 0; pts = []
        for dx, dy in arc:
            x += dx; y += dy; pts.append((x * sx + tx, y * sy + ty))
        arcs.append(pts)
    def ring(idx):
        pts = []
        for i in idx:
            a = arcs[i] if i >= 0 else arcs[~i][::-1]
            pts.extend(a if not pts else a[1:])
        return pts
    out = []
    for g in topo['objects'][obj]['geometries']:
        polys = g['arcs'] if g['type'] == 'MultiPolygon' else [g['arcs']] if g['type'] == 'Polygon' else []
        ps = [Polygon(ring(p[0]), [ring(h) for h in p[1:]]) for p in polys]
        out.append((g.get('id'), unary_union([p.buffer(0) for p in ps])))
    return out

def rings(geom, digits):
    """Outer rings (and holes) as [[lon, lat], ...] lists, rounded."""
    polys = [geom] if isinstance(geom, Polygon) else list(getattr(geom, 'geoms', []))
    out = []
    for p in polys:
        if p.is_empty or p.area <= 0: continue
        out.append([[[round(x, digits), round(y, digits)] for x, y in p.exterior.coords]] + [[[round(x, digits), round(y, digits)] for x, y in h.coords] for h in p.interiors])
    return out

# ---- Branford and neighbors
z = fetch(SRC['zip'])
BR_BOX = box(-72.96, 41.225, -72.64, 41.37)
zips = {}
for f in z['features']:
    code = f['properties']['ZCTA5CE10']
    g = shape(f['geometry']).buffer(0)
    if g.intersects(BR_BOX): zips[code] = g.intersection(BR_BOX)
branford = zips.pop('06405')
others = unary_union(list(zips.values()))
land = unary_union([branford, others])
shallows = land.buffer(0.0028).difference(land).intersection(BR_BOX)
tol = 0.00018
branford_geo = {
    'box': [-72.96, 41.225, -72.64, 41.37],
    'town': rings(branford.simplify(tol), 5),
    'neighbors': rings(others.simplify(tol), 5),
    'shallows': rings(shallows.simplify(tol * 2), 5),
}

# ---- Northeast
NE_BOX = box(-81.5, 38.6, -66.2, 47.9)
landg = unary_union([g for _, g in topo_geoms(fetch(SRC['land']), 'land')]).intersection(NE_BOX)
FOCUS = {'09': 'CT', '44': 'RI', '25': 'MA', '50': 'VT', '33': 'NH', '23': 'ME', '36': 'NY', '42': 'PA', '34': 'NJ'}
states = {}
for sid, g in topo_geoms(fetch(SRC['states']), 'states'):
    if sid in FOCUS: states[FOCUS[sid]] = g.intersection(NE_BOX)
northeast_geo = {
    'box': [-81.5, 38.6, -66.2, 47.9],
    'land': rings(landg.simplify(0.012), 3),
    'states': {k: rings(v.simplify(0.008), 3) for k, v in states.items()},
}

json.dump({'branford': branford_geo, 'northeast': northeast_geo}, open(OUT, 'w'), separators=(',', ':'))
print('wrote', OUT, os.path.getsize(OUT) // 1024, 'KB')
