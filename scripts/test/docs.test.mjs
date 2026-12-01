import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// 규칙 문서와 점검표에서 같은 제목, 같은 규칙 번호, 같은 표 행이 두 번 나오면 실패한다.
// 규칙을 옮겨 적다 생기는 어긋남(rules/workflow.md P14)을 막는다.
const root = fileURLToPath(new URL('../..', import.meta.url));
const rulesDir = join(root, 'rules');
const ruleFiles = readdirSync(rulesDir).filter((f) => f.endsWith('.md')).map((f) => join(rulesDir, f));
const checklist = join(root, 'checklist', 'ui-checklist.md');

const dupes = (items) => [...new Set(items.filter((x, i) => items.indexOf(x) !== i))];
const lines = (file) => readFileSync(file, 'utf8').split(/\r?\n/);

for (const file of [...ruleFiles, checklist, join(root, 'README.md'), join(root, 'skills-map.md')]) {
  const rel = file.slice(root.length);
  test(`${rel}: 같은 제목이 두 번 없다`, () => {
    const headings = lines(file).filter((l) => /^#{1,4} /.test(l));
    assert.deepEqual(dupes(headings), []);
  });
  test(`${rel}: 같은 표 행이 두 번 없다`, () => {
    // 표 머리 행(바로 아래가 구분 행)은 여러 표에서 같을 수 있어 뺀다
    const all = lines(file);
    const isSep = (l) => /^\s*\|[\s|:-]+\|\s*$/.test(l ?? '');
    const rows = all.filter((l, i) => /^\s*\|/.test(l) && !isSep(l) && !isSep(all[i + 1]) && l.replace(/[\s|]/g, '').length > 0);
    assert.deepEqual(dupes(rows), []);
  });
}

test('규칙 번호는 저장소 전체에서 한 번만 정의된다', () => {
  const ids = [];
  for (const file of ruleFiles) {
    for (const l of lines(file)) {
      const m = /^## ([A-Z]\d+)\. /.exec(l);
      if (m) ids.push(m[1]);
    }
  }
  assert.ok(ids.length > 0);
  assert.deepEqual(dupes(ids), []);
});

test('점검표 항목 번호는 한 번만 나온다', () => {
  const ids = lines(checklist)
    .map((l) => /^- \[ \] \*\*([^*]+)\*\*/.exec(l)?.[1])
    .filter(Boolean)
    .flatMap((label) => label.split('/').map((s) => s.trim()))
    .filter((s) => /^[A-Z]\d+$/.test(s));
  assert.deepEqual(dupes(ids), []);
});

test('점검표의 규칙 번호는 rules/에 정의돼 있다', () => {
  const defined = new Set();
  for (const file of ruleFiles) for (const l of lines(file)) {
    const m = /^## ([A-Z]\d+)\. /.exec(l);
    if (m) defined.add(m[1]);
  }
  // anti-patterns.md의 X 번호는 표 행으로 정의한다
  for (const l of lines(join(rulesDir, 'anti-patterns.md'))) {
    const m = /^\| (X\d+) \|/.exec(l);
    if (m) defined.add(m[1]);
  }
  const used = lines(checklist)
    .map((l) => /^- \[ \] \*\*([^*]+)\*\*/.exec(l)?.[1])
    .filter(Boolean)
    .flatMap((label) => label.split('/').map((s) => s.trim()))
    .flatMap((s) => {
      const range = /^([A-Z])(\d+)~[A-Z]?(\d+)$/.exec(s);
      if (range) return Array.from({ length: Number(range[3]) - Number(range[2]) + 1 }, (_, i) => `${range[1]}${Number(range[2]) + i}`);
      return /^[A-Z]\d+$/.test(s) ? [s] : [];
    });
  const missing = used.filter((id) => !defined.has(id));
  assert.deepEqual(missing, []);
});
