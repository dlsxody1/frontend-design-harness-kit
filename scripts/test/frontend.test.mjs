import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// 코드 구조, 성능, 시험, 안티패턴, 검색 노출 규칙(rules/architecture.md, performance.md, testing.md, anti-patterns.md, seo.md)에 맞춘
// 점검 계획(plan-checks)과 설치 질문 8차(setup-apply)를 임시 저장소에서 실제로 돌려 본다.
const scripts = fileURLToPath(new URL('..', import.meta.url));
let repo;

const write = (rel, text) => {
  mkdirSync(dirname(join(repo, rel)), { recursive: true });
  writeFileSync(join(repo, rel), text);
};
const gitIn = (...args) => spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@localhost', ...args], { cwd: repo, encoding: 'utf8' });
const BASE = {
  project: { srcDir: 'src', screenGlobs: ['src/pages/**/*.tsx'], sharedComponentGlobs: ['src/components/common/**/*.tsx'], outDir: '.design-review' },
  tokens: { file: 'src/styles/tokens.css' },
  routes: { list: [{ path: '/list', source: 'src/pages/ListPage.tsx' }, { path: '/other', source: 'src/pages/OtherPage.tsx' }] },
  shotWidths: ['wide'],
};
const LAYERS = [
  { name: 'domain', files: ['src/features/*/filter.ts', 'src/lib/**'], mayImport: ['domain'] },
  { name: 'api', files: ['src/api/**'], mayImport: ['domain', 'api'] },
  { name: 'state', files: ['src/features/*/use*.ts', 'src/features/*/queries.ts'], mayImport: ['domain', 'api', 'state'] },
  { name: 'ui', files: ['src/pages/**'], mayImport: ['domain', 'state', 'ui'] },
];
const plan = (extra, ...files) => {
  const cfg = join(repo, `cfg-${Math.random().toString(36).slice(2)}.json`);
  writeFileSync(cfg, JSON.stringify({ ...BASE, ...extra }));
  try {
    const r = spawnSync(process.execPath, [join(scripts, 'plan-checks.mjs'), '--json', '--config', cfg, ...files.flatMap((f) => ['--files', f])], { cwd: repo, encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    return JSON.parse(r.stdout);
  } finally {
    rmSync(cfg, { force: true });
  }
};
const ids = (p) => p.steps.map((s) => s.id);
const briefIds = (p) => p.briefRules.map((r) => r.id);

before(() => {
  repo = mkdtempSync(join(tmpdir(), 'design-fe-'));
  write('src/pages/ListPage.tsx', 'export const ListPage = () => <main>목록</main>;\n');
  write('src/pages/OtherPage.tsx', 'export const OtherPage = () => <main>다른 화면</main>;\n');
  write('src/styles/tokens.css', ':root { --color-line: #ddd; }\n');
  gitIn('init', '-q');
  gitIn('add', '-A');
  gitIn('commit', '-qm', 'base');
});
after(() => rmSync(repo, { recursive: true, force: true }));

test('점검 계획: 훅은 업무 규칙 수준이고 상태, 다시 그리기, 시험 규칙을 브리프에 넣는다', () => {
  const p = plan({}, 'src/features/books/useBookFilters.ts');
  assert.equal(p.files[0].kind, 'hook');
  assert.equal(p.level, '업무 규칙');
  for (const id of ['lint', 'typecheck', 'test', 'code-review']) assert.ok(ids(p).includes(id), `${id} 빠짐: ${ids(p)}`);
  for (const id of ['A5', 'A6', 'F1', 'F2', 'F5', 'T1']) assert.ok(briefIds(p).includes(id), `${id} 빠짐: ${briefIds(p)}`);
  assert.ok(!briefIds(p).includes('A3'), '훅에는 화면 규칙(A3)을 넣지 않는다');
});

test('점검 계획: domain과 api 파일은 층에 따라 다른 규칙을 받는다', () => {
  const d = plan({ frontend: { layers: LAYERS } }, 'src/features/books/filter.ts');
  assert.equal(d.files[0].kind, 'logic');
  assert.ok(['A2', 'A4', 'T1'].every((id) => briefIds(d).includes(id)), briefIds(d).join(','));
  assert.ok(!briefIds(d).includes('T3'));
  const a = plan({ frontend: { layers: LAYERS } }, 'src/api/books.ts');
  assert.ok(['A3', 'A5', 'T3'].every((id) => briefIds(a).includes(id)), briefIds(a).join(','));
  assert.ok(!briefIds(a).includes('A4'));
  // A1은 린트가 끝까지 잡으므로 브리프가 아니라 기계 검사 칸에 간다
  assert.ok(a.machineRules.some((r) => r.id === 'A1'));
  assert.ok(!briefIds(a).includes('A1'));
});

test('층 판정: 예시 설정의 층은 위에서부터 처음 맞는 층을 쓴다(기능 폴더의 api.ts는 domain보다 api)', async () => {
  const { layerOf } = await import('../lib/changes.mjs');
  const example = JSON.parse(readFileSync(join(scripts, '..', 'harness.config.example.json'), 'utf8'));
  assert.deepEqual(example.frontend.layers.map((l) => l.name), ['api', 'state', 'shared', 'domain', 'ui']);
  const cases = { 'src/features/books/api.ts': 'api', 'src/features/books/useBookFilters.ts': 'state', 'src/features/books/queries.ts': 'state', 'src/features/books/summary.ts': 'domain', 'src/features/books/constants.ts': 'domain', 'src/constants/routes.ts': 'domain', 'src/features/books/BookTable.tsx': 'ui', 'src/pages/BooksPage.tsx': 'ui', 'src/lib/x.ts': 'shared', 'src/features/books/components/Row.tsx': 'ui', 'src/main.tsx': null };
  for (const [file, layer] of Object.entries(cases)) assert.equal(layerOf(file, example), layer, file);
});

test('점검 계획: 빌드 설정을 바꾸면 빌드 뒤 번들 예산을 본다', () => {
  const p = plan({}, 'vite.config.ts');
  assert.equal(p.files[0].kind, 'build');
  assert.equal(p.level, '빌드 설정');
  assert.deepEqual(ids(p), ['build', 'bundle', 'test']);
  assert.match(p.steps.find((s) => s.id === 'bundle').command, /bundle-budget\.mjs/);
  assert.ok(briefIds(p).includes('F4'));
});

test('점검 계획: 화면을 바꾸면 안티패턴 측정과 요청 밖 모양 변경 점검이 붙는다', () => {
  const p = plan({}, 'src/pages/ListPage.tsx');
  assert.deepEqual(p.steps.find((s) => s.id === 'slop').targets, ['/list']);
  const vd = p.steps.find((s) => s.id === 'visual-diff');
  assert.deepEqual(vd.targets, ['/other'], '바뀐 화면 밖의 화면을 견준다');
  assert.match(vd.command, /visual-diff\.mjs .*--changed \/list/);
  assert.ok(briefIds(p).includes('X'), '안티패턴 대체표를 브리프에 넣는다');
  assert.ok(['A3', 'F1'].every((id) => briefIds(p).includes(id)));
  // 토큰은 모든 화면이 바뀌므로 요청 밖 점검을 두지 않는다
  const t = plan({}, 'src/styles/tokens.css');
  assert.ok(ids(t).includes('slop'));
  assert.ok(!ids(t).includes('visual-diff'));
});

test('점검 계획: 검색 노출이 켜진 Next 프로젝트에서 page나 lib/seo가 바뀌면 seo-audit을 돌린다', () => {
  const next = { frontend: { framework: 'next', seo: true } };
  const p = plan(next, 'app/products/page.tsx');
  assert.ok(ids(p).includes('seo'), ids(p).join(','));
  assert.equal(p.level, '검색 노출');
  assert.ok(briefIds(p).some((id) => id.startsWith('G')));
  assert.ok(ids(plan(next, 'src/lib/seo.ts')).includes('seo'));
  // 검색 노출을 쓰지 않으면 붙지 않는다
  assert.ok(!ids(plan({}, 'app/products/page.tsx')).includes('seo'));
});

test('설치 질문 8차: frontend를 적고 라이브러리 규약과 A7, F2에 합의 줄을 달고, Compiler를 끄면 react-perf를 합친다', () => {
  const h = mkdtempSync(join(tmpdir(), 'design-setup-fe-'));
  try {
    const harnessRoot = join(scripts, '..');
    for (const rel of ['scripts/setup-apply.mjs', 'harness.config.example.json', 'rules/architecture.md', 'rules/performance.md', 'lint/oxlintrc.example.json']) {
      mkdirSync(dirname(join(h, 'design-harness', rel)), { recursive: true });
      writeFileSync(join(h, 'design-harness', rel), readFileSync(join(harnessRoot, rel)));
    }
    writeFileSync(join(h, 'package.json'), JSON.stringify({ name: 'app', dependencies: { react: '19' }, devDependencies: { oxlint: '1' } }));
    const answers = { tools: { lint: 'oxlint' }, lint: { apply: true }, frontend: { framework: 'next', seo: true, serverState: 'tanstack-query', clientState: 'zustand', form: 'none', reactCompiler: false, bundleBudget: { initialKb: 250 } } };
    writeFileSync(join(h, 'answers.json'), JSON.stringify(answers));
    const apply = () => spawnSync(process.execPath, ['design-harness/scripts/setup-apply.mjs', '--answers', 'answers.json', '--date', '2026-12-01'], { cwd: h, encoding: 'utf8' });
    const r = apply();
    assert.equal(r.status, 0, r.stderr);
    const config = JSON.parse(readFileSync(join(h, 'harness.config.json'), 'utf8'));
    assert.equal(config.frontend.framework, 'next');
    assert.equal(config.frontend.serverState, 'tanstack-query');
    assert.equal(config.frontend.reactCompiler, false);
    assert.equal(config.frontend.bundleBudget.initialKb, 250);
    assert.equal(config.frontend.bundleBudget.chunkKb, 120, '답에 없는 예산 값은 예시를 둔다');
    assert.equal(config.frontend.bundleBudget.dir, '.next', 'Next는 .next를 잰다');
    assert.ok(config.frontend.layers.length >= 4, '층은 예시 값을 둔다');
    const arch = readFileSync(join(h, 'design-harness/rules/architecture.md'), 'utf8');
    assert.match(arch, /- \*\*TanStack Query\*\*[\s\S]*?\n {2}- 이 팀의 합의: 이 프로젝트의 선택: TanStack Query/);
    // Windows 체크아웃(core.autocrlf)에서는 규칙 문서가 CRLF다
    assert.match(arch, /- \*\*Zustand\*\*.*\r?\n {2}- 이 팀의 합의: 이 프로젝트의 선택: Zustand/);
    const a7 = arch.slice(arch.indexOf('## A7.'), arch.indexOf('## 라이브러리별 규약'));
    assert.match(a7, /- 이 팀의 합의: 프레임워크는 Next\.js/);
    assert.match(readFileSync(join(h, 'design-harness/rules/performance.md'), 'utf8'), /- 이 팀의 합의: React Compiler를 쓰지 않는다/);
    const rc = JSON.parse(readFileSync(join(h, '.oxlintrc.json'), 'utf8'));
    assert.ok(rc.plugins.includes('react-perf'));
    assert.equal(rc.rules['react-perf/jsx-no-new-object-as-prop'], 'warn');
    assert.equal(rc.rules['react-perf/jsx-no-new-function-as-prop'], undefined, '함수 prop 규칙은 잡음이 커서 넣지 않는다');
    assert.match(r.stdout, /templates\/frontend\/next/);
    assert.match(r.stdout, /templates\/frontend\/state\/zustand/);
    // 라이브러리를 바꿔 다시 돌리면 앞선 합의 줄은 지워진다
    writeFileSync(join(h, 'answers.json'), JSON.stringify({ ...answers, frontend: { ...answers.frontend, serverState: 'swr', reactCompiler: true } }));
    assert.equal(apply().status, 0);
    const again = readFileSync(join(h, 'design-harness/rules/architecture.md'), 'utf8');
    assert.ok(!/선택: TanStack Query/.test(again));
    assert.match(again, /선택: SWR/);
    assert.equal(again.split('  - 이 팀의 합의:').length - 1, 3, '서버 상태, 클라이언트 상태, 폼 하나씩');
    assert.match(readFileSync(join(h, 'design-harness/rules/performance.md'), 'utf8'), /- 이 팀의 합의: React Compiler를 쓴다/);
  } finally {
    rmSync(h, { recursive: true, force: true });
  }
});

test('기존 디자인 시스템: components.json의 부품 폴더를 모양 규칙에서 빼고, 토큰 파일 경로를 안내 글에 넣고, S1 린트를 끈다', () => {
  const h = mkdtempSync(join(tmpdir(), 'design-setup-ds-'));
  try {
    const harnessRoot = join(scripts, '..');
    for (const rel of ['scripts/setup-apply.mjs', 'harness.config.example.json', 'rules/appearance.md', 'lint/oxlintrc.example.json']) {
      mkdirSync(dirname(join(h, 'design-harness', rel)), { recursive: true });
      writeFileSync(join(h, 'design-harness', rel), readFileSync(join(harnessRoot, rel)));
    }
    writeFileSync(join(h, 'package.json'), JSON.stringify({ name: 'app', dependencies: { react: '19' }, devDependencies: { oxlint: '1' } }));
    writeFileSync(join(h, 'components.json'), JSON.stringify({ aliases: { ui: '@/components/ui' } }));
    mkdirSync(join(h, 'src'));
    writeFileSync(join(h, 'answers.json'), JSON.stringify({ designSystem: { mode: 'existing', tokensFile: 'src/styles/theme.css' }, tools: { lint: 'oxlint' }, lint: { apply: true } }));
    const apply = () => spawnSync(process.execPath, ['design-harness/scripts/setup-apply.mjs', '--answers', 'answers.json', '--date', '2026-12-01'], { cwd: h, encoding: 'utf8' });
    const r = apply();
    assert.equal(r.status, 0, r.stderr);
    const config = JSON.parse(readFileSync(join(h, 'harness.config.json'), 'utf8'));
    assert.deepEqual(config.design.vendorGlobs, ['src/components/ui/**']);
    // 기존 oxlint 설정에 plugins가 없었으면 기본 묶음을 지킨다(적으면 기본을 덮어쓴다)
    const rc = JSON.parse(readFileSync(join(h, '.oxlintrc.json'), 'utf8'));
    assert.ok(['typescript', 'unicorn', 'oxc', 'react'].every((p) => rc.plugins.includes(p)), rc.plugins.join(','));
    // src 없는 Next: tsconfig paths의 @/* → ./* 를 따른다
    rmSync(join(h, 'src'), { recursive: true });
    writeFileSync(join(h, 'tsconfig.json'), '{\n  // 주석\n  "compilerOptions": { "paths": { "@/*": ["./*"] }, },\n}\n');
    writeFileSync(join(h, 'harness.config.json'), JSON.stringify({}));
    assert.equal(apply().status, 0);
    assert.deepEqual(JSON.parse(readFileSync(join(h, 'harness.config.json'), 'utf8')).design.vendorGlobs, ['components/ui/**']);
    for (const rule of ['no-heavy-focus-style', 'no-off-token-class', 'no-slop-pattern', 'no-hardcoded-style']) assert.ok(config.lint[rule].allow.includes('src/components/ui/**'), rule);
    assert.equal(config.lint['no-heavy-focus-style'].enabled, false);
    assert.match(config.lint['no-hardcoded-style'].hint, /src\/styles\/theme\.css/);
    assert.match(readFileSync(join(h, 'design-harness/rules/appearance.md'), 'utf8'), /- 이 팀의 합의: 기존 디자인 시스템의 포커스와 선택 모양을 따른다/);
  } finally {
    rmSync(h, { recursive: true, force: true });
  }
});

test('기존 Next 프로젝트: 하네스 폴더를 tsconfig, ESLint, oxlint, Tailwind에서 빼고, app의 page 파일에서 경로를 찾는다', () => {
  const h = mkdtempSync(join(tmpdir(), 'design-setup-next-'));
  const put = (rel, text) => {
    mkdirSync(dirname(join(h, rel)), { recursive: true });
    writeFileSync(join(h, rel), text);
  };
  try {
    const harnessRoot = join(scripts, '..');
    for (const rel of ['scripts/setup-apply.mjs', 'harness.config.example.json', 'rules/architecture.md', 'rules/performance.md', 'lint/oxlintrc.example.json']) put(join('design-harness', rel), readFileSync(join(harnessRoot, rel)));
    // create-next-app 16의 기본 파일 모양
    put('package.json', JSON.stringify({ name: 'todo', dependencies: { next: '16.4.6' }, devDependencies: { oxlint: '1', tailwindcss: '4.3.3' } }));
    put('tsconfig.json', '{\n  "compilerOptions": { "strict": true },\n  "include": ["next-env.d.ts", "**/*.ts", "**/*.tsx"],\n  "exclude": ["node_modules"]\n}\n');
    // 주석이 있고 src만 덮는 설정은 건드리지 않는다
    put('tsconfig.app.json', '{\n  /* 앱 */\n  "compilerOptions": {},\n  "include": ["src"]\n}\n');
    put('eslint.config.mjs', 'import { defineConfig, globalIgnores } from "eslint/config";\n\nexport default defineConfig([\n  globalIgnores([\n    ".next/**",\n  ]),\n]);\n');
    put('src/app/globals.css', '@import "tailwindcss";\n\n:root {\n  --background: #fff;\n}\n');
    put('src/app/page.tsx', 'export default function P() { return null }');
    put('src/app/(marketing)/about/page.tsx', 'export default function P() { return null }');
    put('src/app/posts/[id]/page.tsx', 'export default function P() { return null }');
    put('src/app/docs/[...slug]/page.tsx', 'export default function P() { return null }');
    put('src/app/_parts/page.tsx', 'export default function P() { return null }');
    put('src/app/api/todos/route.ts', 'export function GET() {}');
    put('answers.json', JSON.stringify({ tools: { lint: 'oxlint' }, lint: { apply: true }, persona: { method: 'none' }, landing: { routes: ['^/about$'], files: ['src/app/(marketing)/**'] }, frontend: { framework: 'next', seo: true, serverState: 'none', clientState: 'none' } }));
    const apply = () => spawnSync(process.execPath, ['design-harness/scripts/setup-apply.mjs', '--answers', 'answers.json', '--date', '2026-12-02'], { cwd: h, encoding: 'utf8' });
    const r = apply();
    assert.equal(r.status, 0, r.stderr);
    const read = (rel) => readFileSync(join(h, rel), 'utf8');
    assert.deepEqual(JSON.parse(read('tsconfig.json')).exclude, ['design-harness', 'node_modules'], 'next build가 하네스 템플릿을 타입 검사하지 않게');
    assert.equal(read('tsconfig.app.json'), '{\n  /* 앱 */\n  "compilerOptions": {},\n  "include": ["src"]\n}\n', 'src만 덮으면 그대로');
    assert.match(read('eslint.config.mjs'), /globalIgnores\(\[\n {4}"design-harness\/\*\*",\n {4}"\.next\/\*\*",/);
    assert.match(read('src/app/globals.css'), /^@import "tailwindcss";\n@source not "\.\.\/\.\.\/design-harness";\n/);
    assert.deepEqual(JSON.parse(read('.oxlintrc.json')).ignorePatterns, ['design-harness/**']);
    const config = JSON.parse(read('harness.config.json'));
    assert.deepEqual(config.routes.list.map((x) => x.path).sort(), ['/', '/about', '/posts/:id'], '(무리)는 주소에서 빠지고, [...slug]와 _폴더와 api는 열지 않는다');
    assert.ok(config.routes.list.every((x) => !x.roles), '역할 전환이 없으면 역할을 적지 않는다');
    assert.deepEqual(config.project.screenGlobs, ['src/app/**/*.tsx', 'src/features/**/*.tsx']);
    assert.deepEqual(config.landing.routes, ['^/about$'], '랜딩 경로(taste-skill)');
    assert.deepEqual(config.landing.files, ['src/app/(marketing)/**']);
    assert.equal(config.landing.skill, 'design-taste-frontend');
    assert.match(r.stdout, /하네스 격리/);
    // 다시 돌려도 두 번 끼우지 않는다
    assert.equal(apply().status, 0);
    assert.deepEqual(JSON.parse(read('tsconfig.json')).exclude, ['design-harness', 'node_modules']);
    assert.equal(read('eslint.config.mjs').split('design-harness/**').length, 2);
    assert.equal(read('src/app/globals.css').split('@source not').length, 2);
  } finally {
    rmSync(h, { recursive: true, force: true });
  }
});

test('디자인 상담: 고른 값에 맞춰 린트와 slop 기준을 바꾸고, 결정 이력을 이유와 함께 문서에 쌓는다', () => {
  const h = mkdtempSync(join(tmpdir(), 'design-consult-'));
  try {
    const harnessRoot = join(scripts, '..');
    for (const rel of ['scripts/setup-apply.mjs', 'harness.config.example.json', 'lint/oxlintrc.example.json']) {
      mkdirSync(dirname(join(h, 'design-harness', rel)), { recursive: true });
      writeFileSync(join(h, 'design-harness', rel), readFileSync(join(harnessRoot, rel)));
    }
    writeFileSync(join(h, 'package.json'), JSON.stringify({ name: 'shop', dependencies: { react: '19' } }));
    const answer = (o, date) => {
      writeFileSync(join(h, 'answers.json'), JSON.stringify(o));
      const r = spawnSync(process.execPath, ['design-harness/scripts/setup-apply.mjs', '--answers', 'answers.json', '--date', date], { cwd: h, encoding: 'utf8' });
      assert.equal(r.status, 0, r.stderr);
      return { out: r.stdout, config: JSON.parse(readFileSync(join(h, 'harness.config.json'), 'utf8')), doc: readFileSync(join(h, 'docs/design-decisions.md'), 'utf8') };
    };
    const first = answer({ tone: 'friendly', corners: 'round', depth: 'layered', background: 'gradient', motion: 'subtle', icons: 'iconOnlyOk', palette: { from: 'Color Hunt warm', url: 'https://colorhunt.co/palette/28301c323d259a7e3bd2cf9a', roles: { canvas: '#f8f8f0', ink: '#28301c', primary: '#9a7e3b' } }, designReasons: { corners: '동네 손님이 편하게 느꼈으면 함', palette: '가게 원목 인테리어와 맞춤' }, designBy: 'user' }, '2026-12-02');
    const c = first.config;
    assert.equal(c.lint['no-off-token-class'].maxRadius, '2xl');
    assert.deepEqual(c.lint['no-off-token-class'].allowShadowFiles, ['**']);
    assert.equal(c.lint['no-slop-pattern'].patterns.gradient, false);
    assert.equal(c.lint['no-slop-pattern'].patterns.hoverTransform, false);
    assert.equal(c.slop.maxRadii, 6);
    assert.equal(c.slop.maxCardDepth, 2);
    assert.equal(c.slop.maxIconLabelRatio, 0.8);
    assert.deepEqual(c.slop.relax.sort(), ['gradient', 'hoverTransform']);
    assert.match(c.design.corners, /둥근 모서리/);
    assert.match(first.doc, /\| 모서리 \| 둥근 모서리[^|]*\| 동네 손님이 편하게 느꼈으면 함 \| 사용자가 고름 \|/);
    assert.match(first.out, /디자인 결정:/);
    assert.ok(first.doc.includes('| 색 | 주색 #9a7e3b, 바탕 #f8f8f0, 글자 #28301c (Color Hunt warm https://colorhunt.co/palette/28301c323d259a7e3bd2cf9a) | 가게 원목 인테리어와 맞춤 |'), first.doc);
    assert.equal(c.design.palette.roles.primary, '#9a7e3b');
    // 사람이 문서에 덧붙인 글은 다시 돌려도 남는다
    writeFileSync(join(h, 'docs/design-decisions.md'), `${first.doc}\n## 메모\n\n사장님이 초록을 좋아함\n`);
    // 결과를 보고 모서리와 움직임만 되돌린다: 검사 값이 되돌아가고, 이력은 새 줄로 쌓인다
    const second = answer({ corners: 'small', depth: 'flat', motion: 'state', designReasons: { corners: '너무 말랑해 보여서' }, designBy: 'user' }, '2026-12-05');
    assert.equal(second.config.lint['no-off-token-class'].maxRadius, 'lg');
    assert.deepEqual(second.config.lint['no-off-token-class'].allowShadowFiles, []);
    assert.equal(second.config.lint['no-slop-pattern'].patterns.hoverTransform, true);
    assert.deepEqual(second.config.slop.relax, ['gradient'], '바탕은 그대로 두었으니 gradient는 남는다');
    assert.equal(second.config.design.decisions.filter((d) => d.key === 'corners').length, 2);
    assert.match(second.doc, /2026-12-02[\s\S]*너무 말랑해 보여서[^\n]*2026-12-05/);
    assert.match(second.doc, /사장님이 초록을 좋아함/);
    // 같은 답을 다시 주면 이력이 늘지 않는다
    const third = answer({ corners: 'small', designReasons: { corners: '너무 말랑해 보여서' } }, '2026-12-06');
    assert.equal(third.config.design.decisions.filter((d) => d.key === 'corners').length, 2);
  } finally {
    rmSync(h, { recursive: true, force: true });
  }
});
