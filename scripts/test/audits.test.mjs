import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { colorTokenNames, judgeSlop } from '../lib/slop.mjs';

// 번들 예산, 검색 노출, 디자인 안티패턴 측정, 요청 밖 모양 변경 점검을 실제로 돌려 본다.
// 브라우저가 필요한 시험은 Playwright chromium이 없으면 건너뛴다.
const scripts = fileURLToPath(new URL('..', import.meta.url));
let dir;
const write = (rel, text) => {
  mkdirSync(dirname(join(dir, rel)), { recursive: true });
  writeFileSync(join(dir, rel), text);
};
const run = (script, ...args) => spawnSync(process.execPath, [join(scripts, script), ...args], { cwd: dir, encoding: 'utf8' });
// 시험 프로세스 안의 화면 서버가 응답하려면 자식 프로세스를 기다리는 동안 이벤트 루프가 돌아야 한다(spawnSync는 막는다)
const runAsync = (script, ...args) => new Promise((ok) => {
  const child = spawn(process.execPath, [join(scripts, script), ...args], { cwd: dir });
  let stdout = '';
  let stderr = '';
  child.stdout.on('data', (d) => (stdout += d));
  child.stderr.on('data', (d) => (stderr += d));
  child.on('close', (status) => ok({ status, stdout, stderr }));
});

let hasBrowser = false;
try {
  const { chromium } = await import('@playwright/test');
  hasBrowser = existsSync(chromium.executablePath());
} catch {
  hasBrowser = false;
}

before(() => {
  dir = mkdtempSync(join(tmpdir(), 'design-audits-'));
});
after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }));

test('번들 예산: index.html이 부르는 js의 gzip 합과 조각 크기를 예산과 견준다', () => {
  // 압축이 잘 안 되는 큰 조각 하나와 작은 첫 화면 조각
  const noise = Array.from({ length: 60000 }, (_, i) => ((i * 2654435761) >>> 0).toString(36)).join('');
  write('dist/index.html', '<!doctype html><script type="module" crossorigin src="/assets/index-a1.js"></script><link rel="modulepreload" crossorigin href="/assets/vendor-b2.js">');
  write('dist/assets/index-a1.js', 'console.log("app");'.repeat(50));
  write('dist/assets/vendor-b2.js', 'export const v = 1;'.repeat(50));
  write('dist/assets/BooksPage-c3.js', `export const x = "${noise}";`);
  write('harness.config.json', JSON.stringify({ project: { outDir: '.design-review' }, frontend: { framework: 'vite', bundleBudget: { dir: 'dist', initialKb: 180, chunkKb: 50 } } }));
  const r = run('bundle-budget.mjs');
  assert.equal(r.status, 1, r.stdout + r.stderr);
  const result = JSON.parse(readFileSync(join(dir, '.design-review/bundle.json'), 'utf8'));
  assert.deepEqual(result.initial.files.map((f) => f.file).sort(), ['assets/index-a1.js', 'assets/vendor-b2.js']);
  assert.ok(result.initial.gzipKb < 1);
  assert.equal(result.fails.length, 1);
  assert.match(result.fails[0].what, /BooksPage-c3\.js/);
  // 예산을 올리면 통과한다
  assert.equal(run('bundle-budget.mjs', '--chunk-kb', '5000').status, 0);
  // 빌드 결과가 없으면 알린다
  const missing = run('bundle-budget.mjs', '--dir', 'nope');
  assert.equal(missing.status, 1);
  assert.match(missing.stderr, /빌드 결과가 없습니다/);
});

