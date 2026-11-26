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
//   designSystem: { mode: 'existing' | 'tokenize' | 'default', tokensFile }
//   table: 'grid' | 'table' | 'both'        detail: 'drawer' | 'modal' | 'page'      paging: 'pages' | 'infinite' | 'all'
//   density: 'compact' | 'normal' | 'comfortable'   corners: 'small' | 'round' | 'square'   icons: 'meaningful' | 'iconOnlyOk' | 'none'
//   dateFormat: 'iso-weekday' | 'iso' | 'dots' | 'us'   timeFormat: '24h' | 'ampm'   numbers: 'comma' | 'plain'   relativeDates: 'never' | 'allowed'
//   tools: { lint: 'oxlint' | 'eslint' | 'none', test: 'vitest' | 'jest' | 'none', e2e: 'playwright' | 'none', lintCommand, typecheckCommand, testCommand }
//   mock: { kind: 'msw' | 'mode' | 'none', baseUrl, startCommand }
//   persona: { method: 'localStorage' | 'query' | 'cookie' | 'none', key, roles: [] }
//   team: { prState: 'ready' | 'draft', merge: 'afterReview' | 'author', source: 'code' | 'design', assumptions: 'issue' | 'ask' }
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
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
  tablet: [['full', 1920, 1080], ['wide', 1440, 900], ['laptop', 1280, 800], ['tablet', 768, 1024]],
  mobile: [['wide', 1440, 900], ['laptop', 1280, 800], ['tablet', 768, 1024], ['phone', 375, 812]],
};
if (a.support) {
  const panel = (config.widths ?? []).find((w) => w.sidePanel);
  const widths = WIDTHS[a.support].map(([name, width, height]) => ({ name, width, height, sidePanel: false }));
  if (panel) widths.splice(2, 0, panel);
  set('widths', widths);
  set('shotWidths', a.support === 'mobile' ? ['wide', 'phone'] : ['wide', ...(panel ? [panel.name] : [])]);
  set('minTouchTarget', a.support === 'desktop' ? 24 : 44);
}
if (a.designSystem?.tokensFile) set('tokens.file', a.designSystem.tokensFile);
const DESIGN = {
  table: { grid: '편집 그리드(칸을 고치고 범위로 다룬다)', table: '읽기 테이블', both: '고치는 표는 그리드, 보기만 하는 목록은 읽기 테이블' },
  detail: { drawer: '목록의 상세는 오른쪽 서랍(표 위를 덮는다)', modal: '상세는 가운데 창', page: '상세는 별도 화면' },
  paging: { pages: '서버 조회 목록은 쪽 번호와 쪽 크기, 편집 표는 쪽 없이 세로 스크롤', infinite: '목록은 끝까지 내리면 더 불러온다', all: '목록은 한 번에 모두 보인다' },
  density: { compact: '촘촘함(컨트롤 높이 32px)', normal: '보통(컨트롤 높이 36px)', comfortable: '넉넉함(컨트롤 높이 40px)' },
  corners: { small: '작은 모서리, 그림자는 떠 있는 창과 덮는 창에만', round: '둥근 모서리, 카드에 옅은 그림자', square: '각진 모서리, 그림자 없음' },
  icons: { meaningful: '뜻을 더하는 아이콘만, 아이콘에는 글자를 함께', iconOnlyOk: '자리가 좁은 도구 줄은 아이콘만 단추 허용(이름표 필수)', none: '아이콘을 쓰지 않는다' },
};
for (const key of Object.keys(DESIGN)) if (a[key]) set(`design.${key}`, DESIGN[key][a[key]]);
if (a.support) set('design.mobile', { desktop: '데스크톱 전용(1280 이상)', tablet: '데스크톱과 태블릿(768 이상)', mobile: '휴대폰(375)까지' }[a.support]);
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

// ---------- 규칙의 팀 합의 자리 ----------
const MARK = '- 이 팀의 합의:';
const notes = {};
if (a.table || a.paging) notes['behavior.md:M2'] = [a.table && DESIGN.table[a.table], a.paging && DESIGN.paging[a.paging]].filter(Boolean).join('. ');
if (a.dateFormat) notes['wording.md:W1'] = `날짜는 ${config.dateFormat.display}, 시각을 붙이면 ${config.dateFormat.displayWithTime}${a.relativeDates === 'allowed' ? '. 상대 표기를 허용한다' : '. 상대 표기를 쓰지 않는다'}`;
if (a.team?.assumptions || a.team?.prState) notes['workflow.md:P8'] = [a.team.assumptions && (a.team.assumptions === 'issue' ? '가정은 이슈 본문에 기본값과 결정자를 적고 진행한다' : '가정은 진행 전에 결정자에게 먼저 묻는다'), a.team.prState && (a.team.prState === 'ready' ? 'PR은 Ready로 연다' : 'PR은 초안으로 연다')].filter(Boolean).join('. ');
if (a.team?.merge) notes['workflow.md:P9'] = a.team.merge === 'afterReview' ? '머지는 자동 리뷰와 사람 리뷰가 끝난 뒤 사람이 한다' : '머지는 자동 리뷰가 끝난 뒤 작성자가 한다';
if (a.team?.source) notes['workflow.md:P10'] = a.team.source === 'code' ? '코드가 화면의 정본이다. 디자인 파일은 대표 화면만 코드에 맞춘다' : '디자인 파일이 화면의 정본이다. 코드는 디자인 파일에 맞춘다';

const rulesWritten = [];
for (const [where, text] of Object.entries(notes)) {
  const [file, id] = where.split(':');
  const path = join(harnessRoot, 'rules', file);
  if (!existsSync(path)) continue;
  const lines = readFileSync(path, 'utf8').split('\n');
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
  if (!values['dry-run']) writeFileSync(path, lines.join('\n'));
  rulesWritten.push(`${id}: ${text}`);
}

config.setup = { completed: today, by: 'harness-setup', answered: Object.keys(a) };
if (!values['dry-run']) writeFileSync(configPath, `${JSON.stringify(config, null, 2)}\n`);
console.log(`설정: ${relative(process.cwd(), configPath) || configPath}${values['dry-run'] ? ' (dry-run, 쓰지 않음)' : ''}`);
console.log(`적은 키: ${[...new Set(written.map((w) => w.split('.')[0]))].join(', ') || '없음'}`);
console.log(`규칙에 적은 팀 합의: ${rulesWritten.length ? `\n  ${rulesWritten.join('\n  ')}` : '없음'}`);
console.log(`setup.completed = ${today}. 다음부터 harness-setup은 다시 묻지 않는다(다시 하려면 이 키를 지우거나 "다시 설정"을 요청한다).`);
