#!/usr/bin/env node
// 마지막 확인 페이지: 여러 작업자가 나눠 한 일을 한 장으로 모은다(agents/coordinator.md 5절).
// 바뀐 파일과 화면, 전후 캡처, 기계 점검 요약은 스스로 모으고, 점수와 확인하지 못한 것, 남은 판단은 조정자가 쓴 메모(JSON)에서 옮긴다.
// 결과: 데이터 JSON 하나와, 그 JSON을 templates/final-report.html에 넣은 HTML 한 장(캡처를 안에 담아 혼자 열린다).
//
//   node design-harness/scripts/final-report.mjs --base main --before .design-review/before --after .design-review/after --notes notes.json
//   node design-harness/scripts/final-report.mjs --data report.json --out report.html     데이터만 다시 그리기
//
// 인자
//   --base <ref>         바뀐 파일의 기준(기본 HEAD)
//   --before, --after    design-shots 결과 폴더(manifest.json이 있는 곳). 같은 대상과 폭끼리 짝짓는다
//   --behavior, --responsive  점검 결과 폴더. 없으면 outDir에서 가장 최근 behavior-*, responsive-* 폴더
//   --notes <파일>       조정자 메모: { title, summary, requests[], screens[{route, name, changes[]}], scores[{target, item, value, by}],
//                        unverified[{what, why}], decisions[{question, default, owner}], agents[{name, model, did}], commands[{name, result, detail}] }
//   --out <파일>         HTML 경로(기본 <outDir>/final-report.html). 같은 자리에 .json도 쓴다
//   --link               캡처를 안에 담지 않고 상대 경로로 건다(캡처가 많아 파일이 커질 때)
//   --max-embed-mb <n>   안에 담을 캡처의 합 상한(기본 12). 넘으면 나머지는 상대 경로로 건다
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { changedFiles, classify, git, routesForScreen, screensUsing } from './lib/changes.mjs';
import { summarizeBehavior, summarizeResponsive, summarizeShots } from './lib/summaries.mjs';

const { values } = parseArgs({
  options: {
    base: { type: 'string', default: 'HEAD' },
    before: { type: 'string' },
    after: { type: 'string' },
    behavior: { type: 'string' },
    responsive: { type: 'string' },
    notes: { type: 'string' },
    out: { type: 'string' },
    data: { type: 'string' },
    config: { type: 'string' },
    link: { type: 'boolean', default: false },
    'max-embed-mb': { type: 'string', default: '12' },
  },
});

const cwd = process.cwd();
const harnessRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const template = readFileSync(join(harnessRoot, 'templates/final-report.html'), 'utf8');
const readJson = (p) => (p && existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : null);
const configPath = resolve(values.config ?? process.env.HARNESS_CONFIG ?? 'harness.config.json');
const config = readJson(configPath) ?? {};
const outDir = resolve(cwd, config.project?.outDir ?? '.design-review');
const outFile = resolve(values.out ?? join(outDir, 'final-report.html'));

// JSON을 HTML의 script 칸에 넣는다. </script>로 칸이 끝나지 않게 막는다
// 줄 나눔 글자(U+2028, U+2029)는 JSON에서는 되지만 스크립트 안에서는 줄 끝으로 읽힐 수 있다
const LS = new RegExp(String.fromCharCode(0x2028), 'g');
const PS = new RegExp(String.fromCharCode(0x2029), 'g');
export function render(data, tpl = template) {
  const json = JSON.stringify(data).replace(/</g, '\\u003c').replace(LS, '\\u2028').replace(PS, '\\u2029');
  return tpl.replace('__REPORT_DATA__', () => json);
}

function latest(prefix) {
  if (!existsSync(outDir)) return null;
  const dirs = readdirSync(outDir)
    .filter((n) => n.startsWith(prefix) && statSync(join(outDir, n)).isDirectory())
    .map((n) => ({ n, t: statSync(join(outDir, n)).mtimeMs }))
    .sort((a, b) => b.t - a.t);
  return dirs.length ? join(outDir, dirs[0].n) : null;
}

