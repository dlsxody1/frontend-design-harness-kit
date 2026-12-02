#!/usr/bin/env node
// 설치 질문의 답(JSON)을 harness.config.json과 규칙의 "팀 합의의 예" 자리에 적는다. skills/harness-setup/SKILL.md가 부른다.
// 같은 답으로 다시 돌려도 결과가 같다(규칙에 적은 줄은 바꿔 쓴다). 끝나면 설정에 setup.completed를 남겨 다음부터 다시 묻지 않게 한다.
//
//   node design-harness/scripts/setup-apply.mjs --answers .design-review/setup-answers.json
//   node design-harness/scripts/setup-apply.mjs --answers a.json --config harness.config.json --dry-run
//
// 답의 꼴(모두 선택, 모르는 칸은 비운다. 비운 칸은 설정 예시의 값을 그대로 둔다)
//   product: { name, kind, users }          language: 'ko' | 'en' | 'ja'
//   support: 'desktop' | 'tablet' | 'mobile'
//   designSystem: { mode: 'existing' | 'tokenize' | 'default', tokensFile, vendorGlobs: ['src/components/ui/**'], focusStyle: 'existing' | 'harness' }
//     mode가 existing이면 디자인 시스템 부품 폴더(vendorGlobs, 없으면 components.json에서 찾음)를 모양 규칙의 allow에 넣고, focusStyle이 harness가 아니면 S1 린트를 끈다
//   table: 'grid' | 'table' | 'both'        detail: 'drawer' | 'modal' | 'page'      paging: 'pages' | 'infinite' | 'all'
//   density: 'compact' | 'normal' | 'comfortable'   corners: 'small' | 'round' | 'square'   icons: 'meaningful' | 'iconOnlyOk' | 'none'
//   tone: 'trust' | 'friendly' | 'premium' | 'lively'   depth: 'flat' | 'layered'   background: 'solid' | 'gradient'   motion: 'state' | 'subtle'
//   palette: { from: 'Color Hunt warm', url, roles: { canvas, surface, ink, line, primary, onPrimary, primarySoft } }   (find-palettes 견본의 역할별 색)
//   designReasons: { corners: '사용자가 말한 이유' }   designBy: 'user' | 'recommended'
//     디자인 상담(skills/design-consult)의 답. 고른 값에 맞춰 린트와 slop-audit 기준을 바꾸고(DESIGN_EFFECTS),
//     결정 이력을 design.decisions에 쌓고 design.decisionsDoc(기본 docs/design-decisions.md)에 표로 쓴다
//   dateFormat: 'iso-weekday' | 'iso' | 'dots' | 'us'   timeFormat: '24h' | 'ampm'   numbers: 'comma' | 'plain'   relativeDates: 'never' | 'allowed'
//   tools: { lint: 'oxlint' | 'eslint' | 'none', test: 'vitest' | 'jest' | 'none', e2e: 'playwright' | 'none', lintCommand, typecheckCommand, testCommand }
//   mock: { kind: 'msw' | 'mode' | 'none', baseUrl, startCommand }
//   persona: { method: 'localStorage' | 'query' | 'cookie' | 'none', key, roles: [] }
//   team: { prState: 'ready' | 'draft', merge: 'afterReview' | 'author', source: 'code' | 'design', assumptions: 'issue' | 'ask' }
//   mobile: { scope: 'none' | 'view' | 'approve' | 'full', when: 'day1' | 'firstScreen', list: 'cards' | 'table', grid: 'form' | 'viewOnly', structureDoc }
//     scope가 none이 아니면 지원 폭은 휴대폰(375)까지로 올린다. 휴대폰과 태블릿 폭에는 touch: true를 붙인다(rules/mobile.md R9).
//   frontend: { framework: 'vite' | 'next', seo: true | false, serverState: 'tanstack-query' | 'swr' | 'rtk-query' | 'none',
//               clientState: 'zustand' | 'jotai' | 'redux-toolkit' | 'context' | 'none', form: 'react-hook-form' | 'none',
//               reactCompiler: true | false, bundleBudget: { initialKb, chunkKb } }
//     설정 frontend에 적고(층과 API 클라이언트 목록은 예시 값을 둔다), rules/architecture.md의 라이브러리별 규약에서 고른 항목 아래와
//     A7(프레임워크), F2(React Compiler)에 팀 합의 줄을 적는다. reactCompiler가 false이면 oxlint 설정에 react-perf 규칙을 warn으로 합친다.
//     복사할 템플릿(templates/frontend/...) 목록을 출력한다(복사는 하지 않는다).
//   landing: { routes: ['^/$', '^/pricing'], files: ['src/app/(marketing)/**'] }
//     마케팅 랜딩 경로와 파일. 이 둘에서는 rules/anti-patterns.md "랜딩 예외"의 항목만 taste-skill(skills-map.md 13절)을 따른다
//   lint: { apply: true, configPath: '.oxlintrc.json', level: 'warn' | 'error', errorRules: ['no-dashed-border', ...] }
//     oxlint 설정 파일을 만들거나 하네스 플러그인, settings, design/* 규칙을 합친다. 이미 있는 다른 규칙과 플러그인은 그대로 둔다.
//     처음에는 level(기본 warn)로 넣고, 첫 실행에서 위반이 0인 규칙을 errorRules로 주어 다시 돌리면 error로 올린다.
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const { values } = parseArgs({
  options: {
    answers: { type: 'string' },
    config: { type: 'string', default: 'harness.config.json' },
    date: { type: 'string' },
    'dry-run': { type: 'boolean', default: false },
  },
});
if (!values.answers) {
  console.error('쓰는 법: node design-harness/scripts/setup-apply.mjs --answers <답 JSON> [--config harness.config.json]');
  process.exit(1);
}
const harnessRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const answers = JSON.parse(readFileSync(resolve(values.answers), 'utf8'));
const configPath = resolve(values.config);
const config = JSON.parse(readFileSync(existsSync(configPath) ? configPath : join(harnessRoot, 'harness.config.example.json'), 'utf8'));
const today = values.date ?? new Date().toISOString().slice(0, 10);
const written = [];
const set = (path, value) => {
  if (value === undefined || value === null || value === '') return;
  const keys = path.split('.');
  let o = config;
  for (const k of keys.slice(0, -1)) o = o[k] ??= {};
  o[keys.at(-1)] = value;
  written.push(path);
};
const a = answers;

// ---------- 설정 ----------
if (a.product) set('product', { ...(config.product ?? {}), ...a.product });
set('project.language', a.language);
set('hooks.language', a.language);
if (a.language && a.language !== 'ko') set('lint.no-relative-date.relativeWords', a.language === 'en' ? ['today', 'yesterday'] : []);

