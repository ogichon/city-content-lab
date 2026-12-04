# Toolbox: Re:Earth Whereabouts

Service: **Re:Earth Whereabouts** — https://whereabouts.reearth.land/ja/
Open search for places and routes, built entirely from open data.
Verified by direct use, 2026-12-04.

## Terms

- Free. No API key, no sign-up.
- Commercial use allowed **with attribution** — each dataset's credits are listed on the service's attribution page, and every API answer carries `attribution` + `license` fields.

## Access modes

1. **API** — one endpoint per dataset, plus `/v1/search` for combined queries across datasets.
2. **Browser-side reads** — Mokuji-format files read via HTTP range requests (npm package `mokuji`).
3. **Offline download** — a curl one-liner (`download.sh`), SHA-256 checked.

## Verified live (2026-12-04)

```
curl -G https://whereabouts.reearth.land/v1/search --data-urlencode "q=東京駅"
```

Returned status 200 with:

- a **places** section (source: GeoNames, CC BY 4.0) — Tokyo at 35.68113, 139.76706;
- a **jp-pois** section (source: `jp-ksj-n02` = 国土数値情報） — 東京駅 as `train_station` in 千代田区， with its lines and operators listed.

## Capabilities (per the site)

- Geocoding and reverse geocoding (a point → its 町丁目 town block).
- Routing.
- Datasets: world place names; Japan's addresses, postal codes, POIs and routes.

## Lab adoption note

1. **Verified place naming in gates and captions** — name emblem cells/peaks by their real 町丁目 or facility via reverse geocoding instead of hand-labelling. The lab does this in nearly every census (e.g. EXP-073's hottest cell, EXP-062's field-max building).
2. **Station/POI metadata** from official KSJ data (lines, operators) as a complement to OSM for rail pieces (EXP-072 lineage).
3. **Routing** as a candidate data source for future route-based pieces — *unevaluated*.

Standing rules still apply:

- Attribution shown wherever its data is used.
- ¥0 — it is free.
- It is a **data-prep utility, not a stage dependency** — pieces must not call it at runtime unless a future design says so explicitly.
