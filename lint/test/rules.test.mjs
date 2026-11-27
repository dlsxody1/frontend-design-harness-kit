import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// 린트 규칙마다 걸리는 예와 통과하는 예를 실제 oxlint로 돌려 본다.
// 경로 판정이나 옵션 읽기가 어긋나 규칙이 조용히 꺼지면 린트는 통과하므로 여기서 잡는다.
const root = fileURLToPath(new URL('../..', import.meta.url));
const oxlint = join(root, 'node_modules/oxlint/bin/oxlint');
const plugin = join(root, 'lint/design-harness-plugin.js').replaceAll('\\', '/');
const DOT = String.fromCharCode(0x00b7);
const BULLET = String.fromCharCode(0x2022);

const RULES = [
  'no-fixed-content-width', 'no-dashed-border', 'no-heavy-focus-style', 'no-dot-before-badge', 'no-direct-document-listener',
  'no-raw-aria-modal', 'no-relative-date', 'no-hardcoded-style', 'no-bulk-label', 'no-class-combination', 'no-date-field-in-popover',
  'no-raw-viewport-check',
];

// 고객사마다 바꿀 값을 harness.config.json에 두는 길을 함께 시험한다
const harnessConfig = {
  lint: {
    'no-fixed-content-width': { files: ['src/pages/**/*.tsx'] },
    'no-direct-document-listener': { allow: ['src/components/common/useDismiss.ts'] },
    'no-raw-aria-modal': { allow: ['src/components/common/Modal.tsx'] },
    'no-class-combination': { combos: [{ name: '글자 단추 회색 hover', all: ['^text-link$', '^hover:bg-gray-'], message: '글자 단추의 hover는 브랜드 색 면을 쓴다.' }] },
    'no-hardcoded-style': { allowTokens: ['^border-\\[1px\\]$'] },
    'no-raw-viewport-check': { allow: ['src/lib/useNarrow.ts'] },
  },
};

// 파일 이름: 'bad-<규칙>-<n>.tsx'는 n건 걸려야 하고, 'ok-<규칙>.tsx'는 하나도 걸리면 안 된다
const files = {
  // L3 본문 폭
  'src/pages/bad-no-fixed-content-width-3.tsx': `export const P = () => <main className="mx-auto max-w-[1280px]"><div className="md:max-w-screen-xl" /><section style={{ maxWidth: 960 }} /></main>;\n`,
  'src/pages/ok-no-fixed-content-width.tsx': `export const P = () => <main className="w-full max-w-full min-w-0"><div className="max-w-none" /></main>;\n`,
  // files 밖(공용 부품)은 보지 않는다
  'src/components/ok-no-fixed-content-width-outside.tsx': `export const D = () => <div className="max-w-[480px]" />;\n`,
  // 점선
  'src/pages/bad-no-dashed-border-4.tsx': `export const P = () => <div><div className="border border-dashed" /><div className="hover:outline-dashed" /><svg><line strokeDasharray="4 2" /></svg><p style={{ borderStyle: 'solid', border: '1px dashed var(--line)' }} /></div>;\n`,
  'src/pages/ok-no-dashed-border.tsx': `export const P = () => <div className="border border-solid border-[var(--line)]" />;\n`,
  // 포커스
  'src/pages/bad-no-heavy-focus-style-4.tsx': `export const P = () => <div><input className="focus:ring-2" /><input className="focus-visible:ring" /><div className="focus-within:border-2" /><button className="aria-selected:bg-green-100" /></div>;\n`,
  'src/pages/ok-no-heavy-focus-style.tsx': `export const P = () => <div><input className="border focus:border-[var(--focus)] focus:outline-none focus:ring-0 focus:bg-white" /><button className="ring-2" /></div>;\n`,
  // 배지 앞 점
  'src/pages/bad-no-dot-before-badge-3.tsx': `const d = '2026-01-01';\nexport const P = () => <div><span>{d} ${DOT} 예정</span><span>{'${BULLET} 확정 전'}</span><span>{\`\${d}\`}{\` ${DOT} 확인\`}</span></div>;\n`,
  'src/pages/ok-no-dot-before-badge.tsx': `export const P = () => <div><span>예정</span><span>{'A ${DOT} B'}</span></div>;\n`,
  // document 직접 리스너
  'src/components/bad-no-direct-document-listener-3.tsx': `import { useEffect } from 'react';\nexport function Pop() { useEffect(() => { const f = () => {}; document.addEventListener('mousedown', f); document.addEventListener(\`keydown\`, f); el.ownerDocument.addEventListener('pointerdown', f); }, []); return null; }\nconst el = null as any;\n`,
  'src/components/ok-no-direct-document-listener.tsx': `export function Pop() { window.addEventListener('resize', () => {}); document.addEventListener('scroll', () => {}); return null; }\n`,
  'src/components/common/useDismiss.ts': `export function useDismiss() { document.addEventListener('keydown', () => {}); }\n`,
  // aria-modal
  'src/pages/bad-no-raw-aria-modal-2.tsx': `const p = { 'aria-modal': true };\nexport const P = () => <div role="dialog" aria-modal="true" {...p} />;\n`,
  'src/components/common/Modal.tsx': `export const Modal = () => <div role="dialog" aria-modal="true" />;\n`,
  'src/pages/ok-no-raw-aria-modal.tsx': `declare const Modal: any;\nexport const P = () => <Modal title="상세" open />;\n`,
  // 상대 날짜
  'src/pages/bad-no-relative-date-5.tsx': `declare const dayjs: any; declare const formatDistanceToNow: any; declare const t: string;\nexport const a = dayjs().fromNow();\nexport const b = formatDistanceToNow(new Date());\nexport const c = new Intl.RelativeTimeFormat('ko');\nexport const d = \`오늘 \${t}\`;\nexport const P = () => <span>오늘 {t}</span>;\n`,
  'src/pages/ok-no-relative-date.tsx': `export const P = () => <div><button>오늘</button><span>오늘 근무</span><span>2026-11-26 (목) 10:04</span></div>;\n`,
  // 색과 px
  'src/pages/bad-no-hardcoded-style-4.tsx': `export const P = () => <div><div className="w-[12px] text-[#333]" /><div style={{ color: '#fff', width: 240, opacity: 0.5 }} /><div className="bg-[rgb(0,0,0)]" /></div>;\n`,
  'src/pages/ok-no-hardcoded-style.tsx': `export const P = () => <div className="p-[var(--space-2)] border-[1px] text-[var(--text-1)]" style={{ width: 'var(--drawer-w)', flex: 1, zIndex: 2, margin: 0 }} />;\n`,
  // 일괄
  'src/pages/bad-no-bulk-label-2.tsx': `declare const Button: any;\nexport const P = () => <div><button>일괄 승인</button><Button aria-label="일괄 반려">반려</Button></div>;\n`,
  'src/pages/ok-no-bulk-label.tsx': `declare const Button: any;\nexport const P = () => <div><p>일괄 처리 안내</p><Button>승인</Button></div>;\n`,
  // 클래스 조합
  'src/pages/bad-no-class-combination-1.tsx': `export const P = () => <button className="text-link hover:bg-gray-100">더 보기</button>;\n`,
  'src/pages/ok-no-class-combination.tsx': `export const P = () => <button className="text-link hover:bg-[var(--link-hover-bg)]">더 보기</button>;\n`,
  // 창 안 날짜 칸
  'src/pages/bad-no-date-field-in-popover-2.tsx': `declare const Popover: any, DatePicker: any;\nexport const P = () => <Popover><div><DatePicker /></div><input type="date" /></Popover>;\n`,
  'src/pages/ok-no-date-field-in-popover.tsx': `declare const Popover: any, Calendar: any, DatePicker: any;\nexport const P = () => <div><Popover><Calendar /></Popover><DatePicker /></div>;\n`,
  // 창 폭 직접 재기
  'src/pages/bad-no-raw-viewport-check-3.tsx': `export const P = () => { const a = window.matchMedia('(max-width: 767px)').matches; const b = window.innerWidth < 768; const c = matchMedia(\`(min-width: 1024px)\`); return <div>{String(a && b && c)}</div>; };\n`,
  'src/pages/ok-no-raw-viewport-check.tsx': `declare const useNarrow: () => boolean;\nexport const P = () => { const dark = window.matchMedia('(prefers-color-scheme: dark)').matches; const narrow = useNarrow(); return <div>{String(dark && narrow)}</div>; };\n`,
  'src/lib/useNarrow.ts': `export const useNarrow = () => window.matchMedia('(max-width: 767px)').matches || window.innerWidth < 768;\n`,
  // 시험 파일은 규칙 밖
  'src/pages/ok-tests.test.tsx': `export const P = () => <div className="max-w-[1280px] border-dashed focus:ring-4" aria-modal="true" />;\n`,
};

