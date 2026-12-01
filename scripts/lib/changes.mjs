// 바뀐 범위를 읽는 것: git으로 바뀐 파일 목록, 파일 종류 가르기, 문구만 바뀐 diff 판정, 화면 파일에서 화면 경로 찾기, 작업 상태 열쇠.
// plan-checks.mjs, final-report.mjs, design-shots.mjs(결과 캐시)가 함께 쓴다. 고객사 값은 harness.config.json에서만 읽는다.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, extname, join, relative, resolve } from 'node:path';

export function git(args, cwd = process.cwd()) {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (r.status !== 0) return null;
  return r.stdout;
}

// glob을 정규식으로: **/ 는 0개 이상의 폴더, ** 는 아무 글자, * 는 / 밖의 글자
export function globToRe(g) {
  return new RegExp(
    `^${g
      .split(/(\*\*\/|\*\*|\*)/)
      .map((part) => (part === '**/' ? '(?:.*/)?' : part === '**' ? '.*' : part === '*' ? '[^/]*' : part.replace(/[.+?^${}()|[\]\\]/g, '\\$&')))
      .join('')}$`,
  );
}
const matchAny = (globs, file) => (globs ?? []).some((g) => globToRe(g).test(file));

// 바뀐 파일: base(기본 HEAD)와 작업 트리의 차이, 그리고 추적하지 않는 새 파일
export function changedFiles({ base = 'HEAD', cwd = process.cwd() } = {}) {
  const out = new Map();
  const diff = git(['diff', '--name-status', '--no-renames', base], cwd);
  if (diff === null) return null;
  for (const line of diff.split('\n').filter(Boolean)) {
    const [status, path] = line.split('\t');
    out.set(path, { path, status: status[0] });
  }
  for (const path of (git(['ls-files', '--others', '--exclude-standard'], cwd) ?? '').split('\n').filter(Boolean)) {
    if (!out.has(path)) out.set(path, { path, status: 'A' });
  }
  return [...out.values()];
}

export function diffOf(file, { base = 'HEAD', cwd = process.cwd() } = {}) {
  return git(['diff', '--no-color', '-U0', base, '--', file], cwd) ?? '';
}

