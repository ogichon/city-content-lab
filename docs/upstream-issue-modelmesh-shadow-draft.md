# DRAFT — NOT FILED

> **Status: DRAFT. This issue has NOT been filed anywhere. It is awaiting the repository owner's approval before submission to the Navara / Re:Earth Web SDK maintainers.**
> Prepared 2026-12-01 from the diagnostic record in `docs/experiments/EXP-026.md` (CITY CONTENT LAB, experiment EXP-026).

---

## Suggested issue title

**3D Tiles model layers (`ModelMesh`) cast no shadows, while terrain (`TileMesh`) shadows work — is `ModelMesh` shadow casting a known limitation?**

## Environment

- SDK: `@navaramap/three` **0.2.1**, as bundled and consumed by our application (CITY CONTENT LAB, a Re:Earth/Navara-based viewer for PLATEAU 3D city models).
- Layer types involved:
  - **Caster (not working):** 3D Tiles `model` layer (`ModelMaterial_2` / `ModelMesh`), PLATEAU LOD2 building tilesets (Chiyoda/Chuo wards, Tokyo).
  - **Receiver:** terrain layer (`TileMesh`) with photographic raster, `receiveShadow: true`.
  - **Working reference:** terrain self-shadowing via `TileMesh` (see "External working example" below).
- Lighting: directional sun via `view.atmosphere.date`, `ThreeView({ shadow: true })`, CSM enabled with SDK defaults.

## What we are trying to do

A piece in which the buildings themselves are invisible and only their real shadows remain on the photographic ground: the 3D Tiles model layer is set to `opacity: 0` + `transparent: true` with `castShadow: true`, while the terrain receives the shadows. The sun time is swept (14:45 → 16:35 JST) by writing `view.atmosphere.date` each frame, so the shadows should lengthen and crawl eastward.

Making a mesh invisible via the colour pass while keeping its shadow is a standard technique in three.js-style pipelines, and the layer API exposes `castShadow` / `opacity` / `transparent` / `depthWrite` as independent properties on `ModelMaterial_2`, so we expected this to work.

## Observed behaviour

Verified in a real Chrome session against the deployed build:

- The model layer's invisibility works: buildings are not drawn, and the photographic ground remains fully readable.
- The sun sweep works: overall scene brightness follows `atmosphere.date` (mean luminance 0.301 → 0.169 over ~100 s, with low-sun golden highlights late in the sweep).
- **Building shadows do not appear at all.** At a sun elevation of about +20°, the Marunouchi tower cluster should cast shadows 300–500 m long. What is visible instead is only a few small dark-blue smudges at building corners in northern Marunouchi — nothing resembling building-shaped shadows, and no shadow movement or lengthening during the sweep.
- In other words: everything driven through the colour pass and the atmosphere behaves correctly; only the tile shadow pass produces (almost) nothing.

### External working example (terrain casters work)

In humo's "Day 17" piece from 30DayMapChallenge 2026 (public source: `github.com/humo-tech/30DayMapChallenge2026`, `app/maps/day17.vue`), terrain shadows work correctly on the same SDK generation: a Mapterhorn DEM terrain layer with `castShadow: true, receiveShadow: true` under `addLight({ sun: { intensity: 3, castShadow: true } })` and `ThreeView({ shadow: true })` self-shadows convincingly while `view.atmosphere.date` is swept. The difference from our failing case is the caster class: his casters are terrain (`TileMesh`); ours are 3D Tiles buildings (`ModelMesh`).

## Code evidence from our diagnosis

We spent one time-boxed diagnostic pass reading the bundled SDK (0.2.1 dist) rather than guessing. Our prime suspect:

**`ModelMesh` is the only RTE mesh class with no `onBeforeShadow` assignment.**

- In the bundle, `onBeforeShadow` is assigned by `TileMesh` and `PolygonMesh` (both install a wrapper that updates the RTE uniforms for the shadow camera when `useRTE` is on), and by polygon outline meshes. There is **no** such assignment for `ModelMesh` (3D Tiles); only the `Object3D` no-op default exists.
- Tile vertex shaders reconstruct world positions relative to the **main camera's** uniforms (`position_3d_high - u_cameraPositionHigh`, etc.). If, during the shadow pass, those uniforms still describe the main camera — because nothing updates them for the shadow camera on `ModelMesh` — casters would land kilometres away from where the shadow camera expects them, i.e. outside the cascade frustums, and cast nothing.
- This is consistent with every observation: terrain (`TileMesh`, which has the updater) shadows work; tile buildings (`ModelMesh`, which lacks it) do not; the colour pass and brightness sweep are unaffected.