let dir;
let diagnostics;

before(() => {
  dir = mkdtempSync(join(tmpdir(), 'design-lint-'));
  for (const [path, body] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), body);
  }
  writeFileSync(join(dir, 'harness.config.json'), JSON.stringify(harnessConfig));
  writeFileSync(join(dir, '.oxlintrc.json'), JSON.stringify({ plugins: [], jsPlugins: [plugin], rules: Object.fromEntries(RULES.map((r) => [`design/${r}`, 'error'])) }));
  const r = spawnSync(process.execPath, [oxlint, '-c', '.oxlintrc.json', '-f', 'json', 'src'], { cwd: dir, encoding: 'utf8' });
  if (!r.stdout) throw new Error(`oxlint가 결과를 내지 않았다: ${r.stderr}`);
  diagnostics = JSON.parse(r.stdout).diagnostics.map((d) => ({ file: d.filename.replaceAll('\\', '/'), rule: d.code.replace(/^design\(|\)$/g, ''), message: d.message }));
});
after(() => rmSync(dir, { recursive: true, force: true }));

const hits = (file) => diagnostics.filter((d) => d.file === file);

for (const rule of RULES) {
  test(`${rule}: 어긴 줄만 잡는다`, () => {
    const bad = Object.keys(files).filter((f) => f.includes(`/bad-${rule}-`));
    assert.ok(bad.length > 0, '걸리는 예가 있어야 한다');
    for (const f of bad) {
      const want = Number(f.match(/-(\d+)\.tsx$/)[1]);
      const got = hits(f);
      assert.equal(got.filter((d) => d.rule === rule).length, want, `${f}: ${JSON.stringify(got, null, 1)}`);
    }
    const ok = Object.keys(files).filter((f) => f.includes(`/ok-${rule}`));
    assert.ok(ok.length > 0, '통과하는 예가 있어야 한다');
    for (const f of ok) assert.deepEqual(hits(f).filter((d) => d.rule === rule), [], f);
  });
}

test('allow에 둔 공용 장치 파일과 시험 파일은 걸리지 않는다', () => {
  assert.deepEqual(hits('src/components/common/useDismiss.ts'), []);
  assert.deepEqual(hits('src/components/common/Modal.tsx'), []);
  assert.deepEqual(hits('src/lib/useNarrow.ts'), []);
  assert.deepEqual(hits('src/pages/ok-tests.test.tsx'), []);
});

test('메시지는 규칙 문서의 자리를 가리킨다', () => {
  for (const d of diagnostics) if (d.rule !== 'no-class-combination') assert.match(d.message, /rules\/[a-z-]+\.md [A-Z]\d+/, d.message);
});