const WIDTHS = {
  desktop: [['full', 1920, 1080], ['wide', 1440, 900], ['laptop', 1280, 800]],
  tablet: [['full', 1920, 1080], ['wide', 1440, 900], ['laptop', 1280, 800], ['tablet', 768, 1024, true]],
  mobile: [['wide', 1440, 900], ['laptop', 1280, 800], ['tablet', 768, 1024, true], ['phone', 375, 812, true]],
};
// 휴대폰으로 무엇이든 하면 휴대폰 폭을 잰다. 지원 폭 답이 데스크톱이어도 올린다
const mobileScope = a.mobile?.scope;
const support = mobileScope && mobileScope !== 'none' ? 'mobile' : a.support;
if (support) {
  const panel = (config.widths ?? []).find((w) => w.sidePanel);
  const widths = WIDTHS[support].map(([name, width, height, touch]) => ({ name, width, height, sidePanel: false, ...(touch ? { touch: true } : {}) }));
  if (panel) widths.splice(2, 0, panel);
  set('widths', widths);
  set('shotWidths', support === 'mobile' ? ['wide', 'phone'] : ['wide', ...(panel ? [panel.name] : [])]);
  set('minTouchTarget', support === 'desktop' ? 24 : 44);
}
if (a.designSystem?.tokensFile) {
  set('tokens.file', a.designSystem.tokensFile);
  set('lint.no-hardcoded-style.hint', `${a.designSystem.tokensFile}의 토큰(CSS 변수)`);
}
// 기존 디자인 시스템이 있는 프로젝트: 그 시스템의 부품 폴더(예: shadcn의 components/ui)가 모양의 정본이다.
// 하네스의 모양 규칙(포커스, 그림자, 토큰 밖 값, slop 패턴)은 그 폴더에 걸지 않고, 화면 코드에만 건다.
// 폴더를 답하지 않았으면 shadcn의 components.json에서 찾는다.
// 별칭(@/components/ui)을 실제 폴더로 푼다. tsconfig(또는 tsconfig.app.json)의 paths를 따르고,
// 못 찾으면 src/가 있으면 src/, 없으면 루트(src 없는 Next)로 본다
function resolveAlias(spec) {
  const m = spec.match(/^([@~#][\w-]*)\/(.*)$/);
  if (!m) return spec.replace(/^\.\//, '');
  for (const name of ['tsconfig.json', 'tsconfig.app.json', 'jsconfig.json']) {
    const p = join(process.cwd(), name);
    if (!existsSync(p)) continue;
    try {
      // tsconfig에는 주석과 끝 쉼표가 있을 수 있다
      const text = readFileSync(p, 'utf8').replace(/\/\*[\s\S]*?\*\/|(^|[^:"])\/\/.*$/gm, '$1').replace(/,(\s*[}\]])/g, '$1');
      const target = JSON.parse(text)?.compilerOptions?.paths?.[`${m[1]}/*`]?.[0];
      if (typeof target === 'string') return `${target.replace(/^\.\//, '').replace(/\*$/, '')}${m[2]}`.replace(/\/+/g, '/');
    } catch {
      continue;
    }
  }
  return `${existsSync(join(process.cwd(), 'src')) ? 'src/' : ''}${m[2]}`;
}
const DS_RULES = ['no-heavy-focus-style', 'no-off-token-class', 'no-slop-pattern', 'no-hardcoded-style', 'no-dashed-border', 'no-class-combination', 'no-dot-before-badge'];
let vendorGlobs = a.designSystem?.vendorGlobs;
if (!vendorGlobs && a.designSystem?.mode === 'existing') {
  const cj = join(process.cwd(), 'components.json');
  if (existsSync(cj)) {
    try {
      const ui = JSON.parse(readFileSync(cj, 'utf8'))?.aliases?.ui;
      if (typeof ui === 'string') vendorGlobs = [`${resolveAlias(ui)}/**`];
    } catch {
      console.warn('components.json을 읽지 못해 디자인 시스템 부품 폴더를 찾지 못했다. designSystem.vendorGlobs로 답한다.');
    }
  }
}
if (vendorGlobs?.length) {
  set('design.vendorGlobs', vendorGlobs);
  for (const r of DS_RULES) {
    const prev = config.lint?.[r]?.allow ?? [];
    set(`lint.${r}.allow`, [...new Set([...prev, ...vendorGlobs])]);
  }
}
// 기존 디자인 시스템의 포커스 모양(링 두께 등)이 S1의 예(1px 테두리 색)와 다르면 그 시스템을 따른다
if (a.designSystem?.mode === 'existing' && a.designSystem.focusStyle !== 'harness') set('lint.no-heavy-focus-style.enabled', false);
const DESIGN = {
  table: { grid: '편집 그리드(칸을 고치고 범위로 다룬다)', table: '읽기 테이블', both: '고치는 표는 그리드, 보기만 하는 목록은 읽기 테이블' },
  detail: { drawer: '목록의 상세는 오른쪽 서랍(표 위를 덮는다)', modal: '상세는 가운데 창', page: '상세는 별도 화면' },
  paging: { pages: '서버 조회 목록은 쪽 번호와 쪽 크기, 편집 표는 쪽 없이 세로 스크롤', infinite: '목록은 끝까지 내리면 더 불러온다', all: '목록은 한 번에 모두 보인다' },
  density: { compact: '촘촘함(컨트롤 높이 32px)', normal: '보통(컨트롤 높이 36px)', comfortable: '넉넉함(컨트롤 높이 40px)' },
  corners: { small: '작은 모서리, 그림자는 떠 있는 창과 덮는 창에만', round: '둥근 모서리, 카드에 옅은 그림자', square: '각진 모서리, 그림자 없음' },
  icons: { meaningful: '뜻을 더하는 아이콘만, 아이콘에는 글자를 함께', iconOnlyOk: '자리가 좁은 도구 줄은 아이콘만 단추 허용(이름표 필수)', none: '아이콘을 쓰지 않는다' },
};
// 디자인 상담(skills/design-consult)의 항목. 설명 글과 함께 기계 검사 값을 바꾼다
Object.assign(DESIGN, {
  tone: { trust: '믿음직함: 절제된 주색 하나, 작은 모서리, 움직임은 상태 변화만', friendly: '친근함: 조금 둥근 모서리, 따뜻한 주색, 사진과 짧은 문장', premium: '고급스러움: 넉넉한 여백, 적은 색, 큰 사진과 큰 글자 대비', lively: '활기: 채도 높은 주색, 움직임을 조금 더(읽기와 누르기는 해치지 않는다)' },
  depth: { flat: '묶음은 구분선과 여백으로, 그림자는 떠 있는 창에만', layered: '카드에 옅은 그림자 한 단계, 카드 안 카드는 한 겹까지' },
  background: { solid: '바탕은 토큰의 단색', gradient: '브랜드 바탕 그라데이션 허용(그라데이션 글자는 쓰지 않는다)' },
  motion: { state: '움직임은 상태 변화만(색과 투명도, 0.1~0.2초)', subtle: '링크 카드 2px 들림, 사진 1.02~1.03배 확대, 들어올 때 한 번 나타나기까지' },
});
for (const key of Object.keys(DESIGN)) if (a[key]) set(`design.${key}`, DESIGN[key][a[key]]);
// 고른 디자인에 맞춰 린트와 slop-audit 기준을 바꾼다(rules/anti-patterns.md "상담으로 바꿀 수 있음" 항목만)
const DESIGN_EFFECTS = {
  corners: {
    square: { 'lint.no-off-token-class.maxRadius': 'sm', 'slop.maxRadii': 3 },
    small: { 'lint.no-off-token-class.maxRadius': 'lg', 'slop.maxRadii': 4 },
    round: { 'lint.no-off-token-class.maxRadius': '2xl', 'slop.maxRadii': 6 },
  },
  depth: {
    flat: { 'slop.maxShadowed': 6, 'slop.maxCardDepth': 1 },
    layered: { 'slop.maxShadowed': 24, 'slop.maxCardDepth': 2, 'lint.no-off-token-class.allowShadowFiles': ['**'] },
  },
  icons: { meaningful: { 'slop.maxIconLabelRatio': 0.5 }, iconOnlyOk: { 'slop.maxIconLabelRatio': 0.8 }, none: { 'slop.maxIconLabelRatio': 0 } },
  motion: { state: { 'lint.no-slop-pattern.patterns.hoverTransform': true }, subtle: { 'lint.no-slop-pattern.patterns.hoverTransform': false } },
  background: { solid: { 'lint.no-slop-pattern.patterns.gradient': true }, gradient: { 'lint.no-slop-pattern.patterns.gradient': false } },
};
const designEffects = {};
for (const [key, byValue] of Object.entries(DESIGN_EFFECTS)) {
  const effects = byValue[a[key]];
  if (!effects) continue;
  designEffects[key] = Object.keys(effects);
  for (const [path, value] of Object.entries(effects)) set(path, value);
}
// 그림자를 다시 떠 있는 창에만 두면 앞서 연 allowShadowFiles(**)를 닫는다
if (a.depth === 'flat' && JSON.stringify(config.lint?.['no-off-token-class']?.allowShadowFiles) === '["**"]') set('lint.no-off-token-class.allowShadowFiles', []);
// slop-audit은 바탕 그라데이션과 hover 들림을 relax로 참고만 본다. 상담이 다루지 않는 relax 값은 그대로 둔다
if (a.motion || a.background) {
  const relax = new Set(config.slop?.relax ?? []);
  const toggle = (key, on) => (on ? relax.add(key) : relax.delete(key));
  if (a.motion) toggle('hoverTransform', a.motion === 'subtle');
  if (a.background) toggle('gradient', a.background === 'gradient');
  config.slop = { ...config.slop, relax: [...relax] };
  written.push('slop.relax');
}
// 결정 이력: 값이나 이유가 바뀔 때만 새 줄을 더한다(이전 줄은 지우지 않는다)
const DESIGN_KEYS = ['tone', 'density', 'corners', 'depth', 'background', 'motion', 'icons'];
const decisions = [...(config.design?.decisions ?? [])];
for (const key of DESIGN_KEYS) {
  if (!a[key] || !DESIGN[key]?.[a[key]]) continue;
  const reason = a.designReasons?.[key] ?? '';
  const last = decisions.filter((d) => d.key === key).at(-1);
  if (last && last.value === a[key] && last.reason === reason) continue;
  decisions.push({ key, value: a[key], label: DESIGN[key][a[key]], reason, by: a.designBy ?? 'user', effects: designEffects[key] ?? [], date: today });
}
// 색: 고른 팔레트(design-consult 3-1절, find-palettes 견본의 역할별 색)
if (a.palette?.roles?.primary) {
  set('design.palette', a.palette);
  const r = a.palette.roles;
  const value = a.palette.url ?? [r.canvas, r.ink, r.primary].join(',');
  const reason = a.designReasons?.palette ?? '';
  const last = decisions.filter((d) => d.key === 'palette').at(-1);
  if (!last || last.value !== value || last.reason !== reason) decisions.push({ key: 'palette', value, label: `주색 ${r.primary}, 바탕 ${r.canvas}, 글자 ${r.ink}${a.palette.from ? ` (${a.palette.from}${a.palette.url ? ` ${a.palette.url}` : ''})` : ''}`, reason, by: a.designBy ?? 'user', effects: [], date: today });
}
if (decisions.length) {
  config.design = { ...config.design, decisions };
  written.push('design.decisions');
}
if (support) set('design.mobile', { desktop: '데스크톱 전용(1280 이상)', tablet: '데스크톱과 태블릿(768 이상)', mobile: '휴대폰(375)까지' }[support]);
const MOBILE = {
  scope: { none: '휴대폰에서 쓰지 않는다(데스크톱 전용)', view: '휴대폰에서는 조회만 한다', approve: '휴대폰에서는 조회와 결재(승인, 반려, 한 건 신청)만 한다', full: '휴대폰에서도 데스크톱과 같은 일을 한다' },
  when: { day1: '구조 바꿈 표를 첫날(skills-map.md 3절 3-3) 화면보다 먼저 만든다', firstScreen: '구조 바꿈 표를 첫 화면을 만들 때 함께 만든다' },
  list: { cards: '휴대폰 폭의 목록은 한 줄이 카드 하나', table: '휴대폰 폭에서도 표를 두고 가로 스크롤한다(예외 이유를 구조 바꿈 표에 적는다)' },
  grid: { form: '편집 그리드는 휴대폰에서 보기 카드와 한 건 편집 폼', viewOnly: '편집 그리드는 휴대폰에서 보기만 하고 편집은 넓은 화면에서' },
};
if (a.mobile) {
  const m = { ...(config.mobile ?? {}) };
  for (const key of Object.keys(MOBILE)) if (a.mobile[key]) m[key] = a.mobile[key];
  if (a.mobile.structureDoc) m.structureDoc = a.mobile.structureDoc;
  set('mobile', m);
}
if (a.designSystem?.mode) set('design.system', { existing: '기존 디자인 시스템을 쓴다', tokenize: '기존 화면과 스타일시트에서 토큰을 뽑아 만든다(design-systems:tokenize)', default: '하네스 기본 토큰 이름으로 시작한다' }[a.designSystem.mode]);

const DATE = {
  'iso-weekday': { display: 'YYYY-MM-DD (ddd)', displayWithTime: 'YYYY-MM-DD (ddd) HH:mm', shortValuePattern: '^\\d{4}-\\d{2}-\\d{2}' },
  iso: { display: 'YYYY-MM-DD', displayWithTime: 'YYYY-MM-DD HH:mm', shortValuePattern: '^\\d{4}-\\d{2}-\\d{2}' },
  dots: { display: 'YYYY.MM.DD', displayWithTime: 'YYYY.MM.DD HH:mm', shortValuePattern: '^\\d{4}\\.\\d{2}\\.\\d{2}' },
  us: { display: 'MM/DD/YYYY', displayWithTime: 'MM/DD/YYYY hh:mm A', shortValuePattern: '^\\d{2}/\\d{2}/\\d{4}' },
};
if (a.dateFormat) {
  const d = { ...DATE[a.dateFormat] };
  if (a.timeFormat === 'ampm') d.displayWithTime = d.displayWithTime.replace('HH:mm', 'A hh:mm');
  set('dateFormat', { ...(config.dateFormat ?? {}), ...d });
}
if (a.numbers) set('numberFormat', a.numbers === 'comma' ? '천 단위 쉼표(1,234)' : '쉼표 없음');
if (a.relativeDates === 'allowed') set('lint.no-relative-date.enabled', false);

const t = a.tools ?? {};
if (t.lint === 'oxlint') set('commands.lint', t.lintCommand ?? 'npx oxlint');
if (t.lint === 'eslint') set('commands.lint', t.lintCommand ?? 'npx eslint');
set('commands.typecheck', t.typecheckCommand);
if (t.test && t.test !== 'none') set('commands.test', t.testCommand ?? (t.test === 'vitest' ? 'npx vitest run' : 'npx jest'));
if (t.e2e) set('tools.e2e', t.e2e);
if (a.mock?.baseUrl) set('devServer.baseUrl', a.mock.baseUrl);
if (a.mock?.startCommand) set('devServer.startCommand', a.mock.startCommand);
if (a.mock?.kind) set('tools.mock', a.mock.kind);
if (a.persona?.method) set('persona', { method: a.persona.method, ...(a.persona.key ? { key: a.persona.key } : {}), roles: a.persona.roles ?? [] });
if (a.team) set('team', { ...(config.team ?? {}), ...a.team });

// ---------- 프론트 구조(8차) ----------
const LIB = {
  serverState: { 'tanstack-query': 'TanStack Query', swr: 'SWR', 'rtk-query': 'RTK Query' },
  clientState: { zustand: 'Zustand', jotai: 'Jotai', 'redux-toolkit': 'Redux Toolkit', context: 'Context(라이브러리 없음)' },
  form: { 'react-hook-form': 'React Hook Form', none: '라이브러리 없음' },
};
const LIB_SECTION = { serverState: '### 서버 상태', clientState: '### 클라이언트 상태', form: '### 폼' };
const f = a.frontend;
if (f) {
  const fe = { ...(config.frontend ?? {}) };
  for (const key of ['framework', 'seo', 'serverState', 'clientState', 'form', 'reactCompiler']) if (f[key] !== undefined && f[key] !== '') fe[key] = f[key];
  // Compiler를 답하지 않았으면 프로젝트에서 찾는다. 예시 값(켬)을 그대로 두면 Compiler를 쓰지 않는 기존 프로젝트에서 메모마다 경고가 난다
  if (f.reactCompiler === undefined || f.reactCompiler === '') {
    const pkgPath = join(process.cwd(), 'package.json');
    let found = false;
    if (existsSync(pkgPath)) {
      try {
        const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'));
        found = Boolean({ ...pkg.dependencies, ...pkg.devDependencies }['babel-plugin-react-compiler']);
      } catch {
        console.warn('package.json을 읽지 못해 React Compiler 사용 여부를 찾지 못했다. frontend.reactCompiler로 답한다.');
      }
    }
    fe.reactCompiler = found;
  }
  fe.bundleBudget = { ...(fe.bundleBudget ?? {}), ...(f.bundleBudget ?? {}) };
  // Next는 빌드 결과가 .next에 있다(bundle-budget)
  if (fe.framework === 'next' && (!fe.bundleBudget.dir || fe.bundleBudget.dir === 'dist')) fe.bundleBudget.dir = '.next';
  if (fe.framework === 'vite' && fe.bundleBudget.dir === '.next') fe.bundleBudget.dir = 'dist';
  set('frontend', fe);
}

// React가 없는 프로젝트(정적 HTML, 바닐라 JS, 다른 프레임워크). package.json에 react가 없으면 답과 관계없이 그렇게 본다.
// package.json이 아직 없으면(새 프로젝트를 만들기 전) frontend.framework 답을 따른다
const hasReactDep = (() => {
  const pkgPath = join(process.cwd(), 'package.json');
  if (!existsSync(pkgPath)) return null;
  try {
    const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'));
    const deps = { ...pkg.dependencies, ...pkg.devDependencies, ...pkg.peerDependencies };
    return Boolean(deps.react || deps.next);
  } catch {
    return null;
  }
})();
const noReact = (config.frontend?.framework ?? f?.framework) === 'none' || hasReactDep === false;
if (noReact && config.frontend?.framework !== 'none') set('frontend', { ...(config.frontend ?? {}), framework: 'none' });

// ---------- 규칙의 팀 합의 자리 ----------
const MARK = '- 이 팀의 합의:';
// Windows 작업 트리는 CRLF일 수 있다(core.autocrlf). 읽을 때 \r을 떼고, 쓸 때 원래 줄 끝을 지킨다
const eolOf = (path) => (readFileSync(path, 'utf8').includes('\r\n') ? '\r\n' : '\n');
const notes = {};
if (a.table || a.paging) notes['behavior.md:M2'] = [a.table && DESIGN.table[a.table], a.paging && DESIGN.paging[a.paging]].filter(Boolean).join('. ');
if (a.dateFormat) notes['wording.md:W1'] = `날짜는 ${config.dateFormat.display}, 시각을 붙이면 ${config.dateFormat.displayWithTime}${a.relativeDates === 'allowed' ? '. 상대 표기를 허용한다' : '. 상대 표기를 쓰지 않는다'}`;
if (a.team?.assumptions || a.team?.prState) notes['workflow.md:P8'] = [a.team.assumptions && (a.team.assumptions === 'issue' ? '가정은 이슈 본문에 기본값과 결정자를 적고 진행한다' : '가정은 진행 전에 결정자에게 먼저 묻는다'), a.team.prState && (a.team.prState === 'ready' ? 'PR은 Ready로 연다' : 'PR은 초안으로 연다')].filter(Boolean).join('. ');
if (a.team?.merge) notes['workflow.md:P9'] = a.team.merge === 'afterReview' ? '머지는 자동 리뷰와 사람 리뷰가 끝난 뒤 사람이 한다' : '머지는 자동 리뷰가 끝난 뒤 작성자가 한다';
if (a.mobile) notes['mobile.md:R1'] = Object.keys(MOBILE).filter((k) => a.mobile[k]).map((k) => MOBILE[k][a.mobile[k]]).join('. ');
if (noReact) notes['architecture.md:A7'] = 'React를 쓰지 않는다. A5, A6, F2, T1의 훅과 컴포넌트 규약은 적용하지 않고, 화면 모양은 실제 화면 점검(slop-audit, design-shots)이 맡는다';
else if (f?.framework) notes['architecture.md:A7'] = f.framework === 'next' ? `프레임워크는 Next.js(App Router)다${f.seo ? '. 검색 노출이 필요하다(rules/seo.md 적용)' : '. 서버 미들웨어가 필요해서 골랐다'}` : '프레임워크는 React(Vite)다. 검색 노출과 서버 미들웨어가 필요하지 않다';
if (a.designSystem?.mode === 'existing' && a.designSystem.focusStyle !== 'harness') notes['appearance.md:S1'] = `기존 디자인 시스템의 포커스와 선택 모양을 따른다${vendorGlobs?.length ? `. 디자인 시스템 부품(${vendorGlobs.join(', ')})에는 하네스의 모양 규칙을 걸지 않는다` : ''}`;
if (f && typeof config.frontend?.reactCompiler === 'boolean') notes['performance.md:F2'] = config.frontend.reactCompiler ? 'React Compiler를 쓴다. 수동 메모는 측정 근거와 // memo: 주석이 있을 때만' : 'React Compiler를 쓰지 않는다. memo 자식에 넘기는 값과 비싼 계산만 메모한다(react-perf 객체와 배열 규칙 warn)';
if (a.team?.source) notes['workflow.md:P10'] = a.team.source === 'code' ? '코드가 화면의 정본이다. 디자인 파일은 대표 화면만 코드에 맞춘다' : '디자인 파일이 화면의 정본이다. 코드는 디자인 파일에 맞춘다';

const rulesWritten = [];
for (const [where, text] of Object.entries(notes)) {
  const [file, id] = where.split(':');
  const path = join(harnessRoot, 'rules', file);
  if (!existsSync(path)) continue;
  const eol = eolOf(path);
  const lines = readFileSync(path, 'utf8').split(/\r?\n/);
  const start = lines.findIndex((l) => l.startsWith(`## ${id}.`));
  if (start < 0) continue;
  let end = lines.findIndex((l, i) => i > start && l.startsWith('## '));
  if (end < 0) end = lines.length;
  const line = `${MARK} ${text} (${today}, harness-setup)`;
  const existing = lines.findIndex((l, i) => i > start && i < end && l.startsWith(MARK));
  if (existing >= 0) lines[existing] = line;
  else {
    let at = end;
    while (at > start + 1 && lines[at - 1].trim() === '') at--;
    lines.splice(at, 0, line);
  }
  if (!values['dry-run']) writeFileSync(path, lines.join(eol));
  rulesWritten.push(`${id}: ${text}`);
}

// 라이브러리별 규약(rules/architecture.md): 고른 라이브러리 항목 아래에 합의 줄을 단다. 다시 돌리면 앞선 줄을 지우고 다시 단다
if (f) {
  const path = join(harnessRoot, 'rules', 'architecture.md');
  if (existsSync(path)) {
    const eol = eolOf(path);
    const lines = readFileSync(path, 'utf8').split(/\r?\n/);
    const start = lines.findIndex((l) => l.startsWith('## 라이브러리별 규약'));
    if (start >= 0) {
      const SUB = `  ${MARK}`;
      for (let i = lines.length - 1; i > start; i--) if (lines[i].startsWith(SUB)) lines.splice(i, 1);
      for (const key of Object.keys(LIB)) {
        const label = LIB[key][f[key]];
        if (!label) continue;
        const sec = lines.findIndex((l, i) => i > start && l.startsWith(LIB_SECTION[key]));
        if (sec < 0) continue;
        const item = lines.findIndex((l, i) => i > sec && l.startsWith(`- **${label}**`));
        if (item < 0) continue;
        let end = item + 1;
        while (end < lines.length && lines[end].startsWith('  ')) end++;
        lines.splice(end, 0, `${SUB} 이 프로젝트의 선택: ${label} (${today}, harness-setup)`);
        rulesWritten.push(`${LIB_SECTION[key].replace('### ', '')}: ${label}`);
      }
      if (!values['dry-run']) writeFileSync(path, lines.join(eol));
    }
  }
}

// React(JSX, 훅, 컴포넌트)를 전제로 하는 design 규칙. React가 없는 프로젝트에는 넣지 않는다
const REACT_ONLY_RULES = new Set(['no-fixed-content-width', 'no-dashed-border', 'no-heavy-focus-style', 'no-hardcoded-style', 'no-bulk-label', 'no-class-combination', 'no-date-field-in-popover', 'no-direct-document-listener', 'no-raw-viewport-check', 'no-fetch-in-component', 'no-effect-derived-state', 'no-server-state-copy', 'no-inline-constant-map', 'no-render-recreated-config', 'no-manual-memo', 'client-boundary', 'no-off-token-class'].map((n) => `design/${n}`));

// ---------- 린트 설정(oxlint) ----------
// 하네스 플러그인, settings, design/* 규칙을 프로젝트 oxlint 설정에 합친다. 다른 플러그인과 규칙은 건드리지 않는다.
const lintReport = [];
const toPosix = (p) => p.replaceAll('\\', '/');
if (a.lint?.apply && (a.tools?.lint ?? 'oxlint') === 'oxlint') {
  const rcPath = resolve(a.lint.configPath ?? '.oxlintrc.json');
  const example = JSON.parse(readFileSync(join(harnessRoot, 'lint/oxlintrc.example.json'), 'utf8'));
  let rc = null;
  if (existsSync(rcPath)) {
    try {
      rc = JSON.parse(readFileSync(rcPath, 'utf8'));
    } catch {
      lintReport.push(`${rcPath}을 JSON으로 읽지 못해(주석이 있을 수 있다) 고치지 않았다. lint/oxlintrc.example.json의 jsPlugins, settings, rules를 손으로 합친다.`);
    }
  } else rc = { $schema: './node_modules/oxlint/configuration_schema.json', rules: {} };
  if (rc) {
    const rcDir = dirname(rcPath);
    const pluginRel = toPosix(relative(rcDir, join(harnessRoot, 'lint/design-harness-plugin.js')));
    const plugin = pluginRel.startsWith('.') ? pluginRel : `./${pluginRel}`;
    rc.jsPlugins = [...new Set([...(rc.jsPlugins ?? []).filter((p) => !p.endsWith('design-harness-plugin.js')), plugin])];
    rc.settings = { ...rc.settings, harness: { ...rc.settings?.harness, config: toPosix(relative(rcDir, configPath)) } };
    // 프로젝트 안에 둔 하네스 자신(표본 앱, 템플릿, 스크립트)은 프로젝트 린트에서 뺀다
    const harnessFromRc = toPosix(relative(rcDir, harnessRoot));
    if (harnessFromRc && !harnessFromRc.startsWith('..') && !isAbsolute(harnessFromRc)) rc.ignorePatterns = [...new Set([...(rc.ignorePatterns ?? []), `${harnessFromRc}/**`])];
    rc.rules = { ...rc.rules };
    const level = a.lint.level ?? 'warn';
    const errorRules = new Set(a.lint.errorRules ?? []);
    // 예시의 내장 플러그인(react, import 등)과 내장 규칙도 합친다. 팀이 이미 정한 값은 그대로 둔다
    // oxlint는 plugins를 적으면 기본 묶음을 덮어쓴다. 원래 키가 없던 설정이면 기본 묶음(typescript, unicorn, oxc)을 먼저 넣어 꺼지지 않게 한다
    rc.plugins = [...new Set([...(rc.plugins ?? ['typescript', 'unicorn', 'oxc']), ...(example.plugins ?? []).filter((p) => !(noReact && p === 'react'))])];
    const compilerOff = !noReact && (f?.reactCompiler ?? config.frontend?.reactCompiler) === false;
    // React가 없으면 JSX와 훅을 보는 규칙은 걸릴 곳이 없거나(위반 0건이 "통과"처럼 보인다), 바닐라 JS의 정상 코드를 잡는다
    // (document.addEventListener는 React 밖에서는 정상이다). 넣지 않고, 전에 넣은 design 규칙도 뺀다
    const skipped = [];
    if (noReact) {
      for (const name of Object.keys(rc.rules)) if (REACT_ONLY_RULES.has(name)) {
        delete rc.rules[name];
        skipped.push(name);
      }
    }
    for (const [name, exampleLevel] of Object.entries(example.rules)) {
      if (name.startsWith('react-perf/') && !compilerOff) continue;
      if (noReact && (REACT_ONLY_RULES.has(name) || /^react(-hooks|-perf)?\//.test(name))) {
        skipped.push(name);
        continue;
      }
      const short = name.startsWith('design/') ? name.slice('design/'.length) : null;
      if (short && errorRules.has(short)) rc.rules[name] = 'error';
      else if (rc.rules[name] === undefined) rc.rules[name] = exampleLevel === 'warn' || exampleLevel === 'off' ? exampleLevel : level;
    }
    // React Compiler를 쓰지 않으면 렌더마다 새로 만든 값을 자식에 넘기는 것을 알린다(rules/performance.md F2)
    if (compilerOff) {
      rc.plugins = [...new Set([...rc.plugins, 'react-perf'])];
      // 함수와 JSX를 prop으로 넘기는 규칙은 흔한 React 코드에 모두 걸려 잡음이 커서 넣지 않는다(기존 프로젝트 시험에서 161건)
      for (const name of ['react-perf/jsx-no-new-object-as-prop', 'react-perf/jsx-no-new-array-as-prop']) if (rc.rules[name] === undefined) rc.rules[name] = 'warn';
    }
    if (!values['dry-run']) writeFileSync(rcPath, `${JSON.stringify(rc, null, 2)}\n`);
    const designRules = Object.entries(rc.rules).filter(([n]) => n.startsWith('design/'));
    lintReport.push(`${toPosix(relative(process.cwd(), rcPath)) || rcPath}: 플러그인 ${plugin}, design 규칙 ${designRules.length}개(error ${designRules.filter(([, v]) => v === 'error').length}, warn ${designRules.filter(([, v]) => v === 'warn').length})`);
    if (noReact) lintReport.push(`React가 없어 React 전용 규칙 ${new Set(skipped).size}개를 넣지 않았다. 남은 design 규칙은 JS 문자열(문구, 날짜, 자리 표시 그림, 클래스 문자열)만 본다. CSS와 HTML의 모양은 린트가 아니라 slop-audit, design-shots가 잰다.`);
    set('commands.lint', a.tools?.lintCommand ?? `npx oxlint -c ${toPosix(relative(process.cwd(), rcPath)) || '.oxlintrc.json'}`);
    // oxlint가 의존성에 없으면 알린다(설치는 하지 않는다)
    const pkgPath = join(rcDir, 'package.json');
    if (existsSync(pkgPath)) {
      const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'));
      if (!pkg.devDependencies?.oxlint && !pkg.dependencies?.oxlint) lintReport.push(`${toPosix(relative(process.cwd(), pkgPath))}에 oxlint가 없다. 개발 의존성으로 더해야 린트가 돈다(예: npm i -D oxlint).`);
    } else lintReport.push(`${toPosix(relative(process.cwd(), rcDir)) || '.'}에 package.json이 없다. oxlint를 어디서 돌릴지 확인한다.`);
  }
} else if (a.lint?.apply && a.tools?.lint === 'eslint') {
  lintReport.push('ESLint: eslint.config에 `import design from "./design-harness/lint/design-harness-plugin.js"`와 `plugins: { design }`, lint/oxlintrc.example.json의 design/* 규칙을 손으로 넣는다(하네스는 oxlint로만 시험했다).');
}

// 랜딩(taste-skill)
if (a.landing) {
  if (Array.isArray(a.landing.routes)) set('landing.routes', a.landing.routes);
  if (Array.isArray(a.landing.files)) set('landing.files', a.landing.files);
}

// ---------- 프로젝트 구조 찾기 ----------
// 설정이 아직 예시 값(표본 앱의 src/pages, /admin/users)이면 프로젝트에서 찾은 값으로 바꾼다. 팀이 고친 값은 건드리지 않는다.
const discovered = [];
{
  const example = JSON.parse(readFileSync(join(harnessRoot, 'harness.config.example.json'), 'utf8'));
  const same = (x, y) => JSON.stringify(x) === JSON.stringify(y);
  const root = dirname(configPath);
  const hasSrc = existsSync(join(root, 'src'));
  const pre = hasSrc ? 'src/' : '';
  const appDir = ['src/app', 'app'].find((d) => existsSync(join(root, d)));
  const isNext = (config.frontend?.framework ?? f?.framework) === 'next';
  if (same(config.project?.srcDir, example.project?.srcDir) && !hasSrc) {
    config.project.srcDir = '.';
    discovered.push('project.srcDir: . (src 폴더 없음)');
  }
  if (isNext && appDir) {
    if (same(config.project?.screenGlobs, example.project?.screenGlobs)) {
      config.project.screenGlobs = [`${appDir}/**/*.tsx`, `${pre}features/**/*.tsx`];
      discovered.push(`project.screenGlobs: ${config.project.screenGlobs.join(', ')}`);
    }
    if (same(config.project?.sharedComponentGlobs, example.project?.sharedComponentGlobs) && pre === '') {
      config.project.sharedComponentGlobs = ['components/**/*.tsx'];
      discovered.push('project.sharedComponentGlobs: components/**/*.tsx');
    }
    if (same(config.routes?.list, example.routes?.list)) {
      // app/**/page.tsx → 경로. (무리)는 주소에 없고, _폴더와 @슬롯은 경로가 아니고, [id]는 :id, [...slug]는 열 수 없어 뺀다
      const pages = [];
      const walk = (dir, segs) => {
        for (const e of readdirSync(join(root, dir), { withFileTypes: true })) {
          if (e.isDirectory()) {
            if (e.name.startsWith('_') || e.name.startsWith('@') || e.name === 'api') continue;
            const seg = /^\(.*\)$/.test(e.name) ? null : e.name.replace(/^\[\[?\.\.\..*\]\]?$/, '*').replace(/^\[(.+)\]$/, ':$1');
            walk(`${dir}/${e.name}`, seg === null ? segs : [...segs, seg]);
          } else if (/^page\.(tsx|jsx|ts|js|mdx)$/.test(e.name)) pages.push({ path: `/${segs.join('/')}`, source: `${dir}/${e.name}` });
        }
      };
      walk(appDir, []);
      const withRoles = (p) => (config.persona?.method && config.persona.method !== 'none' && config.persona.roles?.length ? { ...p, roles: config.persona.roles } : p);
      config.routes.list = pages.filter((p) => !p.path.includes('*')).map(withRoles);
      discovered.push(`routes.list: ${appDir}의 page 파일에서 ${config.routes.list.length}개(${config.routes.list.map((p) => p.path).join(', ')})`);
      const params = [...new Set(config.routes.list.flatMap((p) => p.path.match(/:[^/]+/g) ?? []))].filter((p) => !(p in (config.routes.params ?? {})));
      if (params.length) discovered.push(`routes.params에 ${params.join(', ')}의 예시 값을 넣어야 그 경로를 연다`);
    }
  } else if (config.persona?.method === 'none' && same(config.routes?.list, example.routes?.list)) {
    discovered.push('routes.list가 아직 예시 값(표본 앱)이다. 라우트 파일을 routes.fromFile에 적거나 list를 손으로 고친다');
  }
}

// ---------- 하네스 격리 ----------
// 하네스를 프로젝트 안(design-harness/)에 두면 프로젝트의 도구가 하네스 파일까지 읽는다:
// tsconfig의 "**/*.ts"가 템플릿을 타입 검사해 빌드가 깨지고, ESLint가 하네스 코드를 검사하고,
// Tailwind 4가 하네스 문서와 표본 앱의 클래스를 제품 CSS에 넣는다(Next 투두 앱 시험에서 CSS 16KB가 28KB로).
// 설정 파일은 글자 단위로 끼워 넣어 주석과 모양을 지킨다. 끼울 자리를 못 찾으면 고치지 않고 손으로 할 줄을 알린다.
const isolation = [];
const projectRoot = dirname(configPath);
const harnessRel = toPosix(relative(projectRoot, harnessRoot));
const write = (path, text) => {
  if (!values['dry-run']) writeFileSync(path, text);
};
const fromRoot = (p) => toPosix(relative(projectRoot, p));
// JSONC(주석, 끝 쉼표)를 읽기만 한다. 문자열 안의 // 와 /* 는 그대로 둔다
const parseJsonc = (text) => JSON.parse(text.replace(/("(?:\\.|[^"\\])*")|\/\/[^\n]*|\/\*[\s\S]*?\*\//g, (m, s) => s ?? '').replace(/,(\s*[}\]])/g, '$1'));
if (harnessRel && !harnessRel.startsWith('..') && !isAbsolute(harnessRel) && answers.isolate !== false) {
  const top = harnessRel.split('/')[0];
  const rootFiles = readdirSync(projectRoot);
  // 1) tsconfig: include가 프로젝트 전체("**/*.ts", ".")를 덮을 때만 exclude에 하네스 폴더를 더한다
  for (const name of rootFiles.filter((n) => /^tsconfig(\..+)?\.json$/.test(n))) {
    const path = join(projectRoot, name);
    const text = readFileSync(path, 'utf8');
    let ts;
    try {
      ts = parseJsonc(text);
    } catch {
      isolation.push(`${name}: 읽지 못했다. exclude에 "${harnessRel}"를 손으로 더한다`);
      continue;
    }
    if (Array.isArray(ts.files) && ts.files.length === 0 && !ts.include) continue; // references만 있는 뿌리 설정
    const covers = !ts.include || ts.include.some((p) => /^(\*\*|\*|\.\/?\*\*|\.|\.\/)(\/|$)/.test(p) || p.split('/')[0] === top);
    if (!covers || (ts.exclude ?? []).some((p) => p.replace(/\/\*\*$/, '') === harnessRel)) continue;
    let next = null;
    if (/"exclude"\s*:\s*\[/.test(text)) next = text.replace(/("exclude"\s*:\s*\[)(\s*)/, (m, head, ws) => `${head}${ws}"${harnessRel}",${ws || ' '}`);
    // exclude가 없으면 기본값(node_modules 등)이 사라지지 않게 node_modules를 함께 적는다
    else if (/"include"\s*:\s*\[[\s\S]*?\]/.test(text)) next = text.replace(/("include"\s*:\s*\[[\s\S]*?\])/, `$1,\n  "exclude": ["node_modules", "${harnessRel}"]`);
    else next = text.replace(/^(\s*\{)/, `$1\n  "exclude": ["node_modules", "${harnessRel}"],`);
    try {
      parseJsonc(next);
      write(path, next);
      isolation.push(`${name}: exclude에 "${harnessRel}"를 더했다(하네스 템플릿과 표본 앱을 타입 검사하지 않게)`);
    } catch {
      isolation.push(`${name}: 끼울 자리를 찾지 못했다. exclude에 "${harnessRel}"를 손으로 더한다`);
    }
  }
  // 2) ESLint: 평면 설정(eslint.config.*)의 globalIgnores나 배열 맨 앞에 ignores를 끼운다. 옛 설정은 .eslintignore
  const flat = rootFiles.find((n) => /^eslint\.config\.(js|mjs|cjs|ts|mts|cts)$/.test(n));
  if (flat) {
    const path = join(projectRoot, flat);
    const text = readFileSync(path, 'utf8');
    if (text.includes(`${harnessRel}/**`)) {
      // 이미 있다
    } else if (/globalIgnores\(\s*\[/.test(text)) {
      write(path, text.replace(/(globalIgnores\(\s*\[)/, `$1\n    "${harnessRel}/**",`));
      isolation.push(`${flat}: globalIgnores에 "${harnessRel}/**"를 더했다`);
    } else if (/export\s+default\s+\[/.test(text)) {
      write(path, text.replace(/(export\s+default\s+\[)/, `$1\n  { ignores: ["${harnessRel}/**"] },`));
      isolation.push(`${flat}: 맨 앞에 { ignores: ["${harnessRel}/**"] }를 더했다`);
    } else isolation.push(`${flat}: 끼울 자리를 찾지 못했다. 설정 배열 맨 앞에 { ignores: ["${harnessRel}/**"] }를 손으로 더한다`);
  } else if (rootFiles.some((n) => /^\.eslintrc/.test(n))) {
    const path = join(projectRoot, '.eslintignore');
    const text = existsSync(path) ? readFileSync(path, 'utf8') : '';
    if (!text.split(/\r?\n/).includes(`${harnessRel}/`)) {
      write(path, `${text}${text && !text.endsWith('\n') ? '\n' : ''}${harnessRel}/\n`);
      isolation.push(`.eslintignore: "${harnessRel}/"를 더했다`);
    }
  }
  // 3) Tailwind 4: 자동 탐색이 하네스 파일의 클래스를 제품 CSS에 넣지 않게 @source not을 더한다(4.1부터)
  const pkgPath = join(projectRoot, 'package.json');
  const pkg = existsSync(pkgPath) ? JSON.parse(readFileSync(pkgPath, 'utf8')) : {};
  const deps = { ...pkg.dependencies, ...pkg.devDependencies };
  const tw = /(\d+)\.(\d+)/.exec(deps.tailwindcss ?? '');
  if (tw && Number(tw[1]) >= 4) {
    const skip = new Set(['node_modules', '.next', 'dist', 'build', 'out', '.git', top, '.design-review']);
    const cssFiles = [];
    const walk = (dir, depth) => {
      if (depth > 5) return;
      for (const e of readdirSync(dir, { withFileTypes: true })) {
        if (e.isDirectory()) {
          if (!skip.has(e.name) && !e.name.startsWith('.')) walk(join(dir, e.name), depth + 1);
        } else if (/\.css$/.test(e.name)) cssFiles.push(join(dir, e.name));
      }
    };
    walk(projectRoot, 0);
    for (const path of cssFiles) {
      const text = readFileSync(path, 'utf8');
      const m = /^@import\s+["']tailwindcss["'][^;\n]*;[^\S\r\n]*(\r?\n)?/m.exec(text);
      if (!m) continue;
      if (Number(tw[1]) === 4 && Number(tw[2]) < 1) {
        isolation.push(`${fromRoot(path)}: Tailwind ${tw[0]}은 @source not이 없다. 4.1 이상으로 올리거나 하네스를 프로젝트 밖에 둔다`);
        continue;
      }
      const fromCss = toPosix(relative(dirname(path), harnessRoot));
      if (text.includes(`@source not "${fromCss}"`)) continue;
      const eol = m[1] ?? '\n';
      write(path, `${text.slice(0, m.index + m[0].length)}${m[1] ? '' : eol}@source not "${fromCss}";${eol}${text.slice(m.index + m[0].length)}`);
      isolation.push(`${fromRoot(path)}: @source not "${fromCss}"를 더했다(하네스 문서와 표본 앱의 클래스가 제품 CSS에 들어가지 않게)`);
    }
  }
  // 4) 시험 도구: 기본 include가 프로젝트 전체라 하네스의 시험 파일(node:test)과 표본 앱 시험을 집는다. 설정 모양이 제각각이라 알리기만 한다
  if (deps.vitest) {
    const vc = rootFiles.find((n) => /^vite(st)?\.config\.(ts|mts|js|mjs)$/.test(n));
    const vcText = vc ? readFileSync(join(projectRoot, vc), 'utf8') : '';
    if (!/include\s*:/.test(vcText) && !vcText.includes(harnessRel)) isolation.push(`vitest: ${vc ?? 'vitest.config'}의 test.exclude에 [...configDefaults.exclude, "${harnessRel}/**"]를 더한다(손으로)`);
  }
  if (deps.jest && !JSON.stringify(pkg.jest ?? {}).includes(harnessRel)) isolation.push(`jest: testPathIgnorePatterns에 "<rootDir>/${harnessRel}/"를 더한다(손으로)`);
  const prettierIgnore = join(projectRoot, '.prettierignore');
  if (existsSync(prettierIgnore) && !readFileSync(prettierIgnore, 'utf8').includes(harnessRel)) {
    const text = readFileSync(prettierIgnore, 'utf8');
    write(prettierIgnore, `${text}${text && !text.endsWith('\n') ? '\n' : ''}${harnessRel}/\n`);
    isolation.push(`.prettierignore: "${harnessRel}/"를 더했다`);
  }
}

// 복사할 템플릿(templates/frontend). 복사는 사람이나 harness-setup 스킬이 한다
const templates = [];
if (f && !noReact) {
  const fe = config.frontend ?? {};
  const rels = [`templates/frontend/${fe.framework ?? 'vite'}`, fe.serverState && fe.serverState !== 'none' && `templates/frontend/state/${fe.serverState}`, fe.clientState && fe.clientState !== 'none' && `templates/frontend/state/${fe.clientState}`, 'templates/frontend/test-utils'].filter(Boolean);
  for (const rel of rels) templates.push(`${rel}${existsSync(join(harnessRoot, rel)) ? '' : ' (하네스에 아직 없음)'}`);
}

// 디자인 결정 문서: 표시 사이만 결정 이력으로 다시 쓴다. 그 밖에 사람이 적은 글은 남긴다
const decisionLines = [];
if (config.design?.decisions?.length) {
  const docPath = resolve(dirname(configPath), config.design.decisionsDoc ?? 'docs/design-decisions.md');
  const NAMES = { tone: '인상', density: '밀도', corners: '모서리', depth: '깊이(그림자, 카드)', background: '바탕', motion: '움직임', icons: '아이콘', palette: '색' };
  const START = '<!-- design-decisions:start (setup-apply가 쓴다. 이 사이는 고치지 않는다) -->';
  const END = '<!-- design-decisions:end -->';
  const cell = (s) => String(s || '-').replaceAll('|', '/');
  const code = (e) => '`' + e + '`';
  const rows = config.design.decisions.map((d) => `| ${NAMES[d.key] ?? d.key} | ${cell(d.label)} | ${cell(d.reason)} | ${d.by === 'recommended' ? '추천을 받아들임' : '사용자가 고름'} | ${d.effects?.length ? d.effects.map(code).join(', ') : '-'} | ${d.date} |`);
  const block = [START, '', '| 항목 | 고른 것 | 이유 | 누가 | 바뀐 검사 | 날짜 |', '| --- | --- | --- | --- | --- | --- |', ...rows, '', '같은 항목이 여러 줄이면 아래 줄이 지금 값이다. 바꾸려면 design-consult 스킬로 그 항목만 다시 정한다.', '', END].join('\n');
  const intro = '# 디자인 결정\n\n이 제품의 디자인 방향과 그렇게 고른 이유다. 구현자는 이 표를 따르고, 평가자는 이 표에 적힌 선택을 AI 티로 깎지 않는다(skills/design-consult).\n\n';
  const old = existsSync(docPath) ? readFileSync(docPath, 'utf8') : intro;
  const i = old.indexOf(START);
  const j = old.indexOf(END);
  const next = i >= 0 && j > i ? old.slice(0, i) + block + old.slice(j + END.length) : `${old.replace(/\s*$/, '\n\n')}${block}\n`;
  if (!values['dry-run']) {
    mkdirSync(dirname(docPath), { recursive: true });
    writeFileSync(docPath, next);
  }
  for (const key of [...DESIGN_KEYS, 'palette']) {
    const last = config.design.decisions.filter((d) => d.key === key).at(-1);
    if (last) decisionLines.push(`${NAMES[key]}: ${last.label}${last.effects?.length ? ` (검사: ${last.effects.join(', ')})` : ''}`);
  }
  decisionLines.push(`기록: ${toPosix(relative(process.cwd(), docPath))}`);
}

config.setup = { completed: today, by: 'harness-setup', answered: Object.keys(a) };
if (!values['dry-run']) writeFileSync(configPath, `${JSON.stringify(config, null, 2)}\n`);
console.log(`설정: ${relative(process.cwd(), configPath) || configPath}${values['dry-run'] ? ' (dry-run, 쓰지 않음)' : ''}`);
console.log(`적은 키: ${[...new Set(written.map((w) => w.split('.')[0]))].join(', ') || '없음'}`);
console.log(`규칙에 적은 팀 합의: ${rulesWritten.length ? `\n  ${rulesWritten.join('\n  ')}` : '없음'}`);
if (lintReport.length) console.log(`린트:\n  ${lintReport.join('\n  ')}`);
if (decisionLines.length) console.log(`디자인 결정:\n  ${decisionLines.join('\n  ')}`);
if (discovered.length) console.log(`프로젝트에서 찾아 넣은 값:\n  ${discovered.join('\n  ')}`);
if (isolation.length) console.log(`하네스 격리(프로젝트 도구가 ${harnessRel}/를 읽지 않게):\n  ${isolation.join('\n  ')}`);
if (templates.length) console.log(`복사할 템플릿(design-harness/ 아래):\n  ${templates.join('\n  ')}`);
console.log(`setup.completed = ${today}. 다음부터 harness-setup은 다시 묻지 않는다(다시 하려면 이 키를 지우거나 "다시 설정"을 요청한다).`);
