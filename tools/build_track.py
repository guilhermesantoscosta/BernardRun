# Gera data/track.json a partir de um map.osm (OpenStreetMap). Uso: python3 tools/build_track.py tools/map.osm data/track.json
import sys, json, math, heapq
import xml.etree.ElementTree as ET
import numpy as np
SRC = sys.argv[1] if len(sys.argv) > 1 else "tools/map.osm"
OUT = sys.argv[2] if len(sys.argv) > 2 else "data/track.json"
LAT0, LON0 = -23.4810, -46.3830
KX = 111320 * math.cos(math.radians(LAT0))
root = ET.parse(SRC).getroot()
P = {n.get("id"): ((float(n.get("lon")) - LON0) * KX, -(float(n.get("lat")) - LAT0) * 110574) for n in root.findall("node")}  # x = leste, z = sul
tg = lambda e: {t.get("k"): t.get("v") for t in e.findall("tag")}
ways = []
for w in root.findall("way"):
    ids = [n.get("ref") for n in w.findall("nd") if n.get("ref") in P]
    if len(ids) > 1: ways.append((ids, tg(w)))
plen = lambda a: sum(math.dist(a[i], a[i + 1]) for i in range(len(a) - 1))
wl = lambda ids: plen([P[i] for i in ids])

# 1) Rua Manajos + continuação sem nome pelo dique
man = next(i for i, t in ways if t.get("name") == "Rua Manajos")
dike = max((i for i, t in ways if t.get("highway") == "unclassified" and "name" not in t), key=wl)
chain = None
for a in (man, man[::-1]):
    for b in (dike, dike[::-1]):
        if a[-1] == b[0]: chain = a + b[1:]
if chain is None: raise SystemExit("Manajos e dique não se conectam")
if P[chain[0]][0] > P[chain[-1]][0]: chain.reverse()

# 2) rota de volta pela malha viária (prefere vias maiores, como a av. junto aos trilhos)
MULT = {"primary": .5, "secondary": .6, "tertiary": .6, "residential": 1, "unclassified": 1, "service": 1.4}
banned = set(zip(chain, chain[1:])) | set(zip(chain[1:], chain))
G = {}
for ids, t in ways:
    m = MULT.get(t.get("highway"))
    if m is None: continue
    for a, b in zip(ids, ids[1:]):
        if (a, b) in banned: continue
        d = math.dist(P[a], P[b]) * m
        G.setdefault(a, []).append((b, d)); G.setdefault(b, []).append((a, d))
def route(s, g):
    dist = {s: 0}; prev = {}; q = [(0, s)]
    while q:
        d, u = heapq.heappop(q)
        if u == g: break
        if d > dist[u]: continue
        for v, w in G.get(u, []):
            nd = d + w
            if nd < dist.get(v, 1e18): dist[v] = nd; prev[v] = u; heapq.heappush(q, (nd, v))
    if g not in dist: return None
    p = [g]
    while p[-1] != s: p.append(prev[p[-1]])
    return p[::-1]
snap = lambda n: n if n in G else min(G, key=lambda k: math.dist(P[k], P[n]))
r = route(snap(chain[-1]), snap(chain[0]))
if r is None: raise SystemExit("sem rota de volta")
rp = [P[i] for i in r]; tot = plen(rp); acc = 0
for a, b in zip(rp, rp[1:]):
    d = math.dist(a, b)
    if acc + d >= tot / 2:
        f = (tot / 2 - acc) / d; mid = (a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f); break
    acc += d

# 3) suaviza e reamostra a cada 5 m
pts = [P[i] for i in chain] + rp
q = [pts[0]]
for p in pts[1:]:
    if math.dist(p, q[-1]) > .5: q.append(p)
pts = q
for _ in range(3):
    n = []
    for i in range(len(pts)):
        a, b = pts[i], pts[(i + 1) % len(pts)]
        n += [(.75 * a[0] + .25 * b[0], .75 * a[1] + .25 * b[1]), (.25 * a[0] + .75 * b[0], .25 * a[1] + .75 * b[1])]
    pts = n
