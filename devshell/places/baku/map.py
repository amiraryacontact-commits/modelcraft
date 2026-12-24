# SPDX-License-Identifier: Apache-2.0
"""
Baku for Dravo Render, step 1: the open map (OpenStreetMap, ODbL) and the heights (Terrarium tiles) become what city.js builds from:
every building where it stands, on the ground's own relief.

  python map.py <raw folder> <dem folder> <out folder> [far|bulvar|icheri|buxta|none …]      raw: buildings.json, land.json, roads.json of osm.mjs

out: city.json (buildings, coast, trees, lamps, places), height.bin (float32), ground_<place>.png (the ground's colours: far, near)
Metres, x east, y north, z up from the sea; the origin is 40.3640 N 49.8340 E.
"""
import json
import math
import re
import sys

import cv2
import numpy as np

LAT, LON = 40.3640, 49.8340
R, K = 6378137, math.cos(math.radians(LAT))
HALF, STEP = 3480, 12          # the ground: a square of 2*HALF m, a height each STEP m
PLACES = {'bulvar': (219, -213), 'icheri': (392, 98), 'buxta': (150, -1270)}   # where the tripod stands
NEAR = 420                     # half of the square round a tripod that is painted finely
raw, dem, out = sys.argv[1:4]
PAINT = sys.argv[4:] or ['far', *PLACES]     # which of the ground's pictures to make: they take most of the time


def en(p):
    return ((p['lon'] - LON) * math.pi / 180 * R * K, (p['lat'] - LAT) * math.pi / 180 * R)


def load(name):
    return json.load(open(f'{raw}/{name}.json', encoding='utf8'))['elements']


def num(v):
    m = re.findall(r'\d+(?:[.,]\d+)?', v or '')
    return float(m[-1].replace(',', '.')) if m else 0.0


def area(r):
    a = np.asarray(r)
    return 0.5 * float(np.dot(a[:, 0], np.roll(a[:, 1], -1)) - np.dot(np.roll(a[:, 0], -1), a[:, 1]))


def clean(r, eps=0.25):
    q = [r[0]]
    for p in r[1:]:
        if math.dist(p, q[-1]) > eps:
            q.append(p)
    if len(q) > 1 and math.dist(q[0], q[-1]) <= eps:
        q.pop()
    keep = []
    for i, p in enumerate(q):   # points on a straight line go
        a, b = q[i - 1], q[(i + 1) % len(q)]
        d = math.dist(a, b)
        if d < 1e-6 or abs((b[0] - a[0]) * (a[1] - p[1]) - (a[0] - p[0]) * (b[1] - a[1])) / d > 0.12:
            keep.append(p)
    return keep


def rings(e):
    if e.get('geometry'):
        return [en(p) for p in e['geometry']], []
    outer, inner, parts = [], [], []
    for m in e.get('members', []):
        if m.get('geometry'):
            g = [en(p) for p in m['geometry']]
            (inner if m.get('role') == 'inner' else parts).append(g)
    if not parts:
        return [], []
    cur = parts.pop(0)
    while parts and math.dist(cur[0], cur[-1]) > 0.3:   # the outline may come in pieces
        for i, p in enumerate(parts):
            if math.dist(cur[-1], p[0]) < 0.3:
                cur += parts.pop(i)[1:]
                break
            if math.dist(cur[-1], p[-1]) < 0.3:
                cur += parts.pop(i)[::-1][1:]
                break
        else:
            break
    return cur, inner


# ---- heights
Z = 14
tiles = np.zeros((1024, 1024), np.float32)
for i, x in enumerate(range(10458, 10462)):
    for j, y in enumerate(range(6179, 6183)):
        t = cv2.imread(f'{dem}/14_{x}_{y}.png')[..., ::-1].astype(np.float32)
        tiles[j * 256:j * 256 + 256, i * 256:i * 256 + 256] = t[..., 0] * 256 + t[..., 1] + t[..., 2] / 256 - 32768
tiles = np.clip(tiles, -28, 400) + 27            # the Caspian lies 27 m below the oceans
tiles = cv2.GaussianBlur(cv2.medianBlur(tiles, 5), (0, 0), 2.2)   # without the houses in it


def height_at(e, n):
    lon = np.asarray(e) / (math.pi / 180 * R * K) + LON
    lat = np.asarray(n) / (math.pi / 180 * R) + LAT
    X = ((lon + 180) / 360 * 2 ** Z - 10458) * 256 - 0.5
    Y = ((1 - np.arcsinh(np.tan(np.radians(lat))) / math.pi) / 2 * 2 ** Z - 6179) * 256 - 0.5
    return cv2.remap(tiles, X.astype(np.float32), Y.astype(np.float32), cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)


