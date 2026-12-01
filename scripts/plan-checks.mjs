#!/usr/bin/env node
// 점검 계획: git diff로 바뀐 범위를 읽어 돌릴 점검만 고른다(docs/token-budget.md).
//   문구만 바뀜      → 린트와 문구 규칙(W)
//   화면 하나        → 린트, 타입 검사, 그 화면만 캡처, 반응형, (떠 있는 창이나 덮는 창을 쓰면) 동작 점검, 그 화면만 디자인 평가
//   공용 부품        → 같은 종류 전수 목록, 쓰는 화면 모두의 동작 점검과 캡처, 코드 리뷰
//   토큰과 전역 CSS  → 모든 화면 캡처, 반응형, 디자인 평가
//   업무 규칙, 상태  → 린트, 타입 검사, 시험, 코드 리뷰, 구조와 시험 규칙(A, T)
//   훅과 쿼리        → 위와 같고 다시 그리기와 캐시 규칙(F1, F2, F5)
//   빌드 설정        → 빌드, 번들 예산(F4), 시험
//   화면과 공용 부품 → 위의 화면 점검에 디자인 안티패턴 측정(slop-audit), 요청 밖 모양 변경(visual-diff)
//   검색 노출        → frontend.seo이면 Next 경로의 page, layout, lib/seo가 바뀔 때 seo-audit(G)
//   문서만           → 점검 없음
// 같은 커밋과 같은 바뀜에서 이미 찍은 화면은 "캐시"로 적는다(design-shots가 다시 찍지 않고 재사용한다).
//
//   node design-harness/scripts/plan-checks.mjs                     작업 트리와 HEAD의 차이
//   node design-harness/scripts/plan-checks.mjs --base origin/main  기준 브랜치와의 차이
//   node design-harness/scripts/plan-checks.mjs --files src/pages/LoansPage.tsx   고치기 전에 미리 보기
//   node design-harness/scripts/plan-checks.mjs --json              JSON으로
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { changedFiles, classify, diffOf, familiesOf, isCopyOnly, layerOf, routesForScreen, screensUsing, workingStateKey } from './lib/changes.mjs';

const { values } = parseArgs({
  options: {
    base: { type: 'string', default: 'HEAD' },
    files: { type: 'string', multiple: true },
    config: { type: 'string' },
    json: { type: 'boolean', default: false },
  },
});

const cwd = process.cwd();
const harnessRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const H = relative(cwd, harnessRoot).replaceAll('\\', '/') || '.';
const configPath = resolve(values.config ?? process.env.HARNESS_CONFIG ?? 'harness.config.json');
const config = existsSync(configPath) ? JSON.parse(readFileSync(configPath, 'utf8')) : {};
const cmd = { lint: 'npx oxlint', typecheck: 'npx tsc --noEmit', test: 'npm test', ...(config.commands ?? {}) };

// ---------- 바뀐 파일 ----------
let files;
if (values.files?.length) {
  files = values.files.flatMap((f) => f.split(',')).filter(Boolean).map((path) => ({ path: path.replaceAll('\\', '/'), status: existsSync(resolve(cwd, path)) ? 'M' : 'A', planned: true }));
} else {
  files = changedFiles({ base: values.base, cwd });
  if (files === null) {
    console.error(`git diff를 읽지 못했습니다(기준: ${values.base}). git 저장소 안에서 돌리거나 --files로 파일을 주세요.`);
    process.exit(1);
  }
}

const items = files.map((f) => {
  let kind = classify(f.path, config);
  // 화면과 공용 부품은 문구만 바뀌었으면 copy로 내린다(미리 보기에서는 알 수 없다)
  if ((kind === 'screen' || kind === 'shared') && f.status === 'M' && !f.planned && isCopyOnly(diffOf(f.path, { base: values.base, cwd }))) kind = 'copy';
  return { ...f, kind };
});

