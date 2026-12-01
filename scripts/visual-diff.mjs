// 요청 밖 모양 변경 관문(rules/workflow.md P3): 기준 캡처와 지금 캡처를 픽셀로 견준다.
// 바뀐 경로(요청한 화면)는 판정에서 빼고 "바뀐 경로"로 따로 보인다. 그 밖의 화면에서 다른 픽셀 비율이 기준(visualDiff.threshold)을 넘으면 실패다.
// 캡처는 design-shots가 만든 폴더(manifest.json과 png)다. 결과는 <outDir>/visual-diff-<이름>/에 visual-diff.json, visual-diff.md, 다른 곳을 칠한 png.
//
//   node design-harness/scripts/visual-diff.mjs --save-baseline                      가장 최근 design-shots 결과를 기준으로 삼는다(작업 전에)
//   node design-harness/scripts/visual-diff.mjs --changed /books                     가장 최근 결과를 기준과 견준다(작업 뒤에)
//   node design-harness/scripts/visual-diff.mjs --current .design-review/after --plan  바뀐 경로를 plan-checks로 정한다
//
// 인자
//   --baseline <폴더>  기준 캡처. 기본 설정 visualDiff.baseline(.design-review/baseline)
//   --current <폴더>   지금 캡처. 기본은 outDir에서 가장 최근에 만든 design-shots 결과
//   --changed <경로>   요청한 화면 경로(여러 번). 판정에서 뺀다
//   --plan             plan-checks --json의 화면 찍기 대상을 바뀐 경로로 쓴다
//   --save-baseline    지금 캡처를 기준 폴더로 복사하고 끝낸다
//   --name, --config
// 의존성을 늘리지 않으려고 png 해독과 비교는 Playwright의 브라우저(canvas)로 한다.
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { chromium } from '@playwright/test';
import { fail, loadConfig, stamp } from './lib/harness.mjs';

const { values } = parseArgs({
  options: {
    baseline: { type: 'string' },
    current: { type: 'string' },
    changed: { type: 'string', multiple: true, default: [] },
    plan: { type: 'boolean', default: false },
    'save-baseline': { type: 'boolean', default: false },
    threshold: { type: 'string' },
    name: { type: 'string' },
    config: { type: 'string' },
  },
});
const config = loadConfig(values.config);
const outRoot = resolve(config.project?.outDir ?? '.design-review');
const baselineDir = resolve(values.baseline ?? config.visualDiff?.baseline ?? join(outRoot, 'baseline'));
const threshold = Number(values.threshold ?? config.visualDiff?.threshold ?? 0.002);

// 가장 최근 design-shots 결과(manifest.json이 있는 폴더). 기준 폴더와 다른 점검 결과 폴더는 뺀다
function latestShots() {
  if (!existsSync(outRoot)) return null;
  const dirs = readdirSync(outRoot)
    .map((n) => join(outRoot, n))
    .filter((p) => resolve(p) !== baselineDir && statSync(p).isDirectory() && existsSync(join(p, 'manifest.json')))
    .sort((a, b) => statSync(join(b, 'manifest.json')).mtimeMs - statSync(join(a, 'manifest.json')).mtimeMs);
  return dirs[0] ?? null;
}
const currentDir = values.current ? resolve(values.current) : latestShots();
if (!currentDir || !existsSync(join(currentDir, 'manifest.json'))) fail(`지금 캡처가 없습니다(${currentDir ?? outRoot}). 먼저 design-shots를 돌리거나 --current를 주세요.`);
const readManifest = (dir) => JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'));

if (values['save-baseline']) {
  rmSync(baselineDir, { recursive: true, force: true });
  await mkdir(dirname(baselineDir), { recursive: true });
  cpSync(currentDir, baselineDir, { recursive: true, filter: (src) => statSync(src).isDirectory() || /\.(png|json)$/.test(src) });
  console.log(`기준을 저장했습니다: ${relative(process.cwd(), currentDir)} → ${relative(process.cwd(), baselineDir)} (${readManifest(baselineDir).shots.length}장)`);
  process.exit(0);
}
if (!existsSync(join(baselineDir, 'manifest.json'))) fail(`기준 캡처가 없습니다: ${baselineDir}\n작업 전에 design-shots를 돌리고 visual-diff --save-baseline으로 저장하세요.`);

const changed = new Set(values.changed);
if (values.plan) {
  const r = spawnSync(process.execPath, [join(dirname(fileURLToPath(import.meta.url)), 'plan-checks.mjs'), '--json', ...(values.config ? ['--config', values.config] : [])], { encoding: 'utf8' });
  if (r.status !== 0) fail(`plan-checks를 돌리지 못했습니다: ${r.stderr}`);
  for (const t of JSON.parse(r.stdout).steps.find((s) => s.id === 'shots')?.targets ?? []) changed.add(t);
}