test('번들 예산(Next 16): app-build-manifest.json이 없으면 경로별 client-reference-manifest의 첫 조각을 더한다', () => {
  const n = 'next16';
  write(`${n}/.next/build-manifest.json`, JSON.stringify({ pages: { '/_app': [] }, rootMainFiles: ['static/chunks/main.js'], polyfillFiles: ['static/chunks/poly.js'] }));
  const manifest = (route, entries) => `globalThis.__RSC_MANIFEST = globalThis.__RSC_MANIFEST || {};\nglobalThis.__RSC_MANIFEST["${route}"] = {"clientModules":{},"entryJSFiles":${JSON.stringify(entries)}};`;
  write(`${n}/.next/server/app/page_client-reference-manifest.js`, manifest('/page', { '[project]/src/app/layout': ['static/chunks/layout.js'], '[project]/src/app/page': ['static/chunks/layout.js', 'static/chunks/home.js'] }));
  write(`${n}/.next/server/app/todos/page_client-reference-manifest.js`, manifest('/todos/page', { '[project]/src/app/todos/page': ['static/chunks/todos.js'] }));
  write(`${n}/.next/server/app/_not-found/page_client-reference-manifest.js`, manifest('/_not-found/page', { x: ['static/chunks/huge.js'] }));
  write(`${n}/.next/static/chunks/main.js`, 'm'.repeat(100));
  write(`${n}/.next/static/chunks/layout.js`, 'l'.repeat(100));
  write(`${n}/.next/static/chunks/home.js`, 'h'.repeat(100));
  write(`${n}/.next/static/chunks/todos.js`, Array.from({ length: 3000 }, (_, i) => i.toString(36)).join(','));
  write(`${n}/.next/static/chunks/huge.js`, Array.from({ length: 30000 }, (_, i) => i.toString(36)).join(','));
  write(`${n}/.next/static/chunks/poly.js`, 'p');
  write(`${n}/harness.config.json`, JSON.stringify({ project: { outDir: '.design-review' }, frontend: { framework: 'next', bundleBudget: { dir: '.next', initialKb: 180, chunkKb: 500 } } }));
  const r = spawnSync(process.execPath, [join(scripts, 'bundle-budget.mjs')], { cwd: join(dir, n), encoding: 'utf8' });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const result = JSON.parse(readFileSync(join(dir, n, '.design-review/bundle.json'), 'utf8'));
  // 가장 큰 경로는 /todos. 내장 경로(_not-found)와 nomodule 폴리필은 첫 화면에 넣지 않는다
  assert.deepEqual(result.initial.files.map((f) => f.file.split(/[\\/]/).pop()).sort(), ['main.js', 'todos.js']);
  assert.match(r.stdout, /가장 큰 첫 화면 경로: \/todos/);
  assert.doesNotMatch(r.stdout, /\/_app/);
});

test('디자인 안티패턴 판정: 기준을 넘는 측정값만 실패로 내고 번호를 붙인다', () => {
  const zero = { count: 0, examples: [] };
  const metrics = { tokens: 3, gradient: { count: 1, examples: ['h1'] }, clipText: zero, backdrop: zero, accentBorder: zero, shadowed: { count: 6, examples: [] }, cardDepth: { count: 2, examples: ['div'] }, fontSizes: { count: 7, examples: [] }, fontWeights: zero, radii: zero, offTokenColors: zero, emoji: zero, uppercaseLabel: zero, iconLabels: { count: 4, total: 5, ratio: 0.8, examples: [] }, hoverTransform: zero, centered: zero, transitionAll: { count: 2, examples: [] } };
  const { fails, warns } = judgeSlop(metrics, {});
  assert.deepEqual(fails.map((f) => f.key).sort(), ['cardDepth', 'gradient', 'iconLabels']);
  assert.equal(fails.find((f) => f.key === 'gradient').id, 'X1');
  assert.deepEqual(warns.map((w) => w.key), ['transitionAll']);
  // 팀이 카드 깊이를 2까지 허용하면 그 항목은 실패가 아니다
  assert.ok(!judgeSlop(metrics, { maxCardDepth: 2 }).fails.some((f) => f.key === 'cardDepth'));
  assert.deepEqual(colorTokenNames('@theme {\n  --color-ink: #111;\n  --color-primary-soft: #eef;\n  --spacing-x: 1rem;\n}'), ['--color-ink', '#111', '--color-primary-soft', '#eef']);
  // create-next-app 기본 globals.css: @theme inline은 실행 중에 --color-*를 남기지 않으니 가리키는 변수를 함께 낸다
  assert.deepEqual(colorTokenNames(':root {\n  --background: #ffffff;\n}\n@theme inline {\n  --color-background: var(--background);\n  --color-brand: var(--brand, #00f); /* 주색 */\n}'), ['--color-background', '--background', '--color-brand', '--brand']);
});

test('디자인 안티패턴 판정: 랜딩 경로는 taste-skill과 부딪히는 항목을 참고로 돌리고, 그라데이션 글자와 이모지는 실패로 둔다', async () => {
  const { LANDING_RELAX } = await import('../lib/slop.mjs');
  const zero = { count: 0, examples: [] };
  const one = { count: 1, examples: ['x'] };
  const m = { tokens: 3, gradient: one, clipText: one, backdrop: one, accentBorder: zero, shadowed: { count: 9, examples: [] }, cardDepth: { count: 2, examples: [] }, fontSizes: zero, fontWeights: zero, radii: { count: 6, examples: [] }, offTokenColors: zero, emoji: one, uppercaseLabel: zero, iconLabels: { count: 0, total: 0, ratio: 0, examples: [] }, hoverTransform: one, centered: zero, transitionAll: one, primaryButtons: { count: -1, examples: [] } };
  const app = judgeSlop(m);
  assert.deepEqual(app.fails.map((f) => f.key).sort(), ['backdrop', 'cardDepth', 'clipText', 'emoji', 'gradient', 'hoverTransform', 'radii', 'shadowed']);
  const landing = judgeSlop(m, { relax: LANDING_RELAX });
  assert.deepEqual(landing.fails.map((f) => f.key).sort(), ['clipText', 'emoji']);
  assert.ok(landing.warns.some((w) => w.key === 'hoverTransform' && /랜딩 예외/.test(w.what)));
});