// 파일 종류. 위에서부터 먼저 맞는 것
export function classify(file, config = {}) {
  const p = config.project ?? {};
  if (/(^|\/)(node_modules|dist|build)\//.test(file)) return 'other';
  if (/\.(test|spec)\.[cm]?[jt]sx?$/.test(file)) return 'test';
  if (/\.stories\.[cm]?[jt]sx?$/.test(file)) return 'story';
  if (/\.(md|mdx|txt)$/.test(file)) return 'docs';
  if (config.tokens?.file && file === config.tokens.file) return 'tokens';
  if (config.routes?.fromFile?.path && file === config.routes.fromFile.path) return 'routes';
  if (/\.(css|scss|less)$/.test(file)) return 'style';
  // 빌드에 닿는 설정(rules/performance.md F4)과 하네스 설정
  if (/(^|\/)(package\.json|package-lock\.json|pnpm-lock\.yaml|yarn\.lock|(vite|vitest|next)\.config\.[cm]?[jt]s|tsconfig[^/]*\.json)$/.test(file)) return 'build';
  if (/(^|\/)(harness\.config\.json|\.oxlintrc\.json)$/.test(file)) return 'config';
  // 훅과 서버 상태 쿼리(rules/architecture.md A1 state 층). 화면 glob보다 먼저 본다
  if (/(^|\/)(use[A-Z][^/]*|queries)\.[cm]?[jt]sx?$/.test(file)) return 'hook';
  if (matchAny(p.screenGlobs, file)) return 'screen';
  if (matchAny(p.sharedComponentGlobs, file)) return 'shared';
  if (/\.[cm]?[jt]sx?$/.test(file) && (!p.srcDir || file.startsWith(`${p.srcDir}/`))) return 'logic';
  return 'other';
}

// 설정 frontend.layers(rules/architecture.md A1)에서 파일의 층 이름. 맞는 층이 없으면 null
export function layerOf(file, config = {}) {
  for (const layer of config.frontend?.layers ?? []) if (matchAny(layer.files, file)) return layer.name;
  return null;
}

// 문구만 바뀌었는가: 지운 줄과 더한 줄에서 따옴표 안 글자와 JSX 글을 지우면 둘이 같다.
// 새 파일, 지운 파일, 줄 수가 다른 바꿈은 문구만이 아니다.
export function isCopyOnly(diffText) {
  const minus = [];
  const plus = [];
  for (const line of diffText.split('\n')) {
    if (line.startsWith('---') || line.startsWith('+++')) continue;
    if (line.startsWith('new file') || line.startsWith('deleted file')) return false;
    if (line.startsWith('-')) minus.push(line.slice(1));
    else if (line.startsWith('+')) plus.push(line.slice(1));
  }
  if (minus.length === 0 || minus.length !== plus.length) return false;
  // 클래스와 스타일 글은 따옴표 안이어도 모양이다
  const styled = /className|class=|style=|(cn|clsx|cva|twMerge)[(]/;
  if (minus.some((m, i) => m !== plus[i] && (styled.test(m) || styled.test(plus[i])))) return false;
  const norm = (s) =>
    s
      .replace(/'(?:[^'\\]|\\.)*'/g, "''")
      .replace(/"(?:[^"\\]|\\.)*"/g, '""')
      .replace(/`(?:[^`\\$]|\\.)*`/g, '``')
      .replace(/>([^<>{}]*)</g, '><')
      .replace(/^([^<>{}=()]*)$/, (m) => (/[<>{};=()]/.test(m) ? m : ''))
      .trim();
  return minus.every((m, i) => norm(m) === norm(plus[i]));
}

// 화면 파일 하나가 여는 화면 경로들. routes.list[].source(파일이나 glob)를 먼저 보고,
// 없으면 라우트 파일(routes.fromFile.path)에서 경로와 화면 이름이 같은 줄에 있는지 본다
export function routesForScreen(file, config = {}, cwd = process.cwd()) {
  const r = config.routes ?? {};
  const found = new Set();
  for (const item of r.list ?? []) {
    const sources = Array.isArray(item.source) ? item.source : item.source ? [item.source] : [];
    if (sources.some((s) => globToRe(s).test(file))) found.add(item.path);
  }
  if (found.size === 0 && r.fromFile?.path && existsSync(resolve(cwd, r.fromFile.path))) {
    const name = basename(file, extname(file));
    const re = new RegExp(r.fromFile.pattern);
    for (const line of readFileSync(resolve(cwd, r.fromFile.path), 'utf8').split('\n')) {
      const m = line.match(re);
      if (m && new RegExp(`\\b${name}\\b`).test(line)) found.add(m[1]);
    }
  }
  // 그래도 없으면 이름으로 짐작한다: LoansPage.tsx, loans.tsx → /loans
  if (found.size === 0) {
    const slug = basename(file, extname(file)).replace(/(Page|Screen|View)$/, '').replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();
    const known = new Set((r.list ?? []).map((i) => i.path));
    if (known.has(`/${slug}`)) found.add(`/${slug}`);
  }
  return [...found];
}

export function walk(dir, cwd = process.cwd(), out = []) {
  const abs = resolve(cwd, dir);
  if (!existsSync(abs)) return out;
  for (const name of readdirSync(abs)) {
    if (name === 'node_modules' || name.startsWith('.')) continue;
    const p = join(abs, name);
    if (statSync(p).isDirectory()) walk(p, cwd, out);
    else out.push(relative(cwd, p).replaceAll('\\', '/'));
  }
  return out;
}

// 공용 부품 파일을 가져다 쓰는 화면 파일들(import 경로의 끝 이름으로 찾는다)
export function screensUsing(file, config = {}, cwd = process.cwd()) {
  const name = basename(file, extname(file));
  const re = new RegExp(`from\\s+['"][^'"]*/${name}['"]`);
  const screens = walk(config.project?.srcDir ?? 'src', cwd).filter((f) => classify(f, config) === 'screen');
  return screens.filter((f) => re.test(readFileSync(resolve(cwd, f), 'utf8')));
}

// 부품 가족(rules/component-contract.md C1). 파일 이름과 설정 components로 가른다
export const FAMILIES = [
  { name: '떠 있는 창', re: /overlay|popover|dropdown|menu|select|combobox|tooltip|calendar|datepicker|autocomplete|chip/i, search: 'aria-haspopup|data-overlay|role="(menu|listbox)"|Overlay|Popover' },
  { name: '덮는 창', re: /modal|dialog|drawer|sheet|dismiss|preview/i, search: 'aria-modal|role="dialog"|fixed inset-0|Modal|Drawer' },
  { name: '입력', re: /input|field|chip|date|time|search|select|editor|textarea/i, search: '<input|<select|<textarea|Field|Chip|DatePicker' },
  { name: '표', re: /table|grid/i, search: '<table|role="grid"|DataTable|DataGrid' },
];
export function familiesOf(file) {
  const name = basename(file);
  return FAMILIES.filter((f) => f.re.test(name));
}

// 작업 상태 열쇠: 커밋과 커밋하지 않은 바뀜(추적하지 않는 파일 포함)이 같으면 같다. 결과 캐시에 쓴다
export function workingStateKey(cwd = process.cwd()) {
  const head = git(['rev-parse', 'HEAD'], cwd)?.trim();
  if (!head) return null;
  const h = createHash('sha1');
  h.update(head);
  h.update(git(['diff', 'HEAD', '--binary'], cwd) ?? '');
  for (const f of (git(['ls-files', '--others', '--exclude-standard'], cwd) ?? '').split('\n').filter(Boolean).sort()) {
    h.update(f);
    try {
      h.update(readFileSync(resolve(cwd, f)));
    } catch {
      // 읽지 못한 파일은 이름만 넣는다
    }
  }
  return { head, key: h.digest('hex').slice(0, 16) };
}