land, roads, houses = load('land'), load('roads'), load('buildings')
rng = np.random.default_rng(7)

# ---- the coast: its pieces one after another, the sea on the right
pieces = [[en(p) for p in e['geometry']] for e in land if e['tags'].get('natural') == 'coastline']
isles = [p for p in pieces if math.dist(p[0], p[-1]) < 1]
pieces = [p for p in pieces if math.dist(p[0], p[-1]) >= 1]
start = min(pieces, key=lambda p: p[0][1])
coast = list(start)
pieces.remove(start)
while pieces:
    nxt = next((p for p in pieces if math.dist(p[0], coast[-1]) < 1), None)
    if nxt is None:
        break
    coast += nxt[1:]
    pieces.remove(nxt)
FAR = 14000
shore = coast + [(FAR, coast[-1][1]), (FAR, FAR), (-FAR, FAR), (-FAR, -FAR), (coast[0][0], -FAR)]   # the land: everything west and north of it


def raster(size, half, centre=(0, 0)):
    k = size / (2 * half)

    def px(r):
        a = np.asarray(r, np.float64)
        return np.round(np.stack([(a[:, 0] - centre[0] + half) * k, (half - (a[:, 1] - centre[1])) * k], 1) * 16).astype(np.int32)
    return px, k


N = 2 * HALF // STEP + 1
px, k = raster(N, HALF + STEP / 2)
on_land = np.zeros((N, N), np.uint8)
cv2.fillPoly(on_land, [px(shore)], 255, cv2.LINE_AA, 4)
for i in isles:
    cv2.fillPoly(on_land, [px(i)], 255, cv2.LINE_AA, 4)
E, NN = np.meshgrid(np.linspace(-HALF, HALF, N), np.linspace(HALF, -HALF, N))
H = height_at(E, NN)
shoreline = cv2.distanceTransform((on_land > 127).astype(np.uint8), cv2.DIST_L2, 5) * STEP
H = np.where(on_land > 127, np.maximum(H, 1.7), -4.0)
H = np.where((on_land > 127) & (shoreline < 60), np.minimum(H, 1.7 + np.maximum(0, shoreline - 24) * 0.12), H).astype(np.float32)


def ground(e, n, h=None):
    h = H if h is None else h
    x, y = (np.asarray(e, np.float32) + HALF) / STEP, (HALF - np.asarray(n, np.float32)) / STEP
    return cv2.remap(h, np.atleast_1d(x).reshape(-1, 1).astype(np.float32), np.atleast_1d(y).reshape(-1, 1).astype(np.float32), cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE).reshape(-1)


# ---- houses
walls = [clean([en(p) for p in e['geometry']]) for e in land if e['tags'].get('barrier') == 'city_wall' or e['tags'].get('historic') == 'citywalls']
old = max(walls, key=len)
inside = lambda p, r: cv2.pointPolygonTest(np.asarray(r, np.float32).reshape(-1, 1, 2), (float(p[0]), float(p[1])), False) >= 0
# those that are made one by one in landmarks.js; and what stands in their place on the map
OWN = {'Tower 1': 'flame', 'Tower 2': 'flame', 'Tower 3': 'flame', 'Qız Qalası': 'maiden', 'Crescent Hotel': 'crescent', 'Hökumət Evi': 'house', 'Azərbaycan Xalçası Muzeyi': 'carpet', 'Dəniz Mall': 'star', 'Crescent City Tower 1': 'city', 'Hilton': 'hilton'}
TV = en({'lat': 40.3516, 'lon': 49.8234})
B, known = [], []
for e in houses:
    t = e['tags']
    r, holes = rings(e)
    if len(r) < 4:
        continue
    r = clean(r)
    if len(r) < 3 or abs(area(r)) < 14:
        continue
    c = np.mean(r, 0)
    if max(abs(c)) > HALF - 40 or 'building:part' in t and math.dist(c, TV) < 80 or 'building:part' in t and 'building' not in t:
        continue
    if area(r) < 0:
        r = r[::-1]
    floors = num(t.get('building:levels'))
    high = num(t.get('height')) or floors * 3.55 + (0.8 if floors else 0)
    B.append(dict(r=r, holes=[clean(h) for h in holes if len(h) > 3], c=c, A=abs(area(r)), h=high, name=t.get('name'), old=inside(c, old), kind=t.get('building')))
