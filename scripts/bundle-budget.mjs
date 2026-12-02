// 번들 예산(rules/performance.md F4): 빌드 결과의 첫 화면 js와 조각 하나의 gzip 크기를 설정 frontend.bundleBudget과 견준다.
// 빌드는 하지 않는다. 먼저 프로젝트의 빌드 명령을 돌린다. 결과는 <outDir>/bundle.json과 콘솔 표.
//
//   node design-harness/scripts/bundle-budget.mjs
//   node design-harness/scripts/bundle-budget.mjs --dir examples/sample-app/dist
//
// 첫 화면
//   vite: dist/index.html이 직접 부르는 <script src>와 <link rel="modulepreload">의 js 합
//   next: .next/build-manifest.json의 rootMainFiles와 경로별 파일(app-build-manifest.json, Next 16부터는 server/app/**/page_client-reference-manifest.js의 entryJSFiles, 없으면 pages의 _app) 가운데 가장 큰 경로의 합
// 설정: frontend.bundleBudget { dir, initialKb, chunkKb }, frontend.framework. 넘으면 끝 상태 1로 끝난다.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, relative, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { gzipSync } from 'node:zlib';

const { values } = parseArgs({
  options: {
    dir: { type: 'string' },
    framework: { type: 'string' },
    'initial-kb': { type: 'string' },
    'chunk-kb': { type: 'string' },
    config: { type: 'string' },
  },
});
const configPath = resolve(values.config ?? process.env.HARNESS_CONFIG ?? 'harness.config.json');
const config = existsSync(configPath) ? JSON.parse(readFileSync(configPath, 'utf8')) : {};
const budget = config.frontend?.bundleBudget ?? {};
const framework = values.framework ?? config.frontend?.framework ?? 'vite';
const dir = resolve(values.dir ?? budget.dir ?? (framework === 'next' ? '.next' : 'dist'));
const initialKb = Number(values['initial-kb'] ?? budget.initialKb ?? 180);
const chunkKb = Number(values['chunk-kb'] ?? budget.chunkKb ?? 120);
// 숫자가 아니면 비교가 늘 거짓이 되어 소리 없이 통과한다. 멈춘다
for (const [name, v] of [['initial-kb', initialKb], ['chunk-kb', chunkKb]]) if (!Number.isFinite(v) || v <= 0) {
  console.error(`예산 ${name} 값이 양수가 아니다: ${v}`);
  process.exit(2);
}
if (!existsSync(dir)) {
  console.error(`빌드 결과가 없습니다: ${dir}\n먼저 빌드 명령(예: npm run build)을 돌리거나 --dir을 주세요.`);
  process.exit(1);
}

const kb = (bytes) => Math.round((bytes / 1024) * 10) / 10;
const sizes = new Map();
const gz = (file) => {
  if (!sizes.has(file)) sizes.set(file, existsSync(file) ? gzipSync(readFileSync(file)).length : 0);
  return sizes.get(file);
};
const walk = (d, out = []) => {
  for (const name of readdirSync(d)) {
    const p = join(d, name);
    if (statSync(p).isDirectory()) {
      if (name !== 'cache' && name !== 'server') walk(p, out);
    } else if (/\.m?js$/.test(name)) out.push(p);
  }
  return out;
};

// App Router 경로별 첫 조각: { '/': ['static/chunks/a.js', ...] }. _not-found, _global-error 같은 내장 경로는 뺀다
function appRouteEntries(appDir) {
  const out = {};
  if (!existsSync(appDir)) return out;
  const walk = (d) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const p = join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name === 'page_client-reference-manifest.js') {
        const route = `/${relative(appDir, d).split(/[\\/]/).filter(Boolean).join('/')}`;
        if (/\/_(not-found|global-error)/.test(route)) continue;
        const m = /"entryJSFiles"\s*:\s*(\{[^}]*\})/.exec(readFileSync(p, 'utf8'));
        if (!m) continue;
        try {
          out[route] = [...new Set(Object.values(JSON.parse(m[1])).flat())];
        } catch {
          // 꼴이 바뀐 판이면 건너뛴다(rootMainFiles만 본다)
        }
      }
    }
  };
  walk(appDir);
  return out;
}