test('디자인 안티패턴 판정: 주 단추가 기준(1개)을 넘으면 X18, 선택자를 정하지 않았으면(-1) 보지 않는다', () => {
  const zero = { count: 0, examples: [] };
  const base = { tokens: 3, gradient: zero, clipText: zero, backdrop: zero, accentBorder: zero, shadowed: zero, cardDepth: zero, fontSizes: zero, fontWeights: zero, radii: zero, offTokenColors: zero, emoji: zero, uppercaseLabel: zero, iconLabels: { count: 0, total: 0, ratio: 0, examples: [] }, hoverTransform: zero, centered: zero, transitionAll: zero };
  assert.ok(judgeSlop({ ...base, primaryButtons: { count: 3, examples: ['a', 'b', 'c'] } }).fails.some((f) => f.key === 'primaryButtons' && f.id === 'X18'));
  assert.equal(judgeSlop({ ...base, primaryButtons: { count: 1, examples: [] } }).fails.length, 0);
  assert.equal(judgeSlop({ ...base, primaryButtons: { count: -1, examples: [] } }).fails.length, 0);
});

test('검색 노출(--file): 메타가 다 있는 HTML은 통과하고, 빠진 HTML과 중복 title은 실패한다', { skip: !hasBrowser && 'Playwright chromium 없음' }, () => {
  const good = (path, title) => `<!doctype html><html lang="ko"><head><title>${title}</title>
<meta name="description" content="${title}: 대여 현황과 반납 예정일을 한 화면에서 보고 연체된 대여를 바로 찾을 수 있는 관리 화면이다.">
<link rel="canonical" href="https://example.com${path}">
<meta property="og:title" content="${title}"><meta property="og:description" content="도서 대여 현황"><meta property="og:image" content="https://example.com/og.png"><meta property="og:url" content="https://example.com${path}">
<meta name="twitter:card" content="summary_large_image">
<script type="application/ld+json">{"@context":"https://schema.org","@type":"WebPage","name":"${title}"}</script>
</head><body><h1>${title}</h1></body></html>`;
  write('good-a.html', good('/a', '도서 대여 현황 | 도서관'));
  write('good-b.html', good('/b', '회원 목록과 등급 | 도서관'));
  write('bad.html', '<!doctype html><html><head><title>홈</title><script type="application/ld+json">{bad json}</script></head><body><h1>a</h1><h1>b</h1></body></html>');
  write('dup.html', good('/c', '도서 대여 현황 | 도서관'));
  // create-next-app이 넣은 문구가 남은 페이지: 길이는 기준 안이어도 실패
  write('gen.html', good('/d', 'Create Next App').replace(/<meta name="description" content="[^"]*">/, '<meta name="description" content="Generated by create next app">'));
  const ok = run('seo-audit.mjs', '--file', 'good-a.html', '--file', 'good-b.html', '--name', 'ok');
  assert.equal(ok.status, 0, ok.stdout + ok.stderr);
  const bad = run('seo-audit.mjs', '--file', 'good-a.html', '--file', 'bad.html', '--file', 'dup.html', '--name', 'bad');
  assert.equal(bad.status, 1);
  const result = JSON.parse(readFileSync(join(dir, '.design-review/seo-bad/seo.json'), 'utf8'));
  const page = (name) => result.pages.find((p) => p.path === name);
  const whats = page('bad.html').fails.map((f) => f.what).join('\n');
  for (const re of [/title 길이/, /description 없음/, /canonical 없음/, /Open Graph 빠짐/, /twitter:card/, /<html lang> 없음/, /h1이 2개/, /JSON-LD를 읽지 못함/]) assert.match(whats, re);
  assert.ok(page('dup.html').fails.some((f) => /title가 2개 경로에서 같음/.test(f.what)), '경로 사이 title 중복');
  assert.ok(page('good-a.html').fails.some((f) => /title가 2개 경로에서 같음/.test(f.what)));
  const gen = run('seo-audit.mjs', '--file', 'gen.html', '--name', 'gen');
  assert.equal(gen.status, 1);
  const genWhats = JSON.parse(readFileSync(join(dir, '.design-review/seo-gen/seo.json'), 'utf8')).pages[0].fails.map((f) => f.what).join('\n');
  assert.match(genWhats, /title가 프로젝트 생성기 기본 문구/);
  assert.match(genWhats, /description가 프로젝트 생성기 기본 문구/);
});

// 시험용 화면 서버: 경로마다 다른 HTML
async function serve(pages) {
  const server = createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    const body = pages[url.pathname];
    if (body === undefined) {
      res.writeHead(404).end();
      return;
    }
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(typeof body === 'function' ? body(url) : body);
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  return { server, base: `http://127.0.0.1:${server.address().port}` };
}

const TOKENS = ':root { --color-ink: #1b2430; --color-surface: #ffffff; --color-canvas: #f6f7f9; --color-line: #d8e0e8; --color-primary: #175cd3; }';
const CLEAN = `<!doctype html><html lang="ko"><head><style>${TOKENS} body{margin:0;font:14px sans-serif;color:var(--color-ink);background:var(--color-canvas)} .card{background:var(--color-surface);border:1px solid var(--color-line);border-radius:8px;padding:16px;width:600px} button{font:inherit;color:var(--color-ink);background:var(--color-surface);border:1px solid var(--color-line);border-radius:6px}</style></head>
<body><main><h1>도서</h1><div class="card"><p>대여 가능한 책 목록</p><button>초기화</button></div></main></body></html>`;
const SLOPPY = `<!doctype html><html lang="ko"><head><style>${TOKENS} body{margin:0;font:14px sans-serif;color:var(--color-ink);background:var(--color-canvas)}
.hero{background:linear-gradient(90deg,#7c3aed,#2563eb);padding:24px;width:700px}
.glass{backdrop-filter:blur(8px);background:rgba(255,255,255,.6);padding:16px}
.card{background:#fff;border:1px solid #e5e7eb;box-shadow:0 10px 15px rgba(0,0,0,.1);border-radius:16px;padding:16px;width:600px;min-height:80px}
.accent{border-left:4px solid #6366f1;background:#fff;padding:12px;width:500px}
.eyebrow{text-transform:uppercase;letter-spacing:.1em;font-size:11px}
.lift:hover{transform:translateY(-2px)}
.fancy{color:#9333ea}</style></head>
<body><main><div class="hero"><p class="eyebrow">Overview</p><h1>대시보드 🚀</h1></div><div class="glass">유리</div>
<div class="card lift"><div class="card"><p class="fancy">카드 안 카드</p></div></div><div class="accent">왼쪽 막대</div></main></body></html>`;

test('디자인 안티패턴 측정: 깨끗한 화면은 통과하고, slop 화면은 항목마다 잡는다', { skip: !hasBrowser && 'Playwright chromium 없음' }, async () => {
  const { server, base } = await serve({ '/clean': CLEAN, '/sloppy': SLOPPY });
  try {
    write('src/styles/tokens.css', TOKENS);
    write('harness.config.json', JSON.stringify({
      project: { language: 'ko', outDir: '.design-review' }, devServer: { baseUrl: base, readyPath: '/clean' }, persona: { method: 'none' },
      routes: { list: [{ path: '/clean' }, { path: '/sloppy' }] }, tokens: { file: 'src/styles/tokens.css' },
      widths: [{ name: 'wide', width: 1280, height: 800 }], shotWidths: ['wide'], slop: { maxCenteredBlocks: 2 },
    }));
    const clean = await runAsync('slop-audit.mjs', '--route', '^/clean$', '--name', 'clean');
    assert.equal(clean.status, 0, clean.stdout + clean.stderr);
    const sloppy = await runAsync('slop-audit.mjs', '--route', '^/sloppy$', '--name', 'sloppy');
    assert.equal(sloppy.status, 1, sloppy.stdout + sloppy.stderr);
    const result = JSON.parse(readFileSync(join(dir, '.design-review/slop-sloppy/slop.json'), 'utf8'));
    const keys = result.results[0].fails.map((f) => f.key);
    for (const k of ['gradient', 'backdrop', 'accentBorder', 'cardDepth', 'emoji', 'uppercaseLabel', 'hoverTransform', 'offTokenColors']) assert.ok(keys.includes(k), `${k} 빠짐: ${keys}`);
    assert.match(readFileSync(join(dir, '.design-review/slop-sloppy/slop.md'), 'utf8'), /X1 그라데이션/);
  } finally {
    server.close();
  }
});

// 1px 줄무늬, 격자, 점 무늬처럼 색이 딱 끊기는 바탕은 그라데이션 꾸밈(X1)이 아니다. 부드럽게 번지는 것만 잡는다
const STRIPES = (soft) => `<!doctype html><html lang="ko"><head><style>${TOKENS} body{margin:0;font:14px sans-serif;color:var(--color-ink);background:var(--color-canvas)}
.lines{background:repeating-linear-gradient(0deg,var(--color-line) 0 1px,transparent 1px 8px);width:600px;height:80px}
.grid{background-image:linear-gradient(var(--color-line) 1px,transparent 1px),linear-gradient(90deg,var(--color-line) 1px,transparent 1px);background-size:16px 16px;width:600px;height:80px}
.dots{background:radial-gradient(var(--color-line) 1px,transparent 1px) 0 0/12px 12px;width:600px;height:80px}
.bands{background:linear-gradient(90deg,var(--color-canvas) 50%,var(--color-surface) 0);width:600px;height:40px}
${soft ? '.soft{background:linear-gradient(90deg,var(--color-canvas),var(--color-primary));width:600px;height:40px}' : ''}</style></head>
<body><main><h1>퍼즐</h1><div class="lines"></div><div class="grid"></div><div class="dots"></div><div class="bands"></div>${soft ? '<div class="soft"></div>' : ''}</main></body></html>`;

test('디자인 안티패턴 측정: 줄무늬, 격자, 점 무늬는 그라데이션으로 잡지 않고 부드러운 그라데이션만 잡는다', { skip: !hasBrowser && 'Playwright chromium 없음' }, async () => {
  const { server, base } = await serve({ '/stripes': STRIPES(false), '/soft': STRIPES(true) });
  try {
    write('src/styles/tokens.css', TOKENS);
    write('harness.config.json', JSON.stringify({
      project: { language: 'ko', outDir: '.design-review' }, devServer: { baseUrl: base, readyPath: '/stripes' }, persona: { method: 'none' },
      routes: { list: [{ path: '/stripes' }, { path: '/soft' }] }, tokens: { file: 'src/styles/tokens.css' },
      widths: [{ name: 'wide', width: 1280, height: 800 }], shotWidths: ['wide'],
    }));
    const stripes = await runAsync('slop-audit.mjs', '--route', '^/stripes$', '--name', 'stripes');
    assert.equal(stripes.status, 0, stripes.stdout + stripes.stderr);
    const m = JSON.parse(readFileSync(join(dir, '.design-review/slop-stripes/slop.json'), 'utf8')).results[0].metrics;
    assert.equal(m.gradient.count, 0);
    assert.equal(m.gradientPattern.count, 4, JSON.stringify(m.gradientPattern));
    const soft = await runAsync('slop-audit.mjs', '--route', '^/soft$', '--name', 'soft');
    assert.equal(soft.status, 1, soft.stdout + soft.stderr);
    const sm = JSON.parse(readFileSync(join(dir, '.design-review/slop-soft/slop.json'), 'utf8')).results[0].metrics;
    assert.equal(sm.gradient.count, 1, JSON.stringify(sm.gradient));
  } finally {
    server.close();
  }
});

// 상태가 있어야 열리는 화면(퍼즐 방, 결제 완료): routes.list의 setup 스크립트가 방을 만들고 주소를 돌려주면 그 화면을 잰다
test('경로 준비 스크립트(setup): 방을 만든 뒤 그 주소로 열어 재고, 스크립트가 없으면 오류로 남긴다', { skip: !hasBrowser && 'Playwright chromium 없음' }, async () => {
  const rooms = new Set();
  const server = createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    if (url.pathname === '/api/rooms') {
      const id = `r${rooms.size + 1}`;
      rooms.add(id);
      res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ id }));
      return;
    }
    const m = url.pathname.match(/^\/room\/([\w-]+)$/);
    if (url.pathname === '/' || (m && rooms.has(m[1]))) {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(CLEAN.replace('<h1>도서</h1>', `<h1>방 ${m?.[1] ?? ''}</h1>`));
      return;
    }
    // 없는 방: 다른 화면(오류 화면)으로 떨어진다. 이 화면을 재면 안 된다
    res.writeHead(404, { 'content-type': 'text/html; charset=utf-8' }).end(SLOPPY);
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    write('src/styles/tokens.css', TOKENS);
    write('scripts/setup-room.mjs', "export default async function ({ page, baseUrl }) {\n  const res = await page.request.get(`${baseUrl}/api/rooms`);\n  const { id } = await res.json();\n  return `/room/${id}`;\n}\n");
    const conf = (setup) => write('harness.config.json', JSON.stringify({
      project: { language: 'ko', outDir: '.design-review' }, devServer: { baseUrl: base, readyPath: '/' }, persona: { method: 'none' },
      routes: { list: [{ path: '/room/:id', setup }] }, tokens: { file: 'src/styles/tokens.css' },
      widths: [{ name: 'wide', width: 1280, height: 800 }], shotWidths: ['wide'],
    }));
    conf('scripts/setup-room.mjs');
    const slop = await runAsync('slop-audit.mjs', '--name', 'room');
    assert.equal(slop.status, 0, slop.stdout + slop.stderr);
    const item = JSON.parse(readFileSync(join(dir, '.design-review/slop-room/slop.json'), 'utf8')).results[0];
    assert.equal(item.path, '/room/:id');
    assert.equal(item.error, undefined);
    const shots = await runAsync('design-shots.mjs', '--name', 'room', '--no-cache');
    assert.equal(shots.status, 0, shots.stdout + shots.stderr);
    const manifest = JSON.parse(readFileSync(join(dir, '.design-review/room/manifest.json'), 'utf8'));
    assert.match(manifest.shots[0].url, /\/room\/r\d+$/);
    // 준비 스크립트 경로가 틀리면 조용히 넘어가지 않고 그 경로의 오류로 남긴다
    conf('scripts/missing.mjs');
    await runAsync('slop-audit.mjs', '--name', 'room-missing');
    const missing = JSON.parse(readFileSync(join(dir, '.design-review/slop-room-missing/slop.json'), 'utf8')).results[0];
    assert.match(missing.error ?? '', /준비 스크립트가 없습니다/);
  } finally {
    server.close();
  }
});

