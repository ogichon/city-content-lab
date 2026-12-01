# Stage-start anomaly — investigation verdict, fix, and operational rule

Date: 2026-12-01. Trigger: EXP-026 / EXP-027 / EXP-028 visual CHECKs
repeatedly observed, on first load after a fresh deploy, the stage
showing the WRONG piece (exp022 沈む街, pure black) for ~60–129 s until
a reload, and separately a black screen whose probe read only
"probe init". These are two different symptoms with two different
causes. Conflating them wasted verification time; this file separates
them and pins the fix.

## Symptom A — wrong stage (wrong piece plays)

### Verdict

Stale JS bundle × silent recipe fallback. Not a race.

A browser (or CDN / service cache) holding the previous deploy's
bundle does not contain a newly added recipe id. Stage mode resolved
the requested id through a lookup that silently substituted the first
recipe when the id was not found, so the old bundle happily played
the wrong piece — with its correct title, caption and probe — and
nothing on screen said the requested piece was missing.

### Evidence (pre-fix line numbers)

- `src/recipes.ts:297-299` — `getRecipe(id)`:
  `return RECIPES.find((r) => r.id === id) ?? RECIPES[0];`
  `RECIPES[0]` is `exp022-sink-core` （沈む街）, which is exactly the
  piece the CHECK sessions kept seeing instead of the requested one.
- `src/viewer.ts:35` (pre-fix) — the stage path resolved the recipe
  with that same fallback:
  `const recipe = getRecipe(params.get("stage") ?? params.get("recipe"));`
  No found/not-found distinction existed anywhere in the stage path.
- The viewer never fetches `public/recipes/index.json`: recipes are
  bundled into the viewer JS at build time (`grep -n "index.json"
  src/viewer.ts src/recipes.ts` → no hits; no `fetch(` of the manifest
  in either file). The manifest is a durable record / test mirror,
  not a runtime input. (This is why a manifest check cannot prove
  what the viewer will play — see the operational rule below.)
- `src/viewer.ts:368-377` (pre-fix; the 1 s probe interval, now at
  ~line 395-404) — the 5 s watchdog:
  `if (!stageStarted && probeSecs >= 5) beginStage();`
  `beginStage` plays whatever recipe was already resolved at line 35.
  The watchdog did not choose the wrong piece; it force-started the
  already-wrongly-resolved one after 5 s, which is why the wrong
  stage appeared promptly and stably rather than flickering.

### Correction to earlier records

EXP-027.md described this as a "stage-start race". That phrasing is
superseded by this verdict: there is no race — resolution is
deterministic, and on a stale bundle it deterministically resolves
to the wrong recipe. EXP-026.md / EXP-028.md observations of a wrong
first-load stage should be read with this cause.

## Symptom B — black screen + "probe init"

### Verdict

A different, by-design loading state. Not the same cause as A.

The on-screen probe element is created at stage setup with the
literal text `probe init`, and the probe updater (the 1 s interval
that rewrites `#stage-probe` with seconds / frames / run-wait state)
is registered only after full initialisation completes — after
`view.init()`, scene, layers and handlers are all set up. Until then
the page can sit black (background `#06080e`, tiles not yet streamed)
with the probe frozen at `probe init`. Heavy LOD2 tilesets make this
window long. It resolves by waiting / reloading once tiles arrive;
it does not indicate the wrong recipe, and the recipe fix below does
not change it. A CHECK that sees only `probe init` has measured the
loading state, not the piece.

## The fix (2026-12-01)

- `src/recipes.ts` — added `getRecipeOrNull(id): Recipe | null`
  (strict lookup, `null` for a missing or null id). `getRecipe` is
  unchanged: its `RECIPES[0]` fallback remains for non-stage callers,
  whose existing tests pin that behaviour.
- `src/viewer.ts` — the stage/recipe resolution now checks the strict
  lookup first (post-fix `src/viewer.ts:42-58`): if a `stage` or
  `recipe` id was explicitly requested and `getRecipeOrNull` returns
  `null`, `main()`:
  - sets `document.title` to `CITY CONTENT LAB — unknown stage: <id>`,
  - sets the `#status` line (and `window.__status`) to
    `unknown stage: <id>`,
  - sets `#recipe-title` / `#note` to the same message,
  - appends `#stage-caption` and `#stage-probe` elements carrying the
    message — these are the elements a stage screenshot captures even
    though stage mode hides `#ui`,
  - sets `window.__stageError` to the message,
  - and returns without creating a scene or starting any stage.
  With no `stage`/`recipe` param, behaviour is unchanged.
- `scripts/test-viewer.cjs` — pins the contract against the real
  module: `getRecipeOrNull('unknown') === null`,
  `getRecipeOrNull(null) === null`, every real id resolves to itself,
  an unknown id never equals `RECIPES[0]`, and static checks that the
  viewer performs the strict check (with the `unknown stage:` message)
  before the fallback resolution. Existing `getRecipe` fallback
  assertions are kept, pinning the non-stage behaviour.

Effect: on a stale bundle, a CHECK now fails loudly and visibly as
`unknown stage: <id>` instead of silently certifying the wrong piece.

## Operational rule for future visual CHECKs

Before a CHECK session, prove the deployed viewer bundle itself is
the new one — in this order:

1. Fetch the live `viewer.html`.
2. Extract its hashed bundle URL (`assets/viewer-<hash>.js`).
3. Fetch that bundle and grep it for BOTH:
   - the target recipe id (e.g. `exp028-sound-front`), AND
   - a distinctive new constant of the change under test (a new
     string / value that only the new code contains).
4. Only then open the stage URL, with a hard reload.

A manifest (`public/recipes/index.json`) check alone does NOT
establish that the viewer runs the new code: the viewer bundles its
recipes and never fetches the manifest, so a fresh manifest can sit
next to a stale bundle. Likewise, numerous consistent observations
of the old piece do not make a verdict about the new one — if every
observation shares only the old marker, the artifact under test was
stale (see also the `verify_measured_artifact` skill).

If the stage shows `unknown stage: <id>`, the bundle is stale:
do not record a creative verdict; refresh the deploy/cache and
re-run the CHECK from step 1.

## 追補（2026-12-01、EXP-029 のプリフライトで判明）

運用ルールの grep 対象について訂正: レシピ ID は viewer 本体チャンクではなく、別チャンク `assets/recipes-<hash>.js` に収録されている（viewer.html が参照する全 JS を対象にすること）。EXP-029 のプリフライトでは、viewer チャンク側の機構マーカー（auditVanishedCounts 等）と recipes チャンク側のレシピ ID の両方を確認してから CHECK を開始し、誤判定なく判定できた。
