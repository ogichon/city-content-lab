const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const galleryDir = path.join(root, 'public/gallery');
const works = JSON.parse(fs.readFileSync(path.join(galleryDir, 'works.json'), 'utf8'));
assert.ok(Array.isArray(works), 'manifest is an array');
assert.equal(works.length, 5, 'exactly five candidates');
assert.equal(new Set(works.map(work => work.id)).size, 5, 'unique candidate IDs');
for (const work of works) {
  for (const key of ['id', 'title', 'file', 'experiment', 'technique', 'status', 'note']) {
    assert.equal(typeof work[key], 'string', `${work.id}: ${key} is a string`);
    assert.ok(work[key].trim(), `${work.id}: ${key} is not empty`);
  }
  assert.equal(work.status, 'candidate', `${work.id}: awaiting adoption`);
  assert.match(work.file, /^[a-z0-9-]+\.jpg$/, 'local JPEG filename');
  const file = path.resolve(galleryDir, work.file);
  assert.equal(path.dirname(file), galleryDir, 'image stays under public/gallery');
  const bytes = fs.readFileSync(file);
  assert.ok(bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xd8, `${work.file}: JPEG magic bytes`);
}

// Established works: 30 live pieces with a viewer stage each, plus the
// adopted EXP-025 film (no stage — it is a Blender film, not a stage).
const established = JSON.parse(fs.readFileSync(path.join(galleryDir, 'established.json'), 'utf8'));
assert.ok(Array.isArray(established), 'established manifest is an array');
assert.equal(established.length, 31, 'exactly 30 live pieces and one adopted film');
assert.equal(new Set(established.map(entry => entry.id)).size, 31, 'unique established IDs');
for (const entry of established) {
  for (const key of ['id', 'experiment', 'title', 'note', 'medium']) {
    assert.equal(typeof entry[key], 'string', `${entry.id}: ${key} is a string`);
    assert.ok(entry[key].trim(), `${entry.id}: ${key} is not empty`);
  }
}
const expectedStages = {
  'EXP-065': 'exp026-shadow-only',
  'EXP-031': 'exp031-seconds',
  'EXP-028': 'exp028-sound-front',
  'EXP-048': 'exp048-front-ring',
  'EXP-033': 'exp033-record-density',
  'EXP-034': 'exp034-storeys',
  'EXP-035': 'exp035-radius',
  'EXP-036': 'exp036-usage',
  'EXP-037': 'exp037-skyline',
  'EXP-039': 'exp039-volume-ridge',
  'EXP-040': 'exp040-two-colours',
  'EXP-041': 'exp041-volume-classes',
  'EXP-042': 'exp042-radius-usage',
  'EXP-045': 'exp045-tocho-calendar',
  'EXP-047': 'exp047-structural-looks',
  'EXP-050': 'exp050-storeys-map',
  'EXP-051': 'exp051-usage-ridge',
  'EXP-052': 'exp052-radius-ridge',
  'EXP-055': 'exp055-shinjuku-storeys',
  'EXP-056': 'exp056-tallest-map',
  'EXP-058': 'exp058-calendar-ridge',
  'EXP-059': 'exp059-lens',
  'EXP-062': 'exp062-shinjuku-tallest',
  'EXP-063': 'exp063-rim',
  'EXP-074': 'exp074-breath-gradient',
  'EXP-072': 'exp072-running-line',
  'EXP-073': 'exp073-edit-sparks',
  'EXP-077': 'exp077-bend-routes',
  'EXP-078': 'exp078-vessel-residents-relief',
  'EXP-081': 'exp081-pocket-routes',
};
const live = established.filter(entry => entry.medium === 'live');
assert.equal(live.length, 30, 'exactly 30 live pieces');
const recipeIds = new Set(
  JSON.parse(fs.readFileSync(path.join(root, 'public/recipes/index.json'), 'utf8')).recipes.map(recipe => recipe.id),
);
for (const entry of live) {
  assert.equal(entry.stage, expectedStages[entry.experiment], `${entry.experiment}: stage matches the established recipe`);
  assert.ok(recipeIds.has(entry.stage), `${entry.experiment}: stage ${entry.stage} exists in the recipe manifest`);
}
assert.deepEqual(
  Object.fromEntries(live.map(entry => [entry.experiment, entry.stage])),
  expectedStages,
  'live pieces are exactly the 30 established experiment/stage pairs',
);
const films = established.filter(entry => entry.medium === 'film');
assert.equal(films.length, 1, 'exactly one adopted film');
assert.equal(films[0].experiment, 'EXP-025', 'the adopted film is EXP-025');
assert.equal(films[0].title, '窓の数だけ', 'the adopted film is 窓の数だけ');
assert.equal(films[0].stage, undefined, 'the film has no viewer stage');

const html = fs.readFileSync(path.join(root, 'gallery.html'), 'utf8');
assert.ok(html.includes('採用候補（ユーザーの掲載判断待ち）'));
assert.ok(html.includes("fetch('./gallery/works.json')"));
assert.ok(html.includes('3D都市モデル: 国土交通省 PLATEAU.'));
assert.ok(!html.includes('採用作品はまだありません'), 'the empty-gallery claim is gone');
assert.ok(html.includes("fetch('./gallery/established.json')"));
assert.ok(html.includes('採用作品（映画）'));
assert.ok(html.includes('成立作品（ライブ）'));
assert.ok(html.includes('各ステージの読み込みには20秒ほどかかります'));
assert.ok(html.includes('開いた日の日付で姿が変わります'));
assert.ok(html.includes('成立作品を読み込めませんでした。'));
assert.ok(html.includes("image.loading = 'lazy'"));
assert.ok(html.includes('image.alt = work.title'));
assert.ok(html.includes("badge.textContent = '候補'"));
assert.ok(html.includes('候補作品を読み込めませんでした。'));
console.log('PASS: gallery manifests (five candidates, 30 established live pieces, one adopted film), and page static contracts');

assert.ok(html.includes('recipe.performance'));
assert.ok(html.includes('viewer.html?stage='));
assert.ok(html.includes('動く作品を開く'));