pts.append(pts[0]); d = [0]
for i in range(1, len(pts)): d.append(d[-1] + math.dist(pts[i - 1], pts[i]))
N = int(d[-1] // 5); loop = []; j = 0
for k in range(N):
    s = k * d[-1] / N
    while d[j + 1] < s: j += 1
    t = (s - d[j]) / ((d[j + 1] - d[j]) or 1)
    loop.append((pts[j][0] + (pts[j + 1][0] - pts[j][0]) * t, pts[j][1] + (pts[j + 1][1] - pts[j][1]) * t))
k = min(range(N), key=lambda i: math.dist(loop[i], mid)); loop = loop[k:] + loop[:k]
turn = 0
for i in range(N):
    a, b, c = loop[i - 3], loop[i], loop[(i + 3) % N]
    t = abs(math.degrees(math.atan2(c[0]-b[0], c[1]-b[1]) - math.atan2(b[0]-a[0], b[1]-a[1])) + 180) % 360 - 180
    turn = max(turn, abs(t))
print(f"volta: {d[-1]:.0f} m, {N} pontos | Manajos+dique: {wl(chain):.0f} m | retorno: {tot:.0f} m | curva mais fechada em 30 m: {turn:.0f} graus")

# 4) cenário
xs = [p[0] for p in loop]; zs = [p[1] for p in loop]
WIN = (min(xs) - 450, min(zs) - 450, max(xs) + 450, max(zs) + 450)
inside = lambda p: WIN[0] <= p[0] <= WIN[2] and WIN[1] <= p[1] <= WIN[3]
def runs(pts):
    out, cur = [], []
    for p in pts:
        if inside(p): cur.append(p)
        else:
            if len(cur) > 1: out.append(cur)
            cur = []
    if len(cur) > 1: out.append(cur)
    return out
def clip(poly):
    def cl(pts, f, g):
        out = []
        for i in range(len(pts)):
            a, b = pts[i - 1], pts[i]
            if f(b):
                if not f(a): out.append(g(a, b))
                out.append(b)
            elif f(a): out.append(g(a, b))
        return out
    x0, z0, x1, z1 = WIN
    ix = lambda x: lambda a, b: (x, a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0]))
    iz = lambda z: lambda a, b: (a[0] + (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]), z)
    for f, g in ((lambda p: p[0] >= x0, ix(x0)), (lambda p: p[0] <= x1, ix(x1)), (lambda p: p[1] >= z0, iz(z0)), (lambda p: p[1] <= z1, iz(z1))):
        if not poly: break
        poly = cl(poly, f, g)
    return poly
R = lambda p: [round(p[0], 1), round(p[1], 1)]
ring = lambda ids: [P[i] for i in (ids[:-1] if ids[0] == ids[-1] else ids)]
sel = lambda f: [[R(p) for p in clip(ring(i))] for i, t in ways if f(t) and len(clip(ring(i))) >= 3]
rails = [[R(p) for p in rn] for i, t in ways if t.get("railway") == "rail" for rn in runs([P[x] for x in i])]
ceu_ring = next(ring(i) for i, t in ways if "Unificado" in t.get("name", ""))
ceu = (sum(p[0] for p in ceu_ring) / len(ceu_ring), sum(p[1] for p in ceu_ring) / len(ceu_ring))
stn = next(P[n.get("id")] for n in root.findall("node") if any(t.get("k") == "railway" and t.get("v") == "station" for t in n.findall("tag")) and "Romano" in tg(n).get("name", ""))

LP = np.array(loop); bl = []
for ids, t in ways:
    if "building" not in t or ids[0] != ids[-1] or len(ids) < 4: continue
    pp = np.array(ring(ids)); c = pp.mean(0)
    if not (WIN[0] < c[0] < WIN[2] and WIN[1] < c[1] < WIN[3]): continue
    e = np.roll(pp, -1, 0) - pp; l = np.hypot(e[:, 0], e[:, 1]); k = int(np.argmax(l))
    if l[k] == 0: continue
    u = e[k] / l[k]; v = np.array([-u[1], u[0]]); pu, pv = pp @ u, pp @ v
    w, dd = pu.max() - pu.min(), pv.max() - pv.min()
    if w < 2 or dd < 2: continue
    ct = u * (pu.max() + pu.min()) / 2 + v * (pv.max() + pv.min()) / 2
    try: h = float(t["height"])
    except Exception: h = 3.5
    bl.append((ct[0], ct[1], w, dd, -math.atan2(u[1], u[0]), min(max(h, 3), 40)))
B = np.array(bl); dm = np.min(np.hypot(B[:, 0:1] - LP[None, :, 0], B[:, 1:2] - LP[None, :, 1]), axis=1)
B = B[(dm < 230) & (dm > 9 + np.maximum(B[:, 2], B[:, 3]) / 2)]
h0 = math.atan2(loop[1][0] - loop[0][0], loop[1][1] - loop[0][1])
out = {"loop": [R(p) for p in loop], "width": 11, "start": {"x": round(loop[0][0], 1), "z": round(loop[0][1], 1), "h": round(h0, 3)},
       "rails": rails, "water": sel(lambda t: t.get("natural") == "water"), "wet": sel(lambda t: t.get("natural") == "wetland"),
       "ceu": sel(lambda t: "Unificado" in t.get("name", "")), "pool": sel(lambda t: t.get("leisure") == "swimming_pool"), "pitch": sel(lambda t: t.get("leisure") == "pitch"),
       "pisc": {"x": round(ceu[0] + 20, 1), "z": round(ceu[1] - 55, 1), "w": 60, "d": 40, "ry": -0.5},
       "bld": [[round(a, 1), round(b, 1), round(c, 1), round(e, 1), round(f, 2), round(g, 1)] for a, b, c, e, f, g in B],
       "marks": [{"n": "Rua Manajos", "x": round(P[chain[len(chain) // 2]][0], 1), "z": round(P[chain[len(chain) // 2]][1], 1)},
                 {"n": "CEU Três Pontes", "x": round(ceu[0], 1), "z": round(ceu[1], 1)},
                 {"n": "Piscinão", "x": round(ceu[0] + 20, 1), "z": round(ceu[1] - 55, 1)},
                 {"n": "Estação Jardim Romano", "x": round(stn[0], 1), "z": round(stn[1], 1)}]}
json.dump(out, open(OUT, "w"), separators=(",", ":"))
import os; print("prédios:", len(B), "| trilhos:", len(rails), "| track.json:", os.path.getsize(OUT) // 1024, "KB")