let initialFiles = [];
const notes = [];
if (framework === 'next') {
  const bm = join(dir, 'build-manifest.json');
  const am = join(dir, 'app-build-manifest.json');
  const root = existsSync(bm) ? JSON.parse(readFileSync(bm, 'utf8')) : null;
  if (!root) notes.push('build-manifest.json이 없어 첫 화면을 정하지 못했다(조각 크기만 본다).');
  else {
    const base = root.rootMainFiles ?? [];
    const routes = { ...Object.fromEntries(Object.entries(root.pages ?? {}).filter(([k]) => k === '/_app')) };
    if (existsSync(am)) Object.assign(routes, JSON.parse(readFileSync(am, 'utf8')).pages ?? {});
    // Next 16부터는 app-build-manifest.json이 없다. 경로마다 server/app/**/page_client-reference-manifest.js의
    // entryJSFiles(레이아웃과 페이지가 처음 받는 조각)를 읽는다
    else Object.assign(routes, appRouteEntries(join(dir, 'server', 'app')));
    if (Object.keys(routes).some((k) => k !== '/_app')) delete routes['/_app'];
    let best = [];
    let bestSize = -1;
    for (const [route, files] of Object.entries(routes)) {
      const set = [...new Set([...base, ...files])].filter((f) => f.endsWith('.js')).map((f) => join(dir, f));
      const size = set.reduce((s, f) => s + gz(f), 0);
      if (size > bestSize) {
        best = set;
        bestSize = size;
        notes[0] = `가장 큰 첫 화면 경로: ${route}`;
      }
    }
    initialFiles = best.length ? best : base.map((f) => join(dir, f));
  }
} else {
  const index = join(dir, 'index.html');
  if (!existsSync(index)) notes.push('index.html이 없어 첫 화면을 정하지 못했다(조각 크기만 본다).');
  else {
    const html = readFileSync(index, 'utf8');
    const refs = [...html.matchAll(/<script\b[^>]*\bsrc="([^"]+\.m?js)"/g), ...html.matchAll(/<link\b[^>]*rel="modulepreload"[^>]*href="([^"]+)"/g), ...html.matchAll(/<link\b[^>]*href="([^"]+\.m?js)"[^>]*rel="modulepreload"/g)].map((m) => m[1]);
    // 주소의 base 경로(/app/assets/x.js)는 dist 안에서 assets/x.js로 찾는다
    initialFiles = [...new Set(refs)].map((r) => {
      const clean = r.replace(/^https?:\/\/[^/]+/, '').replace(/^\.?\//, '');
      const parts = clean.split('/');
      for (let i = 0; i < parts.length; i++) {
        const p = join(dir, ...parts.slice(i));
        if (existsSync(p)) return p;
      }
      return join(dir, clean);
    });
  }
}

const chunksDir = framework === 'next' && existsSync(join(dir, 'static', 'chunks')) ? join(dir, 'static', 'chunks') : dir;
const chunks = walk(chunksDir).map((f) => ({ file: relative(dir, f).replaceAll('\\', '/'), gzipKb: kb(gz(f)) })).sort((a, b) => b.gzipKb - a.gzipKb);
const initial = { files: initialFiles.map((f) => ({ file: relative(dir, f).replaceAll('\\', '/'), gzipKb: kb(gz(f)) })), gzipKb: kb(initialFiles.reduce((s, f) => s + gz(f), 0)) };
const fails = [];
if (initialFiles.length && initial.gzipKb > initialKb) fails.push({ id: 'F4', what: `첫 화면 js ${initial.gzipKb}KB가 예산 ${initialKb}KB를 넘음` });
for (const c of chunks) if (c.gzipKb > chunkKb) fails.push({ id: 'F4', what: `조각 ${c.file} ${c.gzipKb}KB가 예산 ${chunkKb}KB를 넘음` });

const result = { createdAt: new Date().toISOString(), framework, dir: relative(process.cwd(), dir).replaceAll('\\', '/'), budget: { initialKb, chunkKb }, initial, chunks, fails, notes };
const outRoot = resolve(config.project?.outDir ?? '.design-review');
await mkdir(outRoot, { recursive: true });
await writeFile(join(outRoot, 'bundle.json'), JSON.stringify(result, null, 2));
console.log(`번들 예산 (${framework}, ${result.dir}, gzip)`);
console.log(`첫 화면: ${initial.gzipKb}KB / 예산 ${initialKb}KB  (${initial.files.length}개 파일)`);
for (const c of chunks.slice(0, 10)) console.log(`  ${c.gzipKb > chunkKb ? '넘음' : '    '} ${String(c.gzipKb).padStart(7)}KB  ${c.file}`);
for (const n of notes) console.log(`참고: ${n}`);
for (const f of fails) console.log(`실패 ${f.id} ${f.what}`);
console.log(`결과: ${join(outRoot, 'bundle.json')}`);
process.exit(fails.length ? 1 : 0);