// 사용자가 고른 색(디자인 상담의 팔레트, slop.allowColors)은 토큰 파일에 없어도 토큰 밖 색이 아니다
const CREAM = `<!doctype html><html lang="ko"><head><style>${TOKENS} body{margin:0;font:14px sans-serif;color:var(--color-ink)} .board{background:#f7f1e3;padding:16px;width:600px}</style></head><body><main><h1>퍼즐</h1><div class="board">크림 바탕</div></main></body></html>`;

test('디자인 안티패턴 측정: 고른 팔레트와 allowColors의 색은 토큰 밖 색으로 세지 않는다', { skip: !hasBrowser && 'Playwright chromium 없음' }, async () => {
  const { server, base } = await serve({ '/cream': CREAM });
  try {
    write('src/styles/tokens.css', TOKENS);
    const conf = (extra) => write('harness.config.json', JSON.stringify({
      project: { language: 'ko', outDir: '.design-review' }, devServer: { baseUrl: base, readyPath: '/cream' }, persona: { method: 'none' },
      routes: { list: [{ path: '/cream' }] }, tokens: { file: 'src/styles/tokens.css' },
      widths: [{ name: 'wide', width: 1280, height: 800 }], shotWidths: ['wide'], ...extra,
    }));
    const off = (name) => JSON.parse(readFileSync(join(dir, `.design-review/slop-${name}/slop.json`), 'utf8')).results[0].metrics.offTokenColors.count;
    conf({});
    assert.equal((await runAsync('slop-audit.mjs', '--name', 'cream-none')).status, 1);
    assert.ok(off('cream-none') > 0);
    conf({ design: { palette: { from: 'Color Hunt warm', roles: { canvas: '#f7f1e3', ink: '#1b2430', primary: '#175cd3' } } } });
    const palette = await runAsync('slop-audit.mjs', '--name', 'cream-palette');
    assert.equal(palette.status, 0, palette.stdout + palette.stderr);
    assert.equal(off('cream-palette'), 0);
    conf({ slop: { allowColors: ['#f7f1e3'] } });
    assert.equal((await runAsync('slop-audit.mjs', '--name', 'cream-allow')).status, 0);
  } finally {
    server.close();
  }
});