C = np.array([b['c'] for b in B])
kn = np.array([i for i, b in enumerate(B) if b['h'] and not OWN.get(b['name'])])
for i, b in enumerate(B):
    if not b['h']:   # as high as what stands round it
        d = np.hypot(*(C[kn] - b['c']).T)
        near = kn[np.argsort(d)[:5]]
        b['h'] = float(np.median([B[j]['h'] for j in near])) * (0.85 + 0.3 * rng.random())
        if b['old']:
            b['h'] = 3.4 * rng.integers(1, 4) + 0.6
        if b['A'] < 45:
            b['h'] = min(b['h'], 3.6)
city = []
for b in B:
    z = ground([p[0] for p in b['r']], [p[1] for p in b['r']])
    q = lambda r: [[round(float(x), 2) for x in p] for p in r]
    city.append(dict(r=q(b['r']), **({'holes': [q(h) for h in b['holes']]} if b['holes'] else {}), z=round(float(z.min()), 2), top=round(float(z.max()), 2), h=round(b['h'], 1), a=round(b['A']), **({'old': 1} if b['old'] else {}), **({'is': OWN[b['name']]} if b['name'] in OWN else {})))

# ---- what is painted on the ground, and where trees and lamps stand
WIDE = dict(motorway=22, trunk=20, primary=17, secondary=13, tertiary=10.5, residential=7.5, unclassified=7, pedestrian=7)
lines = []
for e in roads:
    kind = e['tags']['highway'].replace('_link', '')
    w = num(e['tags'].get('width')) or num(e['tags'].get('lanes')) * 3.4 or WIDE.get(kind, 7)
    if e['tags'].get('tunnel') in ('yes', 'building_passage'):
        continue
    lines.append(([en(p) for p in e['geometry']], min(w, 26), kind))
green, squares, water, piers = [], [], [], []
for e in land:
    t = e['tags']
    r, _ = rings(e)
    if t.get('man_made') in ('pier', 'breakwater', 'groyne') and len(r) > 1:
        piers.append((r, num(t.get('width')) or 4, math.dist(r[0], r[-1]) < 0.5))
        continue
    if len(r) < 4 or t.get('natural') == 'coastline':
        continue
    if t.get('leisure') in ('park', 'garden') or t.get('landuse') in ('grass', 'forest', 'cemetery') or t.get('natural') in ('wood', 'scrub'):
        green.append((r, 1.0 if t.get('landuse') == 'forest' or t.get('natural') == 'wood' else 0.55))
    elif t.get('natural') == 'water' and inside(np.mean(r, 0), shore):
        water.append(r)
    elif t.get('place') == 'square':
        squares.append(r)


def fbm(shape, cells, octaves=5):
    o, a, s = np.zeros(shape, np.float32), 1.0, 0.0
    for i in range(octaves):
        n = max(2, int(cells * 2 ** i))
        o += a * cv2.resize(rng.random((n, n)).astype(np.float32), shape[::-1], interpolation=cv2.INTER_CUBIC)
        s += a
        a *= 0.55
    return np.clip(o / s, 0, 1)


