"""Gera web/src/mapas.json com o contorno (IBGE) de cada cidade, simplificado e normalizado para desenhar em ASCII.
Uso: python3 -I scripts/gera_mapas.py <amrec.geojson> <sc_mun.geojson>
Fonte: malhas municipais do IBGE (geojson do IBGE: municípios de SC)."""
import json, math, sys
from pathlib import Path

amrec, scmun = (json.load(open(p)) for p in sys.argv[1:3])
EXTRA = {"4205407": "Florianópolis"}

def aneis(geom):
    if geom["type"] == "Polygon": return [geom["coordinates"][0]]
    return [p[0] for p in geom["coordinates"]]

def rdp(pts, eps):
    if len(pts) < 3: return pts
    (x1, y1), (x2, y2) = pts[0], pts[-1]
    dx, dy = x2 - x1, y2 - y1; n = math.hypot(dx, dy) or 1e-12
    dmax, idx = 0, 0
    for i in range(1, len(pts) - 1):
        d = abs(dy * pts[i][0] - dx * pts[i][1] + x2 * y1 - y2 * x1) / n
        if d > dmax: dmax, idx = d, i
    if dmax > eps: return rdp(pts[: idx + 1], eps)[:-1] + rdp(pts[idx:], eps)
    return [pts[0], pts[-1]]

feats = {f["properties"]["cod"]: f["geometry"] for f in amrec["features"]}
for f in scmun["features"]:
    if f["properties"]["codarea"] in EXTRA: feats[f["properties"]["codarea"]] = f["geometry"]

def projeta(rings, lat0):
    k = math.cos(math.radians(lat0))
    return [[(x * k, -y) for x, y in r] for r in rings]

def normaliza(rings, caixa=None):
    xs = [x for r in rings for x, _ in r]; ys = [y for r in rings for _, y in r]
    x0, x1, y0, y1 = caixa or (min(xs), max(xs), min(ys), max(ys))
    w, h = x1 - x0, y1 - y0; s = max(w, h)
    return {"aspecto": round(w / h, 4), "aneis": [[[round((x - x0) / s, 4), round((y - y0) / s, 4)] for x, y in r] for r in rings]}

saida = {"cidades": {}, "amrec": {}}
lat0 = -28.6
todas = {}
for cod, g in feats.items():
    rings = [r for r in aneis(g) if len(r) > 8]
    p = projeta(rings, lat0)
    xs = [x for r in p for x, _ in r]; ys = [y for r in p for _, y in r]
    eps = max(max(xs) - min(xs), max(ys) - min(ys)) / 400
    p = [rdp(r[: len(r) // 2 + 1], eps)[:-1] + rdp(r[len(r) // 2 :], eps) for r in p]
    p = [r for r in p if len(r) > 3]
    saida["cidades"][cod] = normaliza(p)
    if cod != "4205407": todas[cod] = p
# AMREC inteira numa caixa só (para a página inicial)
xs = [x for rs in todas.values() for r in rs for x, _ in r]; ys = [y for rs in todas.values() for r in rs for _, y in r]
caixa = (min(xs), max(xs), min(ys), max(ys))
saida["amrec"] = {cod: normaliza(rs, caixa)["aneis"] for cod, rs in todas.items()}
saida["amrec_aspecto"] = round((caixa[1] - caixa[0]) / (caixa[3] - caixa[2]), 4)
saida["fonte"] = "IBGE, malhas municipais"
out = Path(__file__).resolve().parent.parent / "web/src/mapas.json"
out.write_text(json.dumps(saida, separators=(",", ":")))
print(out, out.stat().st_size, "bytes", sorted(saida["cidades"]))