// Tailwind 4는 hover 규칙을 중첩한다. 그 클래스를 쓰는 요소가 화면에 없으면 걸리지 않아야 한다
// (하네스를 깐 프로젝트에서 Tailwind가 design-harness/의 시험 글까지 읽어 클래스를 만들어도 오탐이 나지 않게)
const NESTED = (used) => `<!doctype html><html lang="ko"><head><style>${TOKENS} body{margin:0;font:14px sans-serif;color:var(--color-ink);background:var(--color-canvas)} button{font:inherit;color:var(--color-ink);background:var(--color-surface);border:1px solid var(--color-line);border-radius:6px}
.hover\\:scale-105 { &:hover { @media (hover: hover) { scale: 1.05; } } }</style></head>
<body><main><h1>도서</h1><button${used ? ' class="hover:scale-105"' : ''}>초기화</button></main></body></html>`;

test('디자인 안티패턴 측정: 중첩된 hover 규칙은 그 클래스를 쓰는 요소가 있을 때만 잡는다', { skip: !hasBrowser && 'Playwright chromium 없음' }, async () => {
  const { server, base } = await serve({ '/unused': NESTED(false), '/used': NESTED(true) });
  try {
    write('src/styles/tokens.css', TOKENS);
    write('harness.config.json', JSON.stringify({
      project: { language: 'ko', outDir: '.design-review' }, devServer: { baseUrl: base, readyPath: '/unused' }, persona: { method: 'none' },
      routes: { list: [{ path: '/unused' }, { path: '/used' }] }, tokens: { file: 'src/styles/tokens.css' },
      widths: [{ name: 'wide', width: 1280, height: 800 }], shotWidths: ['wide'],
    }));
    const unused = await runAsync('slop-audit.mjs', '--route', '^/unused$', '--name', 'unused');
    assert.equal(unused.status, 0, unused.stdout + unused.stderr);
    const used = await runAsync('slop-audit.mjs', '--route', '^/used$', '--name', 'used');
    assert.equal(used.status, 1, used.stdout + used.stderr);
    const result = JSON.parse(readFileSync(join(dir, '.design-review/slop-used/slop.json'), 'utf8'));
    assert.ok(result.results[0].fails.some((f) => f.key === 'hoverTransform'));
  } finally {
    server.close();
  }
});