A secondary unknown we could not resolve by reading: whether the bundled renderer's shadow-map pass actually honours `customDepthMaterial` could not be traced through the renamed internals (`customDepthMaterial` appears only in the `Object3D` definition and in `ModelMesh.initDepthMaterial`).

### Hypotheses we rejected — with evidence (so they don't need re-walking)

1. **"Layer `opacity: 0` kills the depth pass" — rejected.** The shadow depth material is created at tile setup as a clone of the colour material (`ModelMesh.initDepthMaterial` → `shadowDepthMaterial`), and layer-level `opacity` / `transparent` / `depthWrite` are applied to the colour material only, via the enhancer path. The clone keeps its creation-time values (`opacity 1`, `transparent false`, `depthWrite true`).
2. **"Per-feature (batch) alpha discards the depth fragments" — rejected.** The depth fragment shader does run a batch-opacity discard (`USE_BATCH_SHOW_OPACITY`, discard when `vOpacity <= 0.0`) before the depth write, but we deliberately keep per-feature opacity at 1 (invisibility is done purely at layer level). The fact that all buildings render normally in the colour pass in our other recipes proves the varying is 1; the clone is registered into the batch texture group and its defines are synchronised.
3. **"`castShadow` never reaches the meshes / timing issue" — rejected.** `ModelMesh._update` assigns `t.castShadow = !!e.castShadow` to child meshes from the same props object as `opacity`. Since the opacity-0 invisibility demonstrably took effect in the failing build, `castShadow` necessarily arrived through the same update; both travel the same path for asynchronously created tiles, so no timing split is possible.
4. **"CSM coverage / intensity is insufficient" — rejected.** three-csm defaults in the bundle are ample for our framing: 4 cascades, 2048² maps, far 5000, margin 200, shadow camera far = 2·radius + margin. Our camera distances are 520–1400 m. We also found no `shadowIntensity` intervention in the layer descs.
5. **"Transparent meshes are excluded from the shadow pass" — rejected.** The shadow pass renders the globe + mrt + opaque scenes every frame (`renderPassOrchestrator`). A tile mesh's pass key is `"opaque"` or `"mrt"` (via `effectIds`); `getPassKey` has no branch on material `transparent`, so scene placement does not change with transparency.

Two remediation routes from the application side are also closed, for the record:

- `colorWrite` is not a property of `ModelMaterial_2` and cannot be set through the public layer API.
- Replacing the depth material is unreachable through the layer API — and would be wrong anyway: tile vertices use RTE `position_3d_high/low` attributes that a plain `MeshDepthMaterial` cannot transform (which is presumably why the custom depth material exists).

## Diagnostic we have NOT run (would discriminate caster-side vs receive-side)

The view exposes `shadowMapViewersEnabled` (`three/dist/index.d.ts:11420`). Enabling it in a diagnostic build and inspecting the cascade shadow maps would settle the side of the failure:

- Building-shaped depth **present** in the shadow maps ⇒ the problem is on the receive side.
- Shadow maps **empty** of building depth ⇒ caster side, consistent with the `onBeforeShadow` suspect above.

We have not run this yet; we are happy to run it and share the captures if that would help.

## Minimal reproduction sketch

```ts
// 3D Tiles model layer: invisible buildings that should still cast
tilesLayer({
  model: {
    castShadow: true,
    transparent: true,
    opacity: 0,
    depthWrite: false,
  },
  // per-feature style keeps opacity at 1 for every feature
});

// Terrain receives
terrainLayer({ castShadow: true, receiveShadow: true });

// Sun with shadows, time swept per frame
new ThreeView({ shadow: true });
view.atmosphere.date = someAfternoonDate; // e.g. sun elevation ≈ +20°
```

Expected: building-shaped shadows on the terrain, lengthening as the date is swept toward evening.
Actual: no building shadows (only a few small smudges at building corners); terrain self-shadowing in the same setup works.

## What we are asking

- Is shadow casting from 3D Tiles model layers (`ModelMesh`) a **known limitation** in 0.2.1, or is this an unexpected defect?
- If it is a defect, does the missing `onBeforeShadow` RTE-uniform update on `ModelMesh` match your internal understanding of the cause?
- Is `ModelMesh` shadow support **planned** for a later SDK version? (If it has already changed after 0.2.1, a pointer to the relevant version would be equally helpful.)

We are happy to provide the diagnostic shadow-map captures described above, a live reproduction URL, or any further detail from our experiment record (EXP-026). Thank you for the SDK and for your time — the terrain-shadow path works beautifully, which is exactly why we would love the tile path to join it.
