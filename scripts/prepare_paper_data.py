"""
논문 분석 자료 → 웹 서비스용 정적 파일 변환 (한 번만 실행).
  python scripts/prepare_paper_data.py <논문 data 폴더> <selected_sites.csv>
출력
  data/grid.json              자가충전 불가 수요 100m 격자 (논문과 동일 산식) + 격자별 보행망 거리 내 충전소
  data/eligible_stations.json 저층주거가 이용 가능한 공용·완속 충전소 statId (논문 520곳)
  data/candidates.json        MCLP 선정 공영주차장
"""
import json, sys
import numpy as np, pandas as pd, networkx as nx
from pyproj import Transformer
from scipy.spatial import cKDTree

data_dir, sites_csv = sys.argv[1], sys.argv[2]
rd = lambda f: pd.read_csv(f"{data_dir}/{f}", encoding="utf-8-sig")
bld, chg, nodes, links, ev = rd("buildings.csv"), rd("chargers.csv"), rd("nodes.csv"), rd("links.csv"), rd("ev_rate.csv")
ev.columns = ev.columns.str.strip()
to_wgs = Transformer.from_crs(5186, 4326, always_xy=True)
CUT = 700  # 민감도 최대 667m보다 조금 넉넉히

# 보행망 (논문 코드와 동일: 최대 연결요소)
G = nx.Graph()
for a, b, w in links[["from_node", "to_node", "length_m"]].itertuples(index=False):
    if not G.has_edge(a, b) or w < G[a][b]["weight"]:
        G.add_edge(a, b, weight=float(w))
G = G.subgraph(max(nx.connected_components(G), key=len)).copy()
nodes = nodes[nodes.node_id.isin(G.nodes)].reset_index(drop=True)
tree = cKDTree(nodes[["x", "y"]].values)
def snap(xy):
    d, i = tree.query(xy); return nodes.node_id.values[i], d

# 수요 (논문 연구과제 2와 동일)
bld["is_old_lowrise"] = bld.use_type.isin(["단독", "다가구", "다세대", "연립"]) & (bld.approval_year <= 2026 - 30)
fam_first = bld.use_type.isin(["단독", "다가구"]) & (bld.families.fillna(0) > 0)
bld["hh"] = np.where(fam_first, bld.families, bld.households).astype(float)
bld["hh"] = bld.hh.fillna(0).clip(lower=0)
d = bld[bld.is_old_lowrise & (bld.hh > 0)].copy()
d["u"] = (d.hh - d.park_self.fillna(0)).clip(lower=0)
r = ev.ev_count.sum() / ev.households.sum()
d["w"] = d.u * r
d["gx"], d["gy"] = (d.x // 100).astype(int), (d.y // 100).astype(int)
d = d[d.w > 0]
cells = d.groupby(["gx", "gy"]).apply(lambda t: pd.Series({
    "w": t.w.sum(), "u": t.u.sum(), "x": np.average(t.x, weights=t.w), "y": np.average(t.y, weights=t.w)}),
    include_groups=False).reset_index()

# 공용·완속 충전소
pub = chg[(chg.public == 1) & (chg.n_slow > 0)].reset_index(drop=True)
cn, coff = snap(pub[["x", "y"]].values)
by_node = {}
for sid, n, off in zip(pub.stat_id, cn, coff):
    by_node.setdefault(n, []).append((sid, off))

in_, ioff = snap(cells[["x", "y"]].values)
out_cells = []
covered_w = 0.0
for k, c in cells.iterrows():
    dl = nx.single_source_dijkstra_path_length(G, in_[k], cutoff=CUT, weight="weight")
    near = {}
    for n, dist in dl.items():
        for sid, off in by_node.get(n, []):
            m = dist + off + ioff[k]
            if m <= CUT and m < near.get(sid, 1e9):
                near[sid] = round(m)
    if any(m <= 500 for m in near.values()):
        covered_w += c.w
    lon, lat = to_wgs.transform(c.x, c.y)
    out_cells.append({"id": f"{c.gx}_{c.gy}", "lat": round(lat, 6), "lng": round(lon, 6),
                      "demand": round(c.w, 4), "households": int(round(c.u)), "near": near})

cr0 = covered_w / cells.w.sum()
print(f"격자 {len(cells)}개, 자가충전 불가 {cells.u.sum():,.0f}세대, 잠재 EV {cells.w.sum():.1f}대, "
      f"공용·완속 {len(pub)}곳, 기존 커버율 CR(0) = {cr0*100:.1f}% (논문 75.9%)")

lats = [c["lat"] for c in out_cells]; lngs = [c["lng"] for c in out_cells]
grid = {"source": "논문 자가충전 불가 수요 격자 (100m, 보행망 거리)", "placeholder": False, "cellM": 100,
        "bbox": [min(lats), min(lngs), max(lats), max(lngs)], "paper": {"cr0": round(cr0, 4)}, "cells": out_cells}
json.dump(grid, open("data/grid.json", "w"), ensure_ascii=False, separators=(",", ":"))
json.dump(sorted(pub.stat_id.tolist()), open("data/eligible_stations.json", "w"))

sites = pd.read_csv(sites_csv, encoding="utf-8-sig")
dong = {"멀뫼노외": "원미동", "장미공원 공한지": "도당동"}
cand = [{"name": s["name"] + ("주차장" if not s["name"].endswith("지") else "주차장"), "dong": dong.get(s["name"], ""),
         "slots": int(s.spaces), "lat": float(s.lat), "lng": float(s.lon), "address": s.address,
         "note": f"논문 MCLP {int(s.priority)}순위 (p=2)"} for _, s in sites.iterrows()]
json.dump(cand, open("data/candidates.json", "w"), ensure_ascii=False, indent=1)
print("저장 완료:", [c["name"] for c in cand])

# 충전소 좌표 (가상 데이터 생성·API 장애 시 참고용)
st = []
for _, s in pub.iterrows():
    lon, lat = to_wgs.transform(s.x, s.y)
    st.append({"id": s.stat_id, "name": s["name"], "addr": s.addr, "lat": round(lat, 6), "lng": round(lon, 6), "n_slow": int(s.n_slow)})
json.dump(st, open("data/stations_paper.json", "w"), ensure_ascii=False, separators=(",", ":"))
