# Builds docs/cinematics/world-geo.json: the map shapes for the kickoff roll-call
# dioramas (scripts/render-cinematics.js --rollcall, docs/desk-world.js).
#
#   branford:  Branford, CT and its neighbors from the Census Bureau's
#              TIGER/Line town boundaries, minus TIGER "area water" (Long Island
#              Sound, Branford Harbor and River, Lake Saltonstall, ponds) -- so
#              the shoreline, the Thimble Islands and the river are the real ones.
#   northeast: the Northeast states from the Census cartographic boundary
#              file (1:500k, clipped to the shoreline), plus the land around them
#              (Natural Earth 1:10m) so the map doesn't end at a state line.
#
# Public data only. Needs network access to www2.census.gov and cdn.jsdelivr.net:
#   pip install shapely pyshp && python3 scripts/build-world-geo.py
import io, json, os, urllib.request, zipfile, tempfile
import shapefile
from shapely.geometry import shape, box, Polygon
from shapely.ops import unary_union

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'docs', 'cinematics', 'world-geo.json')
TIGER = 'https://www2.census.gov/geo/tiger/TIGER2023/'
CB = 'https://www2.census.gov/geo/tiger/GENZ2023/shp/'
LAND = 'https://cdn.jsdelivr.net/npm/world-atlas@2.0.2/land-10m.json'
TMP = tempfile.mkdtemp()

def shp(url, name):
    with urllib.request.urlopen(url) as r:
        zipfile.ZipFile(io.BytesIO(r.read())).extractall(TMP)
    rd = shapefile.Reader(os.path.join(TMP, name))
    fix = lambda g: g.buffer(0) if g.geom_type in ('Polygon', 'MultiPolygon') else g  # (buffer(0) would erase lines)
    return [(rec.as_dict(), fix(shape(s.__geo_interface__))) for s, rec in zip(rd.shapes(), rd.records())]

def rings(geom, digits, min_area=0):
    polys = [geom] if isinstance(geom, Polygon) else [g for g in getattr(geom, 'geoms', []) if isinstance(g, Polygon)]
    out = []
    for p in polys:
        if p.is_empty or p.area <= min_area: continue
        r = lambda cs: [[round(x, digits), round(y, digits)] for x, y in cs]
        out.append([r(p.exterior.coords)] + [r(h.coords) for h in p.interiors if Polygon(h).area > min_area])
    return out

# ---- Branford and neighbors (TIGER/Line, full detail)
BR = box(-72.90, 41.225, -72.66, 41.345)
towns = [(d['NAME'], g) for d, g in shp(TIGER + 'COUSUB/tl_2023_09_cousub.zip', 'tl_2023_09_cousub') if g.intersects(BR)]
water = unary_union([g for _, g in shp(TIGER + 'AREAWATER/tl_2023_09170_areawater.zip', 'tl_2023_09170_areawater') if g.intersects(BR)])
town = unary_union([g for n, g in towns if n == 'Branford']).difference(water).intersection(BR)
neighbors = unary_union([g for n, g in towns if n != 'Branford']).difference(water).intersection(BR)
# Beyond that box: the rest of the Connecticut shore and Long Island across the Sound
# (Census 1:500k, already clipped to the shoreline), out past anything a shot can see,
# so the model never ends in a straight edge of open water.
WIDE = box(-73.9, 40.6, -71.6, 41.95)
cb_states = shp(CB + 'cb_2023_us_state_500k.zip', 'cb_2023_us_state_500k')
outer = unary_union([g for d, g in cb_states if d['STUSPS'] in ('CT', 'NY', 'RI', 'MA')]).intersection(WIDE).difference(BR.buffer(-0.00001)).buffer(0)
# lakes that straddle the box's edge (Lake Gaillard, just north) carry on past it, so they show whole
NORTH = box(-72.90, 41.225, -72.66, 41.40)
lakes = unary_union([g for _, g in shp(TIGER + 'AREAWATER/tl_2023_09170_areawater.zip', 'tl_2023_09170_areawater') if g.intersects(BR) and g.intersects(NORTH.difference(BR)) and g.area > 2e-6])
outer = outer.difference(lakes).buffer(0)
neighbors = unary_union([neighbors, outer]).buffer(0)
land = unary_union([town, neighbors])
# Main roads (TIGER/Line): I-95 and US-1 / Route 146 along the shore
roads = shp(TIGER + 'ROADS/tl_2023_09170_roads.zip', 'tl_2023_09170_roads')
def road(names):
    from shapely.ops import linemerge
    ls = linemerge(unary_union([g for d, g in roads if d['FULLNAME'] in names and g.intersects(BR)]).intersection(BR))
    parts = [ls] if ls.geom_type == 'LineString' else list(getattr(ls, 'geoms', []))
    return [[[round(x, 5), round(y, 5)] for x, y in p.simplify(0.00005).coords] for p in parts if p.length > 0.002]