test('design-shots --states: 응답이 끝나지 않는 불러오는 중 상태에서도 멈추지 않고 찍는다', { skip: !hasBrowser && 'Playwright chromium 없음' }, async () => {
  // 페이지가 끝나지 않는 요청(목 서버의 loading 시나리오)을 거는 경우
  const hang = createServer((req, res) => {
    if (req.url.startsWith('/api')) return; // 응답하지 않는다
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(`<!doctype html><html lang="ko"><body><main><h1>목록</h1><p>불러오는 중</p></main><script>fetch('/api/slow')</script></body></html>`);
  });
  await new Promise((ok) => hang.listen(0, '127.0.0.1', ok));
  const base = `http://127.0.0.1:${hang.address().port}`;
  try {
    write('harness.config.json', JSON.stringify({
      project: { language: 'ko', outDir: '.design-review' }, devServer: { baseUrl: base, readyPath: '/list' }, persona: { method: 'none' },
      widths: [{ name: 'wide', width: 800, height: 600 }], shotWidths: ['wide'], states: { param: 'mockState', list: ['loading'] },
    }));
    const r = await runAsync('design-shots.mjs', '--route', '/list', '--states', 'all', '--name', 'loading', '--no-cache');
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.ok(existsSync(join(dir, '.design-review/loading/route-list-loading-wide.png')));
  } finally {
    hang.closeAllConnections?.();
    hang.close();
  }
});

