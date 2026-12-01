#!/usr/bin/env node
// 평가자 보정 묶음 만들기(rules/anti-patterns.md). 표본 앱을 임시 폴더로 복사하고, X 번호마다 slop 하나를 일부러 넣은 변형을
// 차례로 만들어 1280 폭 한 장씩 찍는다. 정답은 labels.json이다. 찍은 캡처는 shots/에 둔다.
//
//   node examples/calibration/make.mjs --work <임시 폴더>            변형을 만들고 찍는다
//   node examples/calibration/make.mjs --work <임시 폴더> --only x01-gradient-title
//
// 임시 폴더는 저장소 밖에 둔다. 표본 앱의 node_modules는 복사하지 않고 연결(junction)한다.
import { spawnSync } from 'node:child_process';
import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const { values } = parseArgs({ options: { work: { type: 'string' }, only: { type: 'string', multiple: true }, port: { type: 'string', default: '5390' } } });
if (!values.work) {
  console.error('쓰는 법: node examples/calibration/make.mjs --work <임시 폴더> [--only <파일 이름>]');
  process.exit(1);
}
const here = fileURLToPath(new URL('.', import.meta.url));
const harness = resolve(here, '../..');
const sample = resolve(here, '../sample-app');
const work = resolve(values.work);
const app = join(work, 'app');
const labels = JSON.parse(readFileSync(join(here, 'labels.json'), 'utf8')).items;

// 변형: 파일 하나의 글을 바꾼다. find가 없으면 실패로 본다(표본 앱이 바뀌면 여기를 고친다).
const BOOKS = 'src/pages/BooksPage.tsx';
const HOME = 'src/pages/HomePage.tsx';
const HOME_H1 = '<h1 className="text-title font-semibold">{HOME_TEXT.title}</h1>';
// X6: 근거 없는 숫자 카드 네 장 줄과 추세 칩
const STAT_ROW = [
  ['전체 도서', '1,284', '+12.5%'],
  ['대여 중', '342', '+8.2%'],
  ['연체', '27', '-3.1%'],
  ['신규 회원', '58', '+24.0%'],
]
  .map(([label, value, trend]) => `<div data-card className="flex flex-col gap-1 rounded-card border border-line bg-surface p-4"><span className="text-ink-muted">${label}</span><span className="text-title font-semibold">${value}</span><span className="w-fit rounded-control bg-success-soft px-2 text-success">${trend} 지난달 대비</span></div>`)
  .join('');
const TOKENS = 'src/styles/tokens.css';
const H1 = '<h1 className="text-title font-semibold">{BOOK_TEXT.title}</h1>';
const TOOLBAR = '<div className="flex flex-wrap items-center gap-2" role="search">';
const TABLE = '<DataTable columns={BOOK_COLUMNS}';
const VARIANTS = {
  'x00-clean-books': [],
  'x00-clean-empty': [],
  'x00-clean-home': [],
  'x01-gradient-title': [
    [BOOKS, H1, '<h1 className="w-fit bg-gradient-to-r from-primary via-danger to-success bg-clip-text text-title font-semibold text-transparent">{BOOK_TEXT.title} 목록 관리</h1>'],
    [BOOKS, TOOLBAR, '<div className="flex flex-wrap items-center gap-2 rounded-card bg-gradient-to-r from-primary-soft to-success-soft p-3" role="search">'],
  ],
  'x02-glass-toolbar': [[BOOKS, TOOLBAR, '<div className="flex flex-wrap items-center gap-2 rounded-card bg-surface/60 p-3 backdrop-blur" role="search">']],
  'x03-card-in-card': [
    [BOOKS, TOOLBAR, '<div className="rounded-card border border-line bg-surface p-4"><div className="flex flex-wrap items-center gap-2 rounded-card border border-line p-3" role="search">'],
    [BOOKS, '</Button>\n      </div>', '</Button>\n      </div></div>'],
  ],
  'x04-shadow-radius-css': [[TOKENS, 'html,\nbody,', '[data-card], [data-chip], button, input { box-shadow: 0 10px 25px rgb(16 24 40 / 0.18); border-radius: 1rem; }\n\nhtml,\nbody,']],
  'x05-accent-bar': [[BOOKS, TABLE, '<div className="border-l-4 border-primary bg-surface px-4 py-3">도서 12권이 등록되어 있습니다. 상태별로 걸러 볼 수 있습니다.</div>\n      ' + TABLE]],
  'x07-emoji': [
    [BOOKS, H1, '<h1 className="text-title font-semibold">📚 {BOOK_TEXT.title}</h1>'],
    [BOOKS, '{BOOK_TEXT.reset}', '🔄 {BOOK_TEXT.reset}'],
  ],
  'x08-eyebrow': [[BOOKS, H1, '<p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">LIBRARY CATALOG</p>\n      ' + H1]],
  'x10-default-palette': [
    [BOOKS, H1, '<h1 className="text-title font-semibold text-indigo-600">{BOOK_TEXT.title}</h1>'],
    [BOOKS, TOOLBAR, '<div className="flex flex-wrap items-center gap-2 rounded-2xl bg-gray-100 p-6" role="search">'],
  ],
  'x13-empty-cliche': [[BOOKS, 'emptyText={isError ? BOOK_TEXT.errorEmpty : undefined}', 'emptyText={isError ? BOOK_TEXT.errorEmpty : \'🚀 아직 도서가 없어요! 지금 바로 첫 책을 등록해 보세요!\'}']],
  'x06-stat-row': [[HOME, HOME_H1, `${HOME_H1}\n      <div className="grid grid-cols-4 gap-4">${STAT_ROW}</div>`]],
};