tol = 0.00004  # ~4 m
branford_geo = {
    'box': list(BR.bounds),
    'town': rings(town.simplify(tol), 5, 2e-9),
    'neighbors': rings(neighbors.simplify(tol), 5, 2e-9),
    'wide': list(WIDE.bounds),
    'roads': {'i95': road({'I- 95', 'Governor John Davis Lodge Tpke', 'Connecticut Tpke'}), 'us1': road({'US Hwy 1', 'E Main St', 'W Main St', 'Boston Post Rd'})},
    'land': rings(land.simplify(tol), 5, 2e-9),  # town + neighbors as one piece (the beach slope follows only the real coast)
    # the lighter water near shore, in three bands that fade out
    'shallows': [rings(land.buffer(w).difference(land).intersection(WIDE).simplify(tol * 2), 5, 2e-9) for w in (0.0005, 0.0012, 0.0024)],
}

# ---- Northeast (Census 1:500k states, Natural Earth land around them)
NE = box(-81.5, 38.6, -66.2, 47.9)
FOCUS = {'CT', 'RI', 'MA', 'VT', 'NH', 'ME', 'NY', 'PA', 'NJ'}
states = {d['STUSPS']: g.intersection(NE) for d, g in shp(CB + 'cb_2023_us_state_500k.zip', 'cb_2023_us_state_500k') if d['STUSPS'] in FOCUS}

def topo_land():
    with urllib.request.urlopen(LAND) as r: topo = json.load(r)
    sx, sy = topo['transform']['scale']; tx, ty = topo['transform']['translate']
    arcs = []
    for arc in topo['arcs']:
        x = y = 0; pts = []
        for dx, dy in arc: x += dx; y += dy; pts.append((x * sx + tx, y * sy + ty))
        arcs.append(pts)
    def ring(idx):
        pts = []
        for i in idx:
            a = arcs[i] if i >= 0 else arcs[~i][::-1]
            pts.extend(a if not pts else a[1:])
        return pts
    ps = []
    for g in topo['objects']['land']['geometries']:
        polys = g['arcs'] if g['type'] == 'MultiPolygon' else [g['arcs']]
        ps += [Polygon(ring(p[0]), [ring(h) for h in p[1:]]).buffer(0) for p in polys]
    return unary_union(ps)
NE_WIDE = box(-95, 30, -55, 56)
around = topo_land().intersection(NE_WIDE).difference(unary_union(list(states.values())).buffer(0.01))
allLand = unary_union([around, unary_union(list(states.values()))]).buffer(0)
northeast_geo = {
    'box': list(NE.bounds),
    'coast': rings(allLand.simplify(0.006), 3, 1e-5),
    'shallows': [rings(allLand.buffer(w).difference(allLand).intersection(NE).simplify(0.01), 3, 1e-5) for w in (0.035, 0.08, 0.16)],
    'land': rings(around.simplify(0.01), 3, 1e-5),
    'states': {k: rings(v.simplify(0.004), 3, 1e-5) for k, v in states.items()},
}

json.dump({'branford': branford_geo, 'northeast': northeast_geo, 'sources': 'US Census Bureau TIGER/Line 2023 and cartographic boundaries 2023; Natural Earth'}, open(OUT, 'w'), separators=(',', ':'))
print('wrote', OUT, os.path.getsize(OUT) // 1024, 'KB')