def paint(size, half, centre=(0, 0)):
    px, k = raster(size, half, centre)
    mask = lambda: np.zeros((size, size), np.uint8)
    m, wild = fbm((size, size), half / 60)[..., None], fbm((size, size), half / 9)[..., None]
    earth = np.array([0.42, 0.36, 0.27]) * (0.8 + 0.45 * wild) * (0.85 + 0.35 * m)
    img = earth * (1 - 0.35 * (m > 0.52)) + np.array([0.24, 0.25, 0.13]) * 0.35 * (m > 0.52)      # dry slopes with low bushes
    def lay(msk, col, soft=1.0):
        nonlocal img
        a = (msk.astype(np.float32) / 255 * soft)[..., None]
        img = img * (1 - a) + col * a
    town = mask()
    for b in city:
        cv2.fillPoly(town, [px(b['r'])], 255, cv2.LINE_AA, 4)
    near = cv2.dilate(town, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (int(22 * k) | 1,) * 2)) if k < 3 else cv2.dilate(town, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (int(12 * k) | 1,) * 2))
    lay(cv2.GaussianBlur(near, (0, 0), max(1, 3 * k)), np.array([0.40, 0.375, 0.33]) * (0.85 + 0.3 * wild))   # paved yards
    g = mask()
    for r, _ in green:
        cv2.fillPoly(g, [px(r)], 255, cv2.LINE_AA, 4)
    lay(g, (np.array([0.105, 0.135, 0.05]) * (0.7 + 0.75 * wild) * (1 - m * 0.5) + np.array([0.24, 0.215, 0.11]) * m * 0.42))
    s = mask()
    for r in squares:
        cv2.fillPoly(s, [px(r)], 255, cv2.LINE_AA, 4)
    lay(s, np.array([0.52, 0.48, 0.42]) * (0.9 + 0.2 * wild))
    # the promenade along the sea, pale paving, and a second path behind it
    p = mask()
    cv2.polylines(p, [px(coast)], False, 255, max(1, int(26 * k)), cv2.LINE_AA, 4)
    lay(p, np.array([0.50, 0.465, 0.41]) * (0.92 + 0.16 * wild))
    walk, road = mask(), mask()
    for r, w, kind in lines:
        cv2.polylines(walk, [px(r)], False, 255, max(1, int(round((w + 5.5) * k))), cv2.LINE_AA, 4)
        if kind != 'pedestrian':
            cv2.polylines(road, [px(r)], False, 255, max(1, int(round(w * k))), cv2.LINE_AA, 4)
    lay(walk, np.array([0.40, 0.38, 0.345]) * (0.9 + 0.2 * wild))
    lay(road, np.array([0.125, 0.123, 0.12]) * (0.85 + 0.35 * wild))
    if k > 2:   # lanes
        for r, w, kind in lines:
            if kind in ('primary', 'secondary', 'trunk', 'tertiary'):
                a, d = np.asarray(r, float), 0.0
                for i in range(len(a) - 1):
                    v = a[i + 1] - a[i]
                    l = math.hypot(*v)
                    if l < 1:
                        continue
                    v, q = v / l, np.array([-v[1], v[0]]) / l
                    for o in np.arange(-w / 2 + 3.4, w / 2 - 1, 3.4):
                        for s0 in np.arange(0, l, 9):
                            cv2.line(img, *[tuple(int(x) >> 4 for x in px([a[i] + v * (s0 + e) + q * o])[0]) for e in (0, 3)], (0.62, 0.61, 0.58), 1, cv2.LINE_AA)
    w = mask()
    for r in water:
        cv2.fillPoly(w, [px(r)], 255, cv2.LINE_AA, 4)
    lay(w, np.array([0.05, 0.09, 0.10]) if k < 2 else np.array([0.46, 0.43, 0.38]) * (0.9 + 0.2 * wild))   # near by, a pool is seen as its stone rim
    x = np.clip(img, 0, 1)
    x = np.where(x <= 0.0031308, x * 12.92, 1.055 * np.maximum(x, 1e-9) ** (1 / 2.4) - 0.055)
    return (x * 255).astype(np.uint8)


T = 2048                                            # a map of what is where, for the trees: 3.4 m a cell
px, k = raster(T, HALF)
taken = np.zeros((T, T), np.uint8)
for b in city:
    cv2.fillPoly(taken, [px(b['r'])], 255, cv2.LINE_8, 4)
for r, w, kind in lines:
    cv2.polylines(taken, [px(r)], False, 255, max(1, int(round((w - 1) * k))), cv2.LINE_8, 4)
sea = np.full((T, T), 255, np.uint8)
cv2.fillPoly(sea, [px(shore)], 0, cv2.LINE_8, 4)
taken |= cv2.dilate(sea, np.ones((7, 7), np.uint8))
free = lambda e, n: 0 <= (i := int((HALF - n) * k)) < T and 0 <= (j := int((e + HALF) * k)) < T and not taken[i, j]
trees, seen = [], set()


def plant(e, n, gap, kind):
    key = (round(e / gap), round(n / gap))
    if key in seen or not free(e, n):
        return
    seen.add(key)
    trees.append([round(e, 1), round(n, 1), kind, round(0.75 + 0.5 * rng.random(), 2)])


reach = lambda e, n: min(math.hypot(e - x, n - y) for x, y in PLACES.values())
for r, dense in green:
    a = np.asarray(r)
    lo, hi = a.min(0), a.max(0)
    n = int(min(9000, abs(area(r)) / (75 if dense > 0.9 else 62)))
    for e, y in lo + rng.random((n, 2)) * (hi - lo):
        d = reach(e, y)
        if d > 2600 or d > 900 and rng.random() < 0.45 or not inside((e, y), r):
            continue
        clump = math.sin(e / 23) + math.sin(y / 31 + e / 57)
        if clump > (-0.35 if dense > 0.9 else -0.75 if d < 900 else 0.1):
            plant(e, y, 5.5, int(rng.choice([0, 1, 1, 2, 3], p=[.3, .25, .2, .15, .1])))