// ---------- 규칙: 기계 검사가 있는 규칙은 브리프에 넣지 않는다 ----------
function readRules() {
  const dir = join(harnessRoot, 'rules');
  const rules = [];
  if (!existsSync(dir)) return rules;
  for (const name of readdirSync(dir).filter((n) => n.endsWith('.md') && n !== 'README.md')) {
    let current = null;
    // Windows 작업 트리는 CRLF일 수 있다(core.autocrlf). \r이 남으면 머리 정규식이 맞지 않는다
    for (const line of readFileSync(join(dir, name), 'utf8').split(/\r?\n/)) {
      const h = line.match(/^## ([A-Z]\d+)\. (.+)$/);
      if (h) {
        current = { id: h[1], title: h[2], file: `rules/${name}`, machine: null };
        rules.push(current);
      } else if (current && line.startsWith('- 기계 검사 있음:')) current.machine = line.replace('- 기계 검사 있음:', '').trim();
    }
  }
  return rules;
}
const rules = readRules();
const ruleLetters = new Set();
// 글자 전체가 아니라 번호 몇 개만 넣을 때(A, F, T는 파일 층에 따라 다르다)
const ruleIds = new Set();
const addIds = (...ids) => ids.forEach((id) => ruleIds.add(id));
// 번호 머리가 없는 표 꼴 문서(rules/anti-patterns.md)는 문서째 브리프에 넣는다
const extraBrief = new Map();
const frontend = config.frontend ?? {};
const isNextRoute = (file) => frontend.framework === 'next' && /(^|\/)app\//.test(file);
const SEO_FILE = /(^|\/)app\/(.*\/)?(page|layout)\.[cm]?[jt]sx?$|(^|\/)app\/(sitemap|robots)\.[cm]?[jt]s$|(^|\/)lib\/seo\.[cm]?[jt]s$/;

// ---------- 점검 고르기 ----------
const steps = [];
const add = (step) => {
  const same = steps.find((s) => s.id === step.id);
  if (same) {
    same.targets = [...new Set([...(same.targets ?? []), ...(step.targets ?? [])])];
    same.why = [...new Set([...same.why, ...step.why])];
  } else steps.push({ ...step, why: [...step.why] });
};
const allRoutes = (config.routes?.list ?? []).map((r) => r.path);
const codeFiles = items.filter((i) => ['routes', 'screen', 'shared', 'logic', 'hook', 'copy', 'tokens', 'style', 'test', 'story'].includes(i.kind) && i.status !== 'D').map((i) => i.path);
const slopRoutes = new Set();
let antiPatterns = false;
const unknownScreens = [];
const screenRoutes = new Set();
const behaviorRoutes = new Set();
const inventories = [];

const usesFloatingOrDialog = (file) => {
  const abs = resolve(cwd, file);
  // 아직 없는 파일(미리 보기)은 알 수 없으므로 동작 점검에 넣는다
  if (!existsSync(abs)) return true;
  const names = [config.components?.floatingPrimitive?.name, ...(config.components?.dialogs ?? []), config.components?.chip, config.components?.datePicker].filter(Boolean);
  const text = readFileSync(abs, 'utf8');
  return /aria-haspopup|aria-modal|role="dialog"/.test(text) || names.some((n) => new RegExp(`<${n}\\b`).test(text));
};

for (const it of items) {
  if (it.status === 'D') continue;
  switch (it.kind) {
    case 'copy':
      ruleLetters.add('W');
      add({ id: 'lint', what: '린트', why: [`문구만 바뀜: ${it.path}`] });
      break;
    case 'screen': {
      ['M', 'L', 'S', 'W'].forEach((l) => ruleLetters.add(l));
      addIds('A3', 'A4', 'F1', 'F2', 'F3');
      if (isNextRoute(it.path)) addIds('A7');
      antiPatterns = true;
      add({ id: 'lint', what: '린트', why: [`화면: ${it.path}`] });
      add({ id: 'typecheck', what: '타입 검사', why: [`화면: ${it.path}`] });
      const routes = routesForScreen(it.path, config, cwd);
      if (routes.length === 0) unknownScreens.push(it.path);
      routes.forEach((r) => screenRoutes.add(r));
      routes.forEach((r) => slopRoutes.add(r));
      if (usesFloatingOrDialog(it.path)) routes.forEach((r) => behaviorRoutes.add(r));
      break;
    }
    case 'shared': {
      ['C', 'M', 'S'].forEach((l) => ruleLetters.add(l));
      addIds('A3', 'F1', 'F2', 'F3', 'T1');
      antiPatterns = true;
      add({ id: 'lint', what: '린트', why: [`공용 부품: ${it.path}`] });
      add({ id: 'typecheck', what: '타입 검사', why: [`공용 부품: ${it.path}`] });
      add({ id: 'test', what: '시험', why: [`공용 부품: ${it.path}`] });
      const fams = familiesOf(it.path);
      inventories.push({ file: it.path, families: fams.map((f) => f.name), search: fams.map((f) => f.search).join('|') || null });
      const users = screensUsing(it.path, config, cwd);
      const routes = users.flatMap((u) => routesForScreen(u, config, cwd));
      // 닫힘과 키보드를 맡는 부품이면 가족 전체가 쓰이는 모든 화면을 본다
      const wide = fams.some((f) => f.name === '떠 있는 창' || f.name === '덮는 창');
      (wide ? allRoutes : routes).forEach((r) => behaviorRoutes.add(r));
      (routes.length ? routes : allRoutes.slice(0, 1)).forEach((r) => screenRoutes.add(r));
      (routes.length ? routes : allRoutes.slice(0, 1)).forEach((r) => slopRoutes.add(r));
      add({ id: 'code-review', what: '코드 리뷰(요청 밖 변경, 전수 누락)', why: [`공용 부품: ${it.path}`] });
      break;
    }
    case 'tokens':
    case 'style':
      ['L', 'S'].forEach((l) => ruleLetters.add(l));
      add({ id: 'lint', what: '린트', why: [`토큰이나 전역 스타일: ${it.path}`] });
      add({ id: 'build', what: '빌드', why: [`토큰이나 전역 스타일: ${it.path}`] });
      allRoutes.forEach((r) => screenRoutes.add(r));
      allRoutes.forEach((r) => slopRoutes.add(r));
      antiPatterns = true;
      break;
    case 'routes':
      add({ id: 'lint', what: '린트', why: [`화면 경로 목록: ${it.path}`] });
      add({ id: 'typecheck', what: '타입 검사', why: [`화면 경로 목록: ${it.path}`] });
      break;
    case 'logic': {
      // 층(rules/architecture.md A1)에 따라 붙일 규칙이 다르다. 층을 모르면 순수 함수와 상수 규칙을 넣는다
      const layer = layerOf(it.path, config);
      if (layer === 'api') addIds('A1', 'A3', 'A5', 'T1', 'T3');
      else if (layer === 'state') addIds('A1', 'A2', 'A5', 'A6', 'F1', 'F2', 'F5', 'T1', 'T2');
      else addIds('A1', 'A2', 'A4', 'T1', 'T2');
      if (isNextRoute(it.path)) addIds('A7');
      add({ id: 'lint', what: '린트', why: [`업무 규칙이나 상태: ${it.path}`] });
      add({ id: 'typecheck', what: '타입 검사', why: [`업무 규칙이나 상태: ${it.path}`] });
      add({ id: 'test', what: '시험', why: [`업무 규칙이나 상태: ${it.path}`] });
      add({ id: 'code-review', what: '코드 리뷰(업무 규칙, 서버 계약, 상태)', why: [`업무 규칙이나 상태: ${it.path}`] });
      break;
    }
    case 'hook':
      addIds('A1', 'A2', 'A5', 'A6', 'F1', 'F2', 'F5', 'T1', 'T2');
      add({ id: 'lint', what: '린트', why: [`훅이나 쿼리: ${it.path}`] });
      add({ id: 'typecheck', what: '타입 검사', why: [`훅이나 쿼리: ${it.path}`] });
      add({ id: 'test', what: '시험', why: [`훅이나 쿼리: ${it.path}`] });
      add({ id: 'code-review', what: '코드 리뷰(상태 자리, 효과, 캐시)', why: [`훅이나 쿼리: ${it.path}`] });
      break;
    case 'build':
      addIds('F4');
      add({ id: 'build', what: '빌드', why: [`빌드 설정: ${it.path}`] });
      add({ id: 'bundle', what: '번들 예산(rules/performance.md F4)', why: [`빌드 설정: ${it.path}`] });
      add({ id: 'test', what: '시험', why: [`빌드 설정: ${it.path}`] });
      break;
    case 'test':
    case 'story':
      add({ id: 'test', what: '시험', why: [`시험이나 story: ${it.path}`] });
      break;
    case 'config':
      add({ id: 'build', what: '빌드', why: [`설정: ${it.path}`] });
      add({ id: 'test', what: '시험', why: [`설정: ${it.path}`] });
      break;
    default:
      break;
  }
}

// 검색 노출(rules/seo.md): frontend.seo인 프로젝트에서 경로의 메타를 만드는 파일이 바뀌면
const seoFiles = items.filter((i) => i.status !== 'D' && SEO_FILE.test(i.path));
if (frontend.seo && seoFiles.length) {
  ruleLetters.add('G');
  add({ id: 'seo', what: '검색 노출 점검(메타, h1, JSON-LD, robots, sitemap)', why: seoFiles.map((i) => `메타를 만드는 파일: ${i.path}`) });
}
if (antiPatterns) extraBrief.set('X', { id: 'X', title: '디자인 안티패턴 대체표(기본값 대신 쓸 것)', file: 'rules/anti-patterns.md' });

// 캐시: 같은 작업 상태(커밋과 바뀜)에서 이미 찍은 화면
const state = workingStateKey(cwd);
const outDir = resolve(cwd, config.project?.outDir ?? '.design-review');
const cacheFile = join(outDir, 'shots-cache.json');
const cache = existsSync(cacheFile) ? JSON.parse(readFileSync(cacheFile, 'utf8')) : {};
const role = config.persona?.roles?.[0] ?? null;
const shotWidths = config.shotWidths ?? (config.widths ?? []).map((w) => w.name);
const cached = (route) => state && shotWidths.length > 0 && shotWidths.every((w) => cache[`${state.key}|route|${route}|${w}|${role}`]);

if (screenRoutes.size) {
  const routes = [...screenRoutes];
  const fresh = routes.filter((r) => !cached(r));
  add({ id: 'shots', what: '화면 찍기와 axe, 넘침', why: ['화면이 바뀜'], targets: routes, cachedTargets: routes.filter(cached) });
  if (fresh.length === 0) steps.find((s) => s.id === 'shots').note = '모두 캐시에 있다. design-shots를 돌려도 다시 찍지 않는다.';
  add({ id: 'responsive', what: '반응형 점검', why: ['배치가 바뀔 수 있음'], targets: routes });
  add({ id: 'design-review', what: '디자인 평가(바뀐 화면만, 칸마다 스킬 한 번)', why: ['화면이 바뀜'], targets: routes });
}
if (slopRoutes.size) add({ id: 'slop', what: '디자인 안티패턴 측정(rules/anti-patterns.md)', why: ['화면이나 공용 부품, 토큰이 바뀜'], targets: [...slopRoutes] });
// 요청 밖 모양 변경: 바뀐 화면 밖의 화면이 같은지 본다. 토큰처럼 모든 화면이 바뀌는 변경에는 두지 않는다
const untouched = allRoutes.filter((r) => !screenRoutes.has(r));
if (screenRoutes.size && untouched.length && !items.some((i) => ['tokens', 'style'].includes(i.kind) && i.status !== 'D')) add({ id: 'visual-diff', what: '요청 밖 모양 변경(바뀐 화면 밖 캡처를 기준과 견줌, rules/workflow.md P3)', why: ['화면이나 공용 부품이 바뀜'], targets: untouched, changed: [...screenRoutes] });
if (behaviorRoutes.size) add({ id: 'behavior', what: '동작 점검(떠 있는 창, 덮는 창, 검색 칸)', why: ['떠 있는 창이나 덮는 창을 쓰는 화면이나 부품이 바뀜'], targets: [...behaviorRoutes] });
// 모바일 구조(rules/mobile.md): 휴대폰에서 쓰는 제품이면 화면과 공용 부품에 R 규칙을 붙이고, 구조 바꿈 표가 없으면 그것부터 만들게 한다
const mobileOn = (config.mobile?.scope && config.mobile.scope !== 'none') || (config.widths ?? []).some((w) => w.touch);
if (mobileOn && items.some((i) => ['screen', 'shared', 'tokens', 'style'].includes(i.kind) && i.status !== 'D')) {
  ruleLetters.add('R');
  if (!config.mobile?.structureDoc) add({ id: 'mobile-structure', what: '모바일 구조 바꿈 표 먼저(rules/mobile.md R1)', why: ['휴대폰에서 쓰는 제품인데 설정 mobile.structureDoc이 비어 있음'] });
}
if (inventories.length) add({ id: 'inventory', what: '같은 종류 전수 목록(rules/workflow.md P4)', why: inventories.map((i) => `${i.file}: ${i.families.join(', ') || '가족 미상'}`) });

// 명령과 맡길 작업자(docs/model-routing.md)
const q = (s) => (/\s/.test(s) ? `"${s}"` : s);
const lintFiles = codeFiles.filter((f) => /\.[cm]?[jt]sx?$/.test(f));
const ROUTE_RE = (routes) => `'^(${routes.map((r) => r.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})$'`;
for (const s of steps) {
  switch (s.id) {
    case 'lint':
      s.command = lintFiles.length ? `${cmd.lint} ${lintFiles.map(q).join(' ')}` : cmd.lint;
      s.agent = 'test-runner';
      break;
    case 'typecheck':
      s.command = cmd.typecheck;
      s.agent = 'test-runner';
      break;
    case 'build':
      s.command = cmd.build ?? cmd.typecheck;
      s.agent = 'test-runner';
      break;
    case 'bundle':
      s.command = `node ${H}/scripts/bundle-budget.mjs`;
      s.agent = 'test-runner';
      s.note = '빌드 뒤에 돌린다. 새 의존성을 더했으면 전후 크기를 보고에 적는다.';
      break;
    case 'slop':
      s.command = `node ${H}/scripts/slop-audit.mjs --route ${ROUTE_RE(s.targets)}`;
      s.agent = 'test-runner';
      break;
    case 'visual-diff': {
      const out = config.project?.outDir ?? '.design-review';
      s.command = [`node ${H}/scripts/design-shots.mjs ${s.targets.map((r) => `--route ${r}`).join(' ')} --name after`, `node ${H}/scripts/visual-diff.mjs --current ${out}/after ${s.changed.map((r) => `--changed ${r}`).join(' ')}`].join('\n');
      s.agent = 'test-runner';
      s.note = `기준이 없으면 작업 전 커밋에서 같은 경로를 --name before로 찍고 visual-diff --save-baseline --current ${out}/before로 저장한다.`;
      break;
    }
    case 'seo':
      s.command = `node ${H}/scripts/seo-audit.mjs`;
      s.agent = 'test-runner';
      s.note = 'Next 메타는 서버가 그린다. 운영 빌드(next build && next start)에서 재는 것이 정확하다.';
      break;
    case 'test':
      s.command = cmd.test;
      s.agent = 'test-runner';
      break;
    case 'shots':
      s.command = `node ${H}/scripts/design-shots.mjs ${s.targets.map((r) => `--route ${r}`).join(' ')}`;
      s.agent = 'test-runner';
      break;
    case 'responsive':
      s.command = `node ${H}/scripts/responsive-audit.mjs --route ${ROUTE_RE(s.targets)}`;
      s.agent = 'test-runner';
      break;
    case 'behavior':
      s.command = `node ${H}/scripts/behavior-audit.mjs --route ${ROUTE_RE(s.targets)}`;
      s.agent = 'test-runner';
      break;
    case 'design-review':
      s.agent = 'design-reviewer';
      break;
    case 'code-review':
      s.agent = 'code-reviewer';
      break;
    case 'mobile-structure':
      s.agent = 'coordinator';
      s.note = 'skills-map.md 3절 3-3 순서(impeccable shape, adapt와 모바일 스킬)로 표를 만들고 경로를 설정 mobile.structureDoc에 적은 뒤 화면을 만든다.';
      break;
    case 'inventory':
      s.command = inventories.filter((i) => i.search).map((i) => `rg -n "${i.search}" ${config.project?.srcDir ?? 'src'}`).join('\n') || null;
      s.agent = 'researcher';
      break;
    default:
      break;
  }
}

const ORDER = ['mobile-structure', 'lint', 'typecheck', 'build', 'bundle', 'test', 'inventory', 'shots', 'responsive', 'slop', 'visual-diff', 'behavior', 'seo', 'design-review', 'code-review'];
steps.sort((a, b) => ORDER.indexOf(a.id) - ORDER.indexOf(b.id));

const level = steps.length === 0
  ? '점검 없음'
  : items.some((i) => ['tokens', 'style'].includes(i.kind))
    ? '전체'
    : items.some((i) => i.kind === 'shared')
      ? '공용 부품'
      : items.some((i) => i.kind === 'screen')
        ? '화면'
        : items.some((i) => ['logic', 'hook'].includes(i.kind))
          ? '업무 규칙'
          : items.some((i) => i.kind === 'build')
            ? '빌드 설정'
            : items.some((i) => i.kind === 'copy')
              ? '문구만'
              : steps.some((s) => s.id === 'seo') && items.every((i) => ['docs', 'other'].includes(i.kind))
                ? '검색 노출'
                : '시험만';

const wanted = (r) => ruleLetters.has(r.id[0]) || ruleIds.has(r.id);
const briefRules = [...rules.filter((r) => wanted(r) && !r.machine), ...extraBrief.values()];
const machineRules = rules.filter((r) => wanted(r) && r.machine);
const plan = {
  base: values.files?.length ? '(미리 보기: --files)' : values.base,
  state: state ? { head: state.head.slice(0, 12), key: state.key } : null,
  level,
  files: items.map(({ path, status, kind }) => ({ path, status, kind })),
  steps,
  unknownScreens,
  briefRules: briefRules.map((r) => ({ id: r.id, title: r.title, file: r.file })),
  machineRules: machineRules.map((r) => ({ id: r.id, title: r.title, check: r.machine })),
};

if (values.json) {
  console.log(JSON.stringify(plan, null, 2));
  process.exit(0);
}

const KIND = { routes: '화면 경로 목록', screen: '화면', shared: '공용 부품', copy: '문구만', tokens: '토큰', style: '스타일', logic: '업무 규칙', hook: '훅과 쿼리', build: '빌드 설정', test: '시험', story: 'story', docs: '문서', config: '설정', other: '기타' };
const L = [`# 점검 계획: ${level}`, '', `- 기준: ${plan.base}${state ? `, HEAD ${plan.state.head}, 작업 상태 ${state.key}` : ''}`, ''];
L.push('## 바뀐 파일', '', ...items.map((i) => `- ${i.status} ${i.path} (${KIND[i.kind]})`), '');
if (steps.length === 0) L.push('돌릴 점검이 없다(문서나 범위 밖 파일만 바뀜).');
else {
  L.push('## 돌릴 점검', '');
  steps.forEach((s, n) => {
    L.push(`${n + 1}. ${s.what}  맡길 곳: ${s.agent}${s.targets?.length ? `  대상: ${s.targets.join(', ')}` : ''}`);
    L.push(`   - 왜: ${s.why.join('; ')}`);
    if (s.command) L.push(...s.command.split('\n').map((c) => `   - 명령: \`${c}\``));
    if (s.cachedTargets?.length) L.push(`   - 캐시: ${s.cachedTargets.join(', ')} (같은 작업 상태에서 찍은 결과가 있다)`);
    if (s.note) L.push(`   - ${s.note}`);
  });
}
if (unknownScreens.length) L.push('', `화면 경로를 모르는 화면 파일: ${unknownScreens.join(', ')}. 설정 routes.list[].source에 파일을 적거나 routes.fromFile을 맞춘다.`);
if (briefRules.length) L.push('', '## 브리프에 넣을 규칙(번호만 적고 원문을 읽게 한다)', '', briefRules.map((r) => r.id).join(', '));
if (machineRules.length) L.push('', '## 브리프에서 뺄 규칙(기계 검사 있음, 위반은 린트와 스크립트가 알린다)', '', ...machineRules.map((r) => `- ${r.id} ${r.title}: ${r.machine}`));
console.log(L.join('\n'));