// 브라우저 안: 두 png(data URL)의 다른 픽셀 비율과 다른 곳을 칠한 그림
async function compare({ a, b }) {
  const load = (src) => new Promise((ok, no) => {
    const img = new Image();
    img.onload = () => ok(img);
    img.onerror = () => no(new Error('png를 읽지 못함'));
    img.src = src;
  });
  const [ia, ib] = await Promise.all([load(a), load(b)]);
  if (ia.width !== ib.width || ia.height !== ib.height) return { ratio: 1, size: [`${ia.width}x${ia.height}`, `${ib.width}x${ib.height}`], diff: null };
  const draw = (img) => {
    const c = document.createElement('canvas');
    c.width = img.width;
    c.height = img.height;
    const x = c.getContext('2d', { willReadFrequently: true });
    x.drawImage(img, 0, 0);
    return x.getImageData(0, 0, c.width, c.height);
  };
  const da = draw(ia);
  const db = draw(ib);
  const out = new ImageData(da.width, da.height);
  let differ = 0;
  for (let i = 0; i < da.data.length; i += 4) {
    const d = Math.abs(da.data[i] - db.data[i]) + Math.abs(da.data[i + 1] - db.data[i + 1]) + Math.abs(da.data[i + 2] - db.data[i + 2]);
    // 글꼴 안티에일리어싱 정도의 차이는 같다고 본다
    if (d > 24) {
      differ++;
      out.data.set([220, 38, 38, 255], i);
    } else {
      const g = (db.data[i] + db.data[i + 1] + db.data[i + 2]) / 3;
      out.data.set([g, g, g, 60], i);
    }
  }
  const c = document.createElement('canvas');
  c.width = da.width;
  c.height = da.height;
  c.getContext('2d').putImageData(out, 0, 0);
  return { ratio: differ / (da.width * da.height), size: [`${da.width}x${da.height}`], diff: differ ? c.toDataURL('image/png') : null };
}

const base = readManifest(baselineDir);
const cur = readManifest(currentDir);
const byFile = (m) => new Map(m.shots.map((s) => [s.file, s]));
const baseShots = byFile(base);
const curShots = byFile(cur);
const outDir = resolve(outRoot, `visual-diff-${values.name ?? stamp()}`);
await mkdir(outDir, { recursive: true });
const dataUrl = (file) => `data:image/png;base64,${readFileSync(file).toString('base64')}`;

const result = { baseline: relative(process.cwd(), baselineDir), current: relative(process.cwd(), currentDir), threshold, changed: [...changed], compared: [], added: [], removed: [] };
let browser;
try {
  browser = await chromium.launch();
  const page = await browser.newPage();
  for (const [file, shot] of curShots) {
    const old = baseShots.get(file);
    if (!old) {
      result.added.push({ file, id: shot.id });
      continue;
    }
    const pa = join(baselineDir, file);
    const pb = join(currentDir, file);
    if (!existsSync(pa) || !existsSync(pb)) {
      result.removed.push({ file, id: shot.id, reason: 'png 파일 없음' });
      continue;
    }
    const r = await page.evaluate(compare, { a: dataUrl(pa), b: dataUrl(pb) });
    const requested = shot.kind === 'route' && changed.has(shot.id);
    const item = { file, id: shot.id, state: shot.state ?? null, width: shot.width?.name ?? null, ratio: Number(r.ratio.toFixed(5)), size: r.size, requested, failed: !requested && r.ratio > threshold };
    if (r.diff) {
      item.diffFile = file.replace(/\.png$/, '.diff.png');
      await writeFile(join(outDir, item.diffFile), Buffer.from(r.diff.split(',')[1], 'base64'));
    }
    result.compared.push(item);
  }
  for (const [file, shot] of baseShots) if (!curShots.has(file)) result.removed.push({ file, id: shot.id, reason: '지금 캡처에 없음' });
} finally {
  await browser?.close();
}

const failed = result.compared.filter((c) => c.failed);
const pct = (n) => `${(n * 100).toFixed(2)}%`;
const L = ['# 요청 밖 모양 변경 점검', '', `- 기준: ${result.baseline}, 지금: ${result.current}, 기준값 ${pct(threshold)}`, `- 바뀐 경로(판정에서 뺌): ${result.changed.join(', ') || '없음'}`, ''];
L.push('| 캡처 | 화면 | 상태 | 폭 | 다른 픽셀 | 판정 |', '| --- | --- | --- | --- | --- | --- |');
for (const c of result.compared) L.push(`| ${c.file} | ${c.id} | ${c.state ?? '-'} | ${c.width ?? '-'} | ${c.size.length > 1 ? `크기 바뀜 ${c.size.join(' → ')}` : pct(c.ratio)} | ${c.requested ? '바뀐 경로' : c.failed ? '실패' : '같음'} |`);
if (result.added.length) L.push('', '## 기준에 없던 캡처', '', ...result.added.map((a) => `- ${a.file} (${a.id})`));
if (result.removed.length) L.push('', '## 지금 없는 캡처', '', ...result.removed.map((a) => `- ${a.file} (${a.id}): ${a.reason}`));
L.push('', failed.length ? `요청 밖 화면 ${failed.length}장이 바뀌었다. 다른 곳을 칠한 그림(*.diff.png)을 보고, 요청한 변경이면 --changed에 경로를 더하고, 아니면 되돌린다.` : '요청 밖 화면의 모양 변경이 없다.');
await writeFile(join(outDir, 'visual-diff.json'), JSON.stringify(result, null, 2));
await writeFile(join(outDir, 'visual-diff.md'), L.join('\n') + '\n');
for (const c of result.compared) console.log(`${c.file}  ${c.size.length > 1 ? '크기 바뀜' : pct(c.ratio)}  ${c.requested ? '바뀐 경로' : c.failed ? '실패' : '같음'}`);
console.log(`결과: ${outDir}`);
process.exit(failed.length ? 1 : 0);