test('design-shots --states: 상태 시나리오마다 주소에 param을 붙여 찍는다', { skip: !hasBrowser && 'Playwright chromium 없음' }, async () => {
  const { server, base } = await serve({ '/list': (url) => `<!doctype html><html lang="ko"><body><main><h1>목록</h1><p>${url.searchParams.get('mockState') ?? '보통'}</p></main></body></html>` });
  try {
    write('harness.config.json', JSON.stringify({
      project: { language: 'ko', outDir: '.design-review' }, devServer: { baseUrl: base, readyPath: '/list' }, persona: { method: 'none' },
      widths: [{ name: 'wide', width: 800, height: 600 }], shotWidths: ['wide'], states: { param: 'mockState', list: ['empty', 'error'] },
    }));
    const r = await runAsync('design-shots.mjs', '--route', '/list', '--states', 'all', '--name', 'states', '--no-cache');
    assert.equal(r.status, 0, r.stdout + r.stderr);
    const m = JSON.parse(readFileSync(join(dir, '.design-review/states/manifest.json'), 'utf8'));
    assert.deepEqual(m.shots.map((s) => s.file).sort(), ['route-list-empty-wide.png', 'route-list-error-wide.png']);
    assert.ok(m.shots.every((s) => new URL(s.url).searchParams.get('mockState') === s.state));
  } finally {
    server.close();
  }
});