const sh = (cmd, args, cwd) => {
  const r = spawnSync(cmd, args, { cwd, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  return { code: r.status, out: `${r.stdout ?? ''}${r.stderr ?? ''}` };
};

function prepare() {
  rmSync(app, { recursive: true, force: true });
  mkdirSync(work, { recursive: true });
  cpSync(sample, app, { recursive: true, filter: (src) => !/[\\/](node_modules|dist|\.design-review)([\\/]|$)/.test(src.slice(sample.length)) });
  symlinkSync(join(sample, 'node_modules'), join(app, 'node_modules'), 'junction');
  const config = JSON.parse(readFileSync(join(sample, 'harness.config.json'), 'utf8'));
  config.devServer.baseUrl = `http://localhost:${values.port}`;
  config.devServer.startCommand = `npx vite --port ${values.port} --strictPort`;
  config.project.outDir = join(work, 'review');
  writeFileSync(join(work, 'harness.config.json'), JSON.stringify(config, null, 2));
}

// 바꿀 글은 LF로 적는다. 작업 트리가 CRLF(core.autocrlf=true)여도 맞도록 파일의 줄 끝에 맞춰 찾고 바꾼다.
const eolOf = (text) => (text.includes('\r\n') ? '\r\n' : '\n');
const withEol = (s, eol) => s.replace(/\r?\n/g, eol);

// 변형을 적용하고, 되돌리는 함수를 돌려준다. 중간에 실패해도 이미 바꾼 파일은 되돌린다.
function apply(name) {
  const originals = new Map();
  const restore = () => originals.forEach((text, path) => writeFileSync(path, text));
  try {
    for (const [file, find, replace] of VARIANTS[name]) {
      const path = join(app, file);
      const current = readFileSync(path, 'utf8');
      if (!originals.has(path)) originals.set(path, current);
      const eol = eolOf(current);
      const target = withEol(find, eol);
      if (!current.includes(target)) throw new Error(`${name}: ${file}에서 바꿀 글을 찾지 못했습니다: ${find.slice(0, 60)}`);
      writeFileSync(path, current.replace(target, withEol(replace, eol)));
    }
  } catch (error) {
    restore();
    throw error;
  }
  return restore;
}

prepare();
mkdirSync(join(here, 'shots'), { recursive: true });
const failed = [];
for (const label of labels) {
  const name = label.file.replace(/\.png$/, '');
  if (values.only?.length && !values.only.includes(name)) continue;
  let restore = () => {};
  try {
    if (!VARIANTS[name]) throw new Error(`labels.json의 ${label.file}에 맞는 변형이 없습니다`);
    restore = apply(name);
    const args = [join(harness, 'scripts/design-shots.mjs'), '--config', join(work, 'harness.config.json'), '--route', label.route, '--width', 'laptop', '--name', name, '--no-cache'];
    const r = sh(process.execPath, args, app);
    const dir = join(work, 'review', name);
    const png = existsSync(dir) ? readFileSync(join(dir, 'manifest.json'), 'utf8').match(/"file":\s*"([^"]+\.png)"/)?.[1] : null;
    if (r.code !== 0 || !png) throw new Error(`${name}: 찍기 실패\n${r.out.slice(-800)}`);
    copyFileSync(join(dir, png), join(here, 'shots', label.file));
    console.log(`${label.file}: ${label.slop ? `slop ${label.codes.join(', ')}` : '정상'}`);
  } catch (error) {
    // 하나가 실패해도 나머지 변형은 계속 만든다
    failed.push(name);
    console.error(error instanceof Error ? error.message : error);
  } finally {
    restore();
  }
}
if (failed.length) {
  console.error(`실패 ${failed.length}개: ${failed.join(', ')}`);
  process.exit(1);
}
