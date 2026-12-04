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

## 活用アイデア（2026-12-04、Neon＝agy と GPT＝Codex gpt-6-astra の独立提案＋監督判断）

同じ検証済み事実のブリーフを Neon（agy）と GPT（Codex gpt-6-astra）に独立に渡し、活用案を出させた。両者の一致点と、監督（Muse）の処分を記録する。

1. **象徴点の自動名付け＋ゲート票** — bake／ゲート時に、象徴セルや頂点をオフラインコピーから逆ジオコーディングし、町丁目・人口・世帯・近傍 POI を候補として付ける。ただしこれは**候補票であって同定ではない**：POI の名前は建物の名前ではない（両者とも指摘）。建物の同定には引き続き PLATEAU 側の裏取りが要る。この形で、データ準備の標準パターンとして採用する。
2. **『器と住人』**（GPT 案では『大きな街、少ない住人』）— 町丁目ごとの PLATEAU 建物量（体積・マス）対 国勢調査の居住人口。物理の街と、生きられた街の対比。種になる実測：丸の内1丁目は人口 10・世帯 10 に対し、押上1丁目は 2,200。系譜は EXP-074（昼夜の人流）× EXP-062（建物マス）。ゲート条件：対比が実在の町丁目地理のまま画面で読めること。町丁目の人口を個別の建物へ按分しない。
3. **経路の乖離系（EXP-072 の発展）** — 『直線では届かない』（直線距離 vs 徒歩経路）、『徒歩と車のねじれ』（徒歩 vs 車の乖離）、『分断された徒歩圏』（鉄道・河川・巨大街区に切られる駅勢圏）。ゲート条件：迂回が、ステージ上に見える 3D の街並みによって**説明できる**こと。経路は ODbL — 表示面に出典を出す。データ源の違い（徒歩＝OSM、車＝Overture）を交通規則の違いと誤読しない。
4. **snapshot-diff のテーマ発掘**（週次の POI／住所差分 → EXP-073 の系譜）と**飲食許可レイヤーのピース** — どちらも、EXP-073 のインポート問題と同種の「上流データのノイズ分離」問題を抱える。ゲートではまず、データ保守による変化と現実の変化を分離すること。
5. **** ステージからのランタイム呼び出し（SLA がなく、ピースは静的 bake が原則）。POI 件数を「賑わい」と読むこと、経路を実際の人流と読むこと。どの都市でも成立するテンプレートピース（PLATEAU 必然性を満たさない）。