function build() {
  const notes = readJson(values.notes && resolve(values.notes)) ?? {};
  const files = (changedFiles({ base: values.base, cwd }) ?? []).map((f) => ({ ...f, kind: classify(f.path, config) }));

  // 화면별로 묶기: 화면 파일은 그 경로, 공용 부품은 쓰는 화면들의 경로
  const screens = new Map();
  const screenOf = (route) => {
    if (!screens.has(route)) screens.set(route, { route, name: '', changes: [], files: [], shots: [] });
    return screens.get(route);
  };
  for (const f of files) {
    if (f.kind === 'screen') for (const r of routesForScreen(f.path, config, cwd)) screenOf(r).files.push(f.path);
    if (f.kind === 'shared') for (const u of screensUsing(f.path, config, cwd)) for (const r of routesForScreen(u, config, cwd)) screenOf(r).files.push(f.path);
  }
  for (const s of notes.screens ?? []) Object.assign(screenOf(s.route), { name: s.name ?? '', changes: s.changes ?? [] });

  // 전후 캡처 짝짓기
  let budget = Number(values['max-embed-mb']) * 1024 * 1024;
  const pic = (dir, file, note) => {
    const abs = join(dir, file);
    if (!existsSync(abs)) return null;
    const size = statSync(abs).size;
    if (!values.link && size <= budget) {
      budget -= size;
      return { src: `data:image/png;base64,${readFileSync(abs).toString('base64')}`, note };
    }
    return { src: relative(dirname(outFile), abs).replaceAll('\\', '/'), note: note ? `${note}, 파일로 연결` : '파일로 연결' };
  };
  const before = values.before ? resolve(values.before) : null;
  const after = values.after ? resolve(values.after) : null;
  const bm = readJson(before && join(before, 'manifest.json'));
  const am = readJson(after && join(after, 'manifest.json'));
  for (const a of am?.shots ?? []) {
    if (a.kind !== 'route') continue;
    const width = a.width?.name ?? a.width;
    const b = (bm?.shots ?? []).find((x) => x.id === a.id && (x.width?.name ?? x.width) === width);
    const issues = (x) => (x ? `axe 심각 ${(x.axe?.serious ?? 0) + (x.axe?.critical ?? 0)}, 넘침 ${(x.overflow?.page ? 1 : 0) + (x.overflow?.clipped ?? 0)}` : '');
    screenOf(a.id).shots.push({ width, before: b ? pic(before, b.file, issues(b)) : null, after: pic(after, a.file, issues(a)) });
  }

  const behaviorDir = values.behavior ? resolve(values.behavior) : latest('behavior-');
  const responsiveDir = values.responsive ? resolve(values.responsive) : latest('responsive-');
  const behaviorJson = readJson(behaviorDir && join(behaviorDir, 'behavior.json'));
  const responsiveJson = readJson(responsiveDir && join(responsiveDir, 'responsive.json'));

  return {
    title: notes.title ?? '작업 확인',
    summary: notes.summary ?? '',
    repo: basename(cwd),
    base: values.base,
    head: git(['rev-parse', '--short', 'HEAD'], cwd)?.trim() ?? '',
    generatedAt: new Date().toISOString().slice(0, 16).replace('T', ' '),
    files: files.map(({ path, status, kind }) => ({ path, status, kind })),
    screens: [...screens.values()],
    scores: notes.scores ?? [],
    checks: {
      behavior: behaviorJson ? summarizeBehavior(behaviorJson) : null,
      responsive: responsiveJson ? summarizeResponsive(responsiveJson) : null,
      shots: am ? summarizeShots(am) : [],
      commands: notes.commands ?? [],
    },
    unverified: notes.unverified ?? [],
    decisions: notes.decisions ?? [],
    requests: notes.requests ?? [],
    agents: notes.agents ?? [],
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const data = values.data ? readJson(resolve(values.data)) : build();
  if (!data) {
    console.error(`데이터 파일을 읽지 못했습니다: ${values.data}`);
    process.exit(1);
  }
  mkdirSync(dirname(outFile), { recursive: true });
  const html = render(data);
  writeFileSync(outFile, html);
  if (!values.data) writeFileSync(outFile.replace(/\.html?$/, '') + '.json', JSON.stringify(data, null, 2));
  const kb = Math.round(Buffer.byteLength(html) / 1024);
  console.log(`마지막 확인 페이지: ${outFile} (${kb}KB, 화면 ${data.screens.length}, 바뀐 파일 ${data.files.length}, 확인하지 못한 것 ${data.unverified.length}, 남은 판단 ${data.decisions.length})`);
  console.log('조정자는 이 파일을 Artifact 도구로 사용자에게 보인다(agents/coordinator.md 5절).');
}