test('요청 밖 모양 변경: 바뀐 경로는 판정에서 빼고, 그 밖의 화면이 바뀌면 실패한다', { skip: !hasBrowser && 'Playwright chromium 없음' }, async () => {
  let color = 'white';
  const page = () => `<!doctype html><html lang="ko"><body style="margin:0"><main><h1>화면</h1><div style="width:300px;height:200px;background:${color}"></div></main></body></html>`;
  const { server, base } = await serve({ '/a': page, '/b': page });
  try {
    write('harness.config.json', JSON.stringify({
      project: { language: 'ko', outDir: '.design-review' }, devServer: { baseUrl: base, readyPath: '/a' }, persona: { method: 'none' },
      widths: [{ name: 'wide', width: 800, height: 600 }], shotWidths: ['wide'], visualDiff: { threshold: 0.002, baseline: '.design-review/baseline' },
    }));
    assert.equal((await runAsync('design-shots.mjs', '--route', '/a', '--route', '/b', '--name', 'before', '--no-cache')).status, 0);
    const save = await runAsync('visual-diff.mjs', '--save-baseline', '--current', '.design-review/before');
    assert.equal(save.status, 0, save.stderr);
    // 같은 화면이면 통과
    assert.equal((await runAsync('design-shots.mjs', '--route', '/a', '--route', '/b', '--name', 'same', '--no-cache')).status, 0);
    const same = await runAsync('visual-diff.mjs', '--current', '.design-review/same', '--name', 'same');
    assert.equal(same.status, 0, same.stdout + same.stderr);
    // 두 화면이 바뀌었는데 /a만 요청했다 → /b가 실패
    color = 'black';
    assert.equal((await runAsync('design-shots.mjs', '--route', '/a', '--route', '/b', '--name', 'after', '--no-cache')).status, 0);
    const diff = await runAsync('visual-diff.mjs', '--current', '.design-review/after', '--changed', '/a', '--name', 'after');
    assert.equal(diff.status, 1, diff.stdout + diff.stderr);
    const result = JSON.parse(readFileSync(join(dir, '.design-review/visual-diff-after/visual-diff.json'), 'utf8'));
    const by = Object.fromEntries(result.compared.map((c) => [c.id, c]));
    assert.equal(by['/a'].requested, true);
    assert.equal(by['/a'].failed, false);
    assert.equal(by['/b'].failed, true);
    assert.ok(by['/b'].ratio > 0.05);
    assert.ok(readdirSync(join(dir, '.design-review/visual-diff-after')).some((f) => f.endsWith('.diff.png')), '다른 곳을 칠한 그림을 남긴다');
  } finally {
    server.close();
  }
});

test('디자인 비교(design-compare): 변형마다 CSS를 덧씌워 찍고 한 페이지에 나란히 놓는다', { skip: !hasBrowser && 'Playwright chromium 없음' }, async () => {
  const { server, base } = await serve({ '/clean': CLEAN });
  try {
    write('harness.config.json', JSON.stringify({
      project: { language: 'ko', outDir: '.design-review' }, devServer: { baseUrl: base, readyPath: '/clean' }, persona: { method: 'none' },
      widths: [{ name: 'wide', width: 1280, height: 800 }], shotWidths: ['wide'],
    }));
    write('variants.json', JSON.stringify([
      { name: '지금 모양', css: '' },
      { name: '둥근 모서리', note: '부드럽고 친근한 인상', css: '.card { border-radius: 24px; background: #fde68a; }' },
    ]));
    const r = await runAsync('design-compare.mjs', '--route', '/clean', '--variants', 'variants.json', '--name', 'corners');
    assert.equal(r.status, 0, r.stdout + r.stderr);
    const out = join(dir, '.design-review/compare-corners');
    const manifest = JSON.parse(readFileSync(join(out, 'manifest.json'), 'utf8'));
    assert.deepEqual(manifest.shots.map((s) => s.variant), ['지금 모양', '둥근 모서리']);
    const [a, b] = manifest.shots.map((s) => readFileSync(join(out, s.file)));
    assert.ok(!a.equals(b), '덧씌운 CSS가 캡처에 반영되어야 한다');
    const html = readFileSync(join(out, 'compare.html'), 'utf8');
    assert.match(html, /둥근 모서리/);
    assert.match(html, /부드럽고 친근한 인상/);
    // 변형이 하나뿐이면 비교할 수 없다
    write('one.json', JSON.stringify([{ name: 'a', css: '' }]));
    const bad = await runAsync('design-compare.mjs', '--route', '/clean', '--variants', 'one.json');
    assert.equal(bad.status, 1);
    assert.match(bad.stderr, /두 개 이상/);
  } finally {
    server.close();
  }
});
