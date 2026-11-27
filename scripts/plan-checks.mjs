#!/usr/bin/env node
// 점검 계획: git diff로 바뀐 범위를 읽어 돌릴 점검만 고른다(docs/token-budget.md).
//   문구만 바뀜      → 린트와 문구 규칙(W)
//   화면 하나        → 린트, 타입 검사, 그 화면만 캡처, 반응형, (떠 있는 창이나 덮는 창을 쓰면) 동작 점검, 그 화면만 디자인 평가
//   공용 부품        → 같은 종류 전수 목록, 쓰는 화면 모두의 동작 점검과 캡처, 코드 리뷰
//   토큰과 전역 CSS  → 모든 화면 캡처, 반응형, 디자인 평가
//   업무 규칙, 상태  → 린트, 타입 검사, 시험, 코드 리뷰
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
import { changedFiles, classify, diffOf, familiesOf, isCopyOnly, routesForScreen, screensUsing, workingStateKey } from './lib/changes.mjs';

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
    for (const line of readFileSync(join(dir, name), 'utf8').split('\n')) {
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
const codeFiles = items.filter((i) => ['routes', 'screen', 'shared', 'logic', 'copy', 'tokens', 'style', 'test', 'story'].includes(i.kind) && i.status !== 'D').map((i) => i.path);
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
      add({ id: 'lint', what: '린트', why: [`화면: ${it.path}`] });
      add({ id: 'typecheck', what: '타입 검사', why: [`화면: ${it.path}`] });
      const routes = routesForScreen(it.path, config, cwd);
      if (routes.length === 0) unknownScreens.push(it.path);
      routes.forEach((r) => screenRoutes.add(r));
      if (usesFloatingOrDialog(it.path)) routes.forEach((r) => behaviorRoutes.add(r));
      break;
    }
    case 'shared': {
      ['C', 'M', 'S'].forEach((l) => ruleLetters.add(l));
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
      add({ id: 'code-review', what: '코드 리뷰(요청 밖 변경, 전수 누락)', why: [`공용 부품: ${it.path}`] });
      break;
    }
    case 'tokens':
    case 'style':
      ['L', 'S'].forEach((l) => ruleLetters.add(l));
      add({ id: 'lint', what: '린트', why: [`토큰이나 전역 스타일: ${it.path}`] });
      add({ id: 'build', what: '빌드', why: [`토큰이나 전역 스타일: ${it.path}`] });
      allRoutes.forEach((r) => screenRoutes.add(r));
      break;
    case 'routes':
      add({ id: 'lint', what: '린트', why: [`화면 경로 목록: ${it.path}`] });
      add({ id: 'typecheck', what: '타입 검사', why: [`화면 경로 목록: ${it.path}`] });
      break;
    case 'logic':
      add({ id: 'lint', what: '린트', why: [`업무 규칙이나 상태: ${it.path}`] });
      add({ id: 'typecheck', what: '타입 검사', why: [`업무 규칙이나 상태: ${it.path}`] });
      add({ id: 'test', what: '시험', why: [`업무 규칙이나 상태: ${it.path}`] });
      add({ id: 'code-review', what: '코드 리뷰(업무 규칙, 서버 계약, 상태)', why: [`업무 규칙이나 상태: ${it.path}`] });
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

const ORDER = ['mobile-structure', 'lint', 'typecheck', 'build', 'test', 'inventory', 'shots', 'responsive', 'behavior', 'design-review', 'code-review'];
steps.sort((a, b) => ORDER.indexOf(a.id) - ORDER.indexOf(b.id));

const level = items.every((i) => ['docs', 'other'].includes(i.kind))
  ? '점검 없음'
  : items.some((i) => ['tokens', 'style'].includes(i.kind))
    ? '전체'
    : items.some((i) => i.kind === 'shared')
      ? '공용 부품'
      : items.some((i) => i.kind === 'screen')
        ? '화면'
        : items.some((i) => i.kind === 'logic')
          ? '업무 규칙'
          : items.some((i) => i.kind === 'copy')
            ? '문구만'
            : '시험만';

const briefRules = rules.filter((r) => ruleLetters.has(r.id[0]) && !r.machine);
const machineRules = rules.filter((r) => ruleLetters.has(r.id[0]) && r.machine);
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

const KIND = { routes: '화면 경로 목록', screen: '화면', shared: '공용 부품', copy: '문구만', tokens: '토큰', style: '스타일', logic: '업무 규칙', test: '시험', story: 'story', docs: '문서', config: '설정', other: '기타' };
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
