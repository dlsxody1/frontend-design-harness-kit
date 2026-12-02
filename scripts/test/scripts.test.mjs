import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isCopyOnly } from '../lib/changes.mjs';
import { summarizeBehavior, summarizeResponsive } from '../lib/summaries.mjs';

// 점검 계획과 마지막 확인 페이지를 임시 git 저장소에서 실제로 돌려 본다.
const scripts = fileURLToPath(new URL('..', import.meta.url));
let repo;

const write = (rel, text) => {
  mkdirSync(dirname(join(repo, rel)), { recursive: true });
  writeFileSync(join(repo, rel), text);
};
const gitIn = (...args) => spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@localhost', ...args], { cwd: repo, encoding: 'utf8' });
const plan = (...args) => {
  const r = spawnSync(process.execPath, [join(scripts, 'plan-checks.mjs'), '--json', ...args], { cwd: repo, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout);
};
const ids = (p) => p.steps.map((s) => s.id);

const SCREEN = `import { Modal } from '../components/common/Modal';
export function ListPage() {
  return (
    <main className="flex flex-col gap-4">
      <h1>목록</h1>
      <button type="button" aria-label="열기">상세 보기</button>
      <Modal title="상세" />
    </main>
  );
}
`;

before(() => {
  repo = mkdtempSync(join(tmpdir(), 'design-plan-'));
  write('harness.config.json', JSON.stringify({
    project: { srcDir: 'src', screenGlobs: ['src/pages/**/*.tsx'], sharedComponentGlobs: ['src/components/common/**/*.tsx'], outDir: '.design-review' },
    tokens: { file: 'src/styles/tokens.css' },
    commands: { lint: 'npm run lint --', typecheck: 'npm run typecheck' },
    components: { dialogs: ['Modal'] },
    routes: { list: [{ path: '/list', source: 'src/pages/ListPage.tsx' }, { path: '/other' }], fromFile: { path: 'src/routes.ts', pattern: "path:\\s*'([^']+)'" } },
    shotWidths: ['wide'],
  }));
  write('src/pages/ListPage.tsx', SCREEN);
  write('src/pages/OtherPage.tsx', 'export const OtherPage = () => <main>다른 화면</main>;\n');
  write('src/components/common/Modal.tsx', 'export const Modal = ({ title }: { title: string }) => <div role="dialog" aria-modal="true">{title}</div>;\n');
  write('src/styles/tokens.css', ':root { --line: #ddd; }\n');
  write('src/routes.ts', "export const ROUTES = [{ path: '/list' }, { path: '/other' }];\n");
  write('README.md', '# 시험\n');
  gitIn('init', '-q');
  gitIn('add', '-A');
  gitIn('commit', '-qm', 'base');
});
after(() => rmSync(repo, { recursive: true, force: true }));

test('문구만 바뀐 diff를 가른다', () => {
  assert.equal(isCopyOnly("@@ -1 +1 @@\n-      <h1>목록</h1>\n+      <h1>대여 목록</h1>\n"), true);
  assert.equal(isCopyOnly("@@ -1 +1 @@\n-  const t = '저장';\n+  const t = '저장하기';\n"), true);
  assert.equal(isCopyOnly('@@ -1 +1 @@\n-        상세 보기\n+        자세히\n'), true);
  assert.equal(isCopyOnly('@@ -1 +1 @@\n-    <main className="flex">\n+    <main className="grid">\n'), false, '클래스 글은 따옴표 안이어도 모양이다');
  assert.equal(isCopyOnly('@@ -1 +1,2 @@\n-  return a;\n+  if (b) return c;\n+  return a;\n'), false);
  assert.equal(isCopyOnly('@@ -1 +1 @@\n-  return a + 1;\n+  return a + 2;\n'), false);
});

test('점검 계획: 문서만 바뀌면 점검이 없다', () => {
  write('README.md', '# 시험\n\n고침\n');
  const p = plan();
  assert.equal(p.level, '점검 없음');
  assert.deepEqual(p.steps, []);
  gitIn('checkout', '--', 'README.md');
});

test('점검 계획: 버튼 글자만 바꾸면 린트만 돈다', () => {
  write('src/pages/ListPage.tsx', SCREEN.replace('상세 보기', '자세히 보기'));
  const p = plan();
  assert.equal(p.level, '문구만');
  assert.deepEqual(ids(p), ['lint']);
  assert.match(p.steps[0].command, /npm run lint -- src\/pages\/ListPage\.tsx/);
  assert.ok(p.briefRules.every((r) => r.id.startsWith('W')), '문구 규칙만 브리프에 넣는다');
  gitIn('checkout', '--', 'src/pages/ListPage.tsx');
});

test('점검 계획: 화면 하나를 바꾸면 그 화면만 찍고 평가한다', () => {
  write('src/pages/ListPage.tsx', SCREEN.replace('flex flex-col gap-4', 'grid gap-6'));
  const p = plan();
  assert.equal(p.level, '화면');
  // 클래스만 바꿔도 따옴표 안이라 문구로 보일 수 있다. className 바꿈은 화면 점검으로 가야 한다
  for (const id of ['lint', 'typecheck', 'shots', 'responsive', 'behavior', 'design-review']) assert.ok(ids(p).includes(id), `${id} 빠짐: ${ids(p)}`);
  assert.deepEqual(p.steps.find((s) => s.id === 'shots').targets, ['/list']);
  assert.ok(!ids(p).includes('code-review'));
  gitIn('checkout', '--', 'src/pages/ListPage.tsx');
});

test('점검 계획: 휴대폰에서 쓰는 제품이면 R 규칙을 붙이고, 구조 바꿈 표가 없으면 그것부터 낸다', () => {
  const base = JSON.parse(readFileSync(join(repo, 'harness.config.json'), 'utf8'));
  const cfg = join(tmpdir(), `design-plan-mobile-${process.pid}.json`);
  try {
    writeFileSync(cfg, JSON.stringify({ ...base, mobile: { scope: 'approve' } }));
    const p = plan('--config', cfg, '--files', 'src/pages/ListPage.tsx');
    assert.equal(ids(p)[0], 'mobile-structure');
    assert.ok(p.briefRules.some((r) => r.id === 'R4'), 'R 규칙이 브리프에 들어간다');
    assert.ok(p.machineRules.some((r) => r.id === 'R9'), '기계 검사가 있는 R9는 뺀다');
    // 표가 있으면 구조 단계는 없고 R 규칙만 남는다
    writeFileSync(cfg, JSON.stringify({ ...base, mobile: { scope: 'approve', structureDoc: 'docs/mobile.md' } }));
    const q = plan('--config', cfg, '--files', 'src/pages/ListPage.tsx');
    assert.ok(!ids(q).includes('mobile-structure'));
    assert.ok(q.briefRules.some((r) => r.id === 'R4'));
    // 데스크톱 전용이면 R 규칙을 넣지 않는다
    const r = plan('--files', 'src/pages/ListPage.tsx');
    assert.ok(!r.briefRules.some((x) => x.id.startsWith('R')));
  } finally {
    rmSync(cfg, { force: true });
  }
});

test('점검 계획: 공용 부품을 바꾸면 전수 목록과 쓰는 화면의 동작 점검이 붙는다', () => {
  write('src/components/common/Modal.tsx', 'export const Modal = ({ title }: { title: string }) => <section role="dialog" aria-modal="true">{title}</section>;\n');
  const p = plan();
  assert.equal(p.level, '공용 부품');
  for (const id of ['inventory', 'behavior', 'shots', 'code-review']) assert.ok(ids(p).includes(id), `${id} 빠짐: ${ids(p)}`);
  assert.match(p.steps.find((s) => s.id === 'inventory').why[0], /덮는 창/);
  // 덮는 창은 가족 전체가 쓰이는 모든 화면에서 닫힘을 잰다
  assert.deepEqual(p.steps.find((s) => s.id === 'behavior').targets.sort(), ['/list', '/other']);
  gitIn('checkout', '--', 'src/components/common/Modal.tsx');
});

test('점검 계획: 토큰을 바꾸면 모든 화면을 찍는다, 미리 보기는 --files로', () => {
  write('src/styles/tokens.css', ':root { --line: #ccc; }\n');
  const p = plan();
  assert.equal(p.level, '전체');
  assert.deepEqual(p.steps.find((s) => s.id === 'shots').targets.sort(), ['/list', '/other']);
  gitIn('checkout', '--', 'src/styles/tokens.css');
  const pre = plan('--files', 'src/pages/NewPage.tsx');
  assert.equal(pre.level, '화면');
  assert.ok(pre.unknownScreens.includes('src/pages/NewPage.tsx'));
});

test('점검 계획: 같은 작업 상태에서 찍은 화면은 캐시로 적는다', () => {
  write('src/pages/ListPage.tsx', SCREEN.replace('flex flex-col gap-4', 'grid gap-6'));
  const first = plan();
  const key = `${first.state.key}|route|/list|wide|null`;
  write('.design-review/shots-cache.json', JSON.stringify({ [key]: { dir: 'x', shot: { file: 'route-list-wide.png' } } }));
  write('.gitignore', '.design-review/\n');
  // .gitignore를 더하면 작업 상태가 바뀌므로 다시 읽는다
  const again = plan();
  const key2 = `${again.state.key}|route|/list|wide|null`;
  write('.design-review/shots-cache.json', JSON.stringify({ [key2]: { dir: 'x', shot: { file: 'route-list-wide.png' } } }));
  const cached = plan();
  assert.deepEqual(cached.steps.find((s) => s.id === 'shots').cachedTargets, ['/list']);
  rmSync(join(repo, '.gitignore'));
  rmSync(join(repo, '.design-review'), { recursive: true, force: true });
  gitIn('checkout', '--', 'src/pages/ListPage.tsx');
});

test('요약: 동작 점검과 반응형 점검 결과를 숫자로 줄인다', () => {
  const b = summarizeBehavior({ screens: [{ path: '/a', triggers: [{ kind: '칩', label: '상태', tests: { open: true, outside: true, bodyEsc: false, reset: 'n/a', focusReturn: null } }], dialogs: [{ opener: '상세', tests: { backdrop: true } }], searches: [{ label: '검색', result: true }] }] });
  assert.deepEqual([b.pass, b.fail, b.unmeasured], [4, 1, 1]);
  assert.equal(b.passRate, 0.8);
  const r = summarizeResponsive({ results: [{ path: '/a', width: 'wide', overflow: { page: { overflows: true }, clipped: [{}], ellipsisInScroll: [], wrappedShort: [] }, misaligned: [], smallTargets: [{}, {}] }, { path: '/a', width: 'narrow', error: '시간 초과' }] });
  assert.deepEqual([r.overflowIssues, r.smallTargets, r.errors], [2, 2, 1]);
});

test('마지막 확인 페이지: 메모와 전후 캡처를 한 장에 담는다', () => {
  write('src/pages/ListPage.tsx', SCREEN.replace('flex flex-col gap-4', 'grid gap-6'));
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
  for (const side of ['before', 'after']) {
    write(`.design-review/${side}/route-list-wide.png`, '');
    writeFileSync(join(repo, `.design-review/${side}/route-list-wide.png`), png);
    write(`.design-review/${side}/manifest.json`, JSON.stringify({ shots: [{ kind: 'route', id: '/list', file: 'route-list-wide.png', width: { name: 'wide' }, axe: { serious: 0, critical: 0 }, overflow: { page: false, clipped: 0 } }] }));
  }
  write('.design-review/behavior-1/behavior.json', JSON.stringify({ screens: [{ path: '/list', triggers: [], dialogs: [{ opener: '상세 보기', tests: { backdrop: true, bodyEsc: false } }] }] }));
  write('notes.json', JSON.stringify({
    title: '목록 화면 간격',
    screens: [{ route: '/list', name: '목록', changes: ['본문 간격을 넓혔다'] }],
    scores: [{ target: '/list', item: '위계', value: '4/5', by: 'design-reviewer' }],
    unverified: [{ what: '실제 한글 입력기', why: '스크립트는 입력기를 흉내 내지 못한다 </script><b>x</b>' }],
    decisions: [{ question: '간격 토큰을 공용으로 올릴까', default: '화면 안에 둔다', owner: '화면 담당' }],
  }));
  const r = spawnSync(process.execPath, [join(scripts, 'final-report.mjs'), '--before', '.design-review/before', '--after', '.design-review/after', '--notes', 'notes.json', '--out', 'out/report.html'], { cwd: repo, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const html = readFileSync(join(repo, 'out/report.html'), 'utf8');
  assert.ok(!html.includes('__REPORT_DATA__'));
  assert.ok(!/<\/script><b>/.test(html), '메모의 </script>가 데이터 칸을 끊지 않는다');
  const data = JSON.parse(readFileSync(join(repo, 'out/report.json'), 'utf8'));
  const screen = data.screens.find((s) => s.route === '/list');
  assert.deepEqual(screen.changes, ['본문 간격을 넓혔다']);
  assert.ok(screen.files.includes('src/pages/ListPage.tsx'));
  assert.match(screen.shots[0].before.src, /^data:image\/png;base64,/);
  assert.equal(data.checks.behavior.fail, 1);
  assert.equal(data.decisions[0].default, '화면 안에 둔다');
  // 데이터만으로 다시 그리기
  const again = spawnSync(process.execPath, [join(scripts, 'final-report.mjs'), '--data', 'out/report.json', '--out', 'out/again.html'], { cwd: repo, encoding: 'utf8' });
  assert.equal(again.status, 0, again.stderr);
  gitIn('checkout', '--', 'src/pages/ListPage.tsx');
});

test('설치 질문의 답을 설정과 규칙의 팀 합의 자리에 적고, 다시 돌려도 같다', () => {
  // 하네스 사본(규칙을 고치므로 저장소의 rules를 쓰지 않는다)
  const h = mkdtempSync(join(tmpdir(), 'design-setup-'));
  try {
    const harnessRoot = join(scripts, '..');
    for (const rel of ['scripts/setup-apply.mjs', 'harness.config.example.json', 'rules/behavior.md', 'rules/wording.md', 'rules/workflow.md']) {
      mkdirSync(dirname(join(h, 'design-harness', rel)), { recursive: true });
      writeFileSync(join(h, 'design-harness', rel), readFileSync(join(harnessRoot, rel)));
    }
    writeFileSync(join(h, 'answers.json'), JSON.stringify({
      product: { kind: '업무 관리 화면', users: '매일 오래 쓰는 사무 담당' },
      language: 'ko', support: 'desktop', designSystem: { mode: 'tokenize', tokensFile: 'src/styles/tokens.css' },
      table: 'both', detail: 'drawer', paging: 'pages', icons: 'meaningful', density: 'normal', corners: 'small',
      dateFormat: 'dots', timeFormat: '24h', relativeDates: 'never',
      tools: { lint: 'oxlint', test: 'vitest' }, persona: { method: 'query', key: 'as', roles: ['admin', 'member'] },
      team: { prState: 'ready', merge: 'afterReview', source: 'code', assumptions: 'issue' },
    }));
    const apply = () => spawnSync(process.execPath, ['design-harness/scripts/setup-apply.mjs', '--answers', 'answers.json', '--date', '2026-11-26'], { cwd: h, encoding: 'utf8' });
    const r = apply();
    assert.equal(r.status, 0, r.stderr);
    const config = JSON.parse(readFileSync(join(h, 'harness.config.json'), 'utf8'));
    assert.equal(config.setup.completed, '2026-11-26');
    assert.equal(config.dateFormat.display, 'YYYY.MM.DD');
    assert.equal(config.minTouchTarget, 24);
    assert.deepEqual(config.widths.map((w) => w.name), ['full', 'wide', 'panel', 'laptop']);
    assert.equal(config.persona.method, 'query');
    assert.equal(config.commands.test, 'npx vitest run');
    assert.match(config.design.detail, /서랍/);
    const workflow = readFileSync(join(h, 'design-harness/rules/workflow.md'), 'utf8');
    assert.match(workflow, /- 이 팀의 합의: 코드가 화면의 정본이다/);
    assert.match(readFileSync(join(h, 'design-harness/rules/wording.md'), 'utf8'), /- 이 팀의 합의: 날짜는 YYYY\.MM\.DD/);
    // 다시 돌려도 줄이 늘지 않는다
    assert.equal(apply().status, 0);
    const again = readFileSync(join(h, 'design-harness/rules/workflow.md'), 'utf8');
    assert.equal(again.split('- 이 팀의 합의:').length, workflow.split('- 이 팀의 합의:').length);
    // 팀 합의 줄은 그 규칙 절 안에 있다(다음 규칙 머리 앞)
    const p10 = again.slice(again.indexOf('## P10.'), again.indexOf('## P11.'));
    assert.match(p10, /이 팀의 합의/);
  } finally {
    rmSync(h, { recursive: true, force: true });
  }
});

test('설치 질문: 휴대폰 범위가 있으면 터치 폭을 넣고, oxlint 설정을 만들거나 합친다', () => {
  const h = mkdtempSync(join(tmpdir(), 'design-setup-m-'));
  try {
    const harnessRoot = join(scripts, '..');
    for (const rel of ['scripts/setup-apply.mjs', 'harness.config.example.json', 'rules/mobile.md', 'lint/oxlintrc.example.json']) {
      mkdirSync(dirname(join(h, 'design-harness', rel)), { recursive: true });
      writeFileSync(join(h, 'design-harness', rel), readFileSync(join(harnessRoot, rel)));
    }
    // 기존 oxlint 설정의 다른 규칙과 플러그인은 남아야 한다
    writeFileSync(join(h, '.oxlintrc.json'), JSON.stringify({ plugins: ['react'], jsPlugins: ['./other-plugin.js'], rules: { 'no-console': 'error', 'design/no-dashed-border': 'off' } }));
    writeFileSync(join(h, 'package.json'), JSON.stringify({ name: 'app', dependencies: { react: '19' }, devDependencies: {} }));
    const answers = { support: 'desktop', mobile: { scope: 'approve', when: 'day1', list: 'cards', grid: 'viewOnly' }, tools: { lint: 'oxlint' }, lint: { apply: true } };
    writeFileSync(join(h, 'answers.json'), JSON.stringify(answers));
    const apply = () => spawnSync(process.execPath, ['design-harness/scripts/setup-apply.mjs', '--answers', 'answers.json', '--date', '2026-11-27'], { cwd: h, encoding: 'utf8' });
    const r = apply();
    assert.equal(r.status, 0, r.stderr);
    const config = JSON.parse(readFileSync(join(h, 'harness.config.json'), 'utf8'));
    // 지원 폭 답이 데스크톱이어도 휴대폰에서 결재하면 휴대폰 폭을 잰다
    assert.deepEqual(config.widths.filter((w) => w.touch).map((w) => w.name), ['tablet', 'phone']);
    assert.equal(config.minTouchTarget, 44);
    assert.equal(config.mobile.scope, 'approve');
    assert.match(readFileSync(join(h, 'design-harness/rules/mobile.md'), 'utf8'), /- 이 팀의 합의: 휴대폰에서는 조회와 결재/);
    const rc = JSON.parse(readFileSync(join(h, '.oxlintrc.json'), 'utf8'));
    assert.deepEqual(rc.jsPlugins, ['./other-plugin.js', './design-harness/lint/design-harness-plugin.js']);
    assert.equal(rc.settings.harness.config, 'harness.config.json');
    assert.equal(rc.rules['no-console'], 'error');
    assert.equal(rc.rules['design/no-dashed-border'], 'off', '팀이 끈 규칙은 그대로 둔다');
    assert.equal(rc.rules['design/no-fixed-content-width'], 'warn', '처음에는 warn으로 넣는다');
    assert.match(r.stdout, /oxlint가 없다/);
    // 첫 실행에서 위반이 없던 규칙을 error로 올린다. 다시 돌려도 플러그인이 겹치지 않는다
    writeFileSync(join(h, 'answers.json'), JSON.stringify({ ...answers, lint: { apply: true, errorRules: ['no-fixed-content-width'] } }));
    assert.equal(apply().status, 0);
    const again = JSON.parse(readFileSync(join(h, '.oxlintrc.json'), 'utf8'));
    assert.equal(again.rules['design/no-fixed-content-width'], 'error');
    assert.equal(again.jsPlugins.length, 2);
  } finally {
    rmSync(h, { recursive: true, force: true });
  }
});

test('설치 질문: React가 없는 사이트(package.json에 react 없음)에는 React 전용 규칙을 넣지 않고, 전에 넣은 것도 뺀다', () => {
  const h = mkdtempSync(join(tmpdir(), 'design-setup-noreact-'));
  try {
    const harnessRoot = join(scripts, '..');
    for (const rel of ['scripts/setup-apply.mjs', 'harness.config.example.json', 'rules/architecture.md', 'lint/oxlintrc.example.json']) {
      mkdirSync(dirname(join(h, 'design-harness', rel)), { recursive: true });
      writeFileSync(join(h, 'design-harness', rel), readFileSync(join(harnessRoot, rel)));
    }
    // 예전 설치가 넣은 React 전용 규칙과 팀이 정한 다른 규칙
    writeFileSync(join(h, '.oxlintrc.json'), JSON.stringify({ rules: { 'no-console': 'error', 'design/no-direct-document-listener': 'error', 'design/no-dashed-border': 'warn' } }));
    writeFileSync(join(h, 'package.json'), JSON.stringify({ name: 'puzzle', devDependencies: { vite: '7', oxlint: '1' } }));
    writeFileSync(join(h, 'answers.json'), JSON.stringify({ tools: { lint: 'oxlint' }, lint: { apply: true } }));
    const r = spawnSync(process.execPath, ['design-harness/scripts/setup-apply.mjs', '--answers', 'answers.json', '--date', '2026-12-02'], { cwd: h, encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    const rc = JSON.parse(readFileSync(join(h, '.oxlintrc.json'), 'utf8'));
    const names = Object.keys(rc.rules);
    assert.equal(rc.rules['no-console'], 'error');
    // 바닐라 JS에서 document.addEventListener는 정상이다
    assert.ok(!names.includes('design/no-direct-document-listener'), names.join(', '));
    assert.ok(!names.includes('design/no-dashed-border'));
    assert.ok(!names.some((n) => /^react(-hooks|-perf)?\//.test(n)), names.join(', '));
    assert.ok(!rc.plugins.includes('react'), rc.plugins.join(', '));
    // JS 문자열을 보는 규칙은 남는다
    for (const n of ['design/no-slop-copy', 'design/no-placeholder-asset', 'design/no-relative-date']) assert.ok(names.includes(n), n);
    const config = JSON.parse(readFileSync(join(h, 'harness.config.json'), 'utf8'));
    assert.equal(config.frontend.framework, 'none');
    assert.match(r.stdout, /React 전용 규칙 \d+개를 넣지 않았다/);
    assert.match(readFileSync(join(h, 'design-harness/rules/architecture.md'), 'utf8'), /- 이 팀의 합의: React를 쓰지 않는다/);
  } finally {
    rmSync(h, { recursive: true, force: true });
  }
});