for r, w, kind in lines:
    if kind == 'pedestrian':
        continue
    a = np.asarray(r)
    for i in range(len(a) - 1):
        v = a[i + 1] - a[i]
        l = math.hypot(*v)
        if l < 6:
            continue
        q = np.array([-v[1], v[0]]) / l
        for s0 in np.arange(4, l, 11):
            for side in (-1, 1):
                p = a[i] + v / l * s0 + q * side * (w / 2 + 3.4)
                if reach(*p) < 1500 and rng.random() < 0.7:
                    plant(*p, 6, 0 if rng.random() < 0.8 else 2)
cars = []
for r, w, kind in lines:
    if kind == 'pedestrian':
        continue
    a = np.asarray(r)
    for i in range(len(a) - 1):
        v = a[i + 1] - a[i]
        l = math.hypot(*v)
        if l < 8 or reach(*a[i]) > 900:
            continue
        v, q = v / l, np.array([-v[1], v[0]]) / l
        for side in (-1, 1):
            s0 = rng.random() * 16
            while s0 < l - 3:   # driving on the right; along the small streets they stand
                off = w / 2 - 1.3 if w < 9 else (0.5 + int(rng.random() * max(1, w / 2 // 3.3))) * 3.3
                p = a[i] + v * s0 - q * side * off
                cars.append([round(float(p[0]), 1), round(float(p[1]), 1), round(math.atan2(v[1] * side, v[0] * side), 3), round(float(ground([p[0]], [p[1]])[0]), 1)])
                s0 += (6.2 if rng.random() < 0.6 else 14) if w < 9 else 11 + rng.random() ** 2 * 60
lamps = []
for r, w, kind in lines:
    a = np.asarray(r)
    for i in range(len(a) - 1):
        v = a[i + 1] - a[i]
        l = math.hypot(*v)
        for s0 in np.arange(8, l, 32):
            p = a[i] + v / l * s0 + np.array([-v[1], v[0]]) / l * (w / 2 + 1)
            if reach(*p) < 2500 and (w > 9 or rng.random() < 0.5):
                lamps.append([round(float(x), 1) for x in p])
walk = np.asarray(coast)
seg = np.hypot(*np.diff(walk, axis=0).T)
along = np.concatenate([[0], np.cumsum(seg)])
for s0 in np.arange(0, along[-1], 26):   # along the sea
    i = min(len(seg) - 1, np.searchsorted(along, s0, 'right') - 1)
    v = (walk[i + 1] - walk[i]) / max(seg[i], 1e-6)
    p = walk[i] + v * (s0 - along[i]) + np.array([-v[1], v[0]]) * 9
    if reach(*p) < 3000:
        lamps.append([round(float(x), 1) for x in p])
shut = np.zeros((T, T), np.uint8)
for b in city:
    cv2.fillPoly(shut, [px(b['r'])], 255, cv2.LINE_8, 4)
to = {n: cv2.distanceTransform(255 - m, cv2.DIST_L2, 5) / k for n, m in dict(house=shut, sea=sea).items()}
places = {}
for name, (e, n) in PLACES.items():
    z = float(ground([e], [n])[0])
    places[name] = [e, n, round(z, 2)]
    i, j = int((HALF - n) * k), int((e + HALF) * k)
    print(name, 'height', round(z, 1), 'to a house', round(float(to['house'][i, j])), 'to the sea', round(float(to['sea'][i, j])), 'm')

json.dump(dict(half=HALF, step=STEP, n=N, near=NEAR, places=places, buildings=city, coast=[[round(float(x), 1) for x in p] for p in coast], isles=[[[round(float(x), 1) for x in p] for p in i] for i in isles], wall=[[round(float(x), 1) for x in p] for p in old], tv=[round(float(x), 1) for x in TV] + [round(float(ground([TV[0]], [TV[1]])[0]), 1)],
               trees=[[*t, round(float(ground([t[0]], [t[1]])[0]), 1)] for t in trees], lamps=[[*l, round(float(ground([l[0]], [l[1]])[0]), 1)] for l in lamps], cars=cars, piers=[[[[round(float(x), 1) for x in p] for p in r], w, c] for r, w, c in piers]),
          open(f'{out}/city.json', 'w', encoding='utf8'), separators=(',', ':'))
H.tofile(f'{out}/height.bin')
if 'far' in PAINT:
    cv2.imwrite(f'{out}/ground_far.png', paint(4096, HALF)[..., ::-1])
for name, c in ((n, PLACES[n]) for n in PLACES if n in PAINT):
    cv2.imwrite(f'{out}/ground_{name}.png', paint(4096, NEAR, c)[..., ::-1])
print(len(city), 'buildings,', len(trees), 'trees,', len(lamps), 'lamps,', len(cars), 'cars,', N, 'x', N, 'heights', H.min(), H.max())
