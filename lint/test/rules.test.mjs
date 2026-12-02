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
  'no-raw-viewport-check', 'layer-imports', 'no-fetch-in-component', 'no-effect-derived-state', 'no-server-state-copy', 'no-inline-constant-map',
  'no-render-recreated-config', 'no-manual-memo', 'client-boundary', 'no-off-token-class', 'no-slop-pattern', 'no-slop-copy', 'no-placeholder-asset',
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
    'no-off-token-class': { allowShadowFiles: ['src/components/common/Popover.tsx'], spacingScale: ['0', '0.5', '1', '2', '3', '4', '6', '8'] },
  },
  // 구조 규칙(A, F)이 읽는 값. 층은 규칙의 기본값(rules/architecture.md A1 표)을 쓴다
  frontend: { framework: 'next', reactCompiler: true },
  tokens: { file: 'src/styles/tokens.css' },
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
  // A1 층과 의존 방향
  'src/domain/bad-layer-imports-2.ts': `import { useState } from 'react';\nimport { useX } from '../hooks/useX';\nexport const f = () => [useState, useX];\n`,
  'src/pages/bad-layer-imports-2.tsx': `import { getBooks } from '../api/books';\nimport { b } from '@/api/x';\nexport const P = () => <div>{String(getBooks && b)}</div>;\n`,
  'src/features/books/bad-layer-imports-1.tsx': `import { m } from '../members/columns';\nexport const P = () => <div>{String(m)}</div>;\n`,
  'src/pages/ok-layer-imports.tsx': `import React from 'react';\nimport { useBooks } from '../hooks/useBooks';\nimport { f } from '../domain/f';\nimport type { T } from '../api/types';\nimport { members } from '../features/members';\nexport const P = (): T => <div>{String(React && useBooks && f && members)}</div>;\n`,
  'src/domain/ok-layer-imports-2.ts': `import { y } from './y';\nexport const z = y;\n`,
  // 있는 파일(summary.ts)을 summary.tsx(ui)로 잘못 읽지 않는다. 기능 폴더의 나머지 .ts는 domain이다
  'src/features/books/summary.ts': `export const s = 1;\n`,
  'src/features/books/ok-layer-imports-3.tsx': `import { s } from './summary';\nexport const P = () => <div>{s}</div>;\n`,
  'src/features/books/queries.ts': `import { s } from './summary';\nimport { get } from '../../api/books';\nexport const q = [s, get];\n`,
  // columns.tsx가 있으면 './columns'는 ui다(columns.ts 후보로 domain으로 읽지 않는다)
  'src/features/books/columns.tsx': `export const columns = [];\n`,
  'src/features/books/useColumns.ts': `import { columns } from './columns';\nexport const useColumns = () => columns;\n`,
  // A3 화면에서 불러오기
  'src/pages/bad-no-fetch-in-component-3.tsx': `import axios from 'axios';\nimport { useEffect, useState } from 'react';\ndeclare const load: () => Promise<number>;\nexport function P() { const [, setN] = useState(0); useEffect(() => { load().then(setN); }, []); const r = () => fetch('/api'); return <div>{String(axios && r)}</div>; }\n`,
  'src/pages/ok-no-fetch-in-component.tsx': `import { useEffect } from 'react';\ndeclare const useBooks: () => unknown;\nexport function P() { const q = useBooks(); useEffect(() => { document.title = '도서'; }, []); return <div>{String(q)}</div>; }\n`,
  // 리뷰 재현: 효과 안의 await가 모두 불러오기는 아니다(이벤트 처리기 안, import(), 글꼴 기다리기). async IIFE와 본문에서 부르는 함수 안은 본다
  'src/pages/bad-no-fetch-in-component-2.tsx': `import { useEffect, useState } from 'react';\ndeclare const getBooks: () => Promise<number[]>;\nexport function P() { const [rows, setRows] = useState<number[]>([]); useEffect(() => { (async () => { const r = await getBooks(); setRows(r); })(); }, []); useEffect(() => { async function load() { setRows(await getBooks()); } load(); }, []); return <div>{rows.length}</div>; }\n`,
  'src/pages/ok-no-fetch-in-component-2.tsx': `import { useEffect, useState } from 'react';\nexport function P() { const [ready, setReady] = useState(false); useEffect(() => { const h = async () => { await navigator.clipboard.writeText('x'); }; addEventListener('copy', h); return () => removeEventListener('copy', h); }, []); useEffect(() => { (async () => { const m = await import('./chart'); await document.fonts.ready; console.info(m); })(); }, []); useEffect(() => { setTimeout(() => setReady(true), 10); }, []); return <div>{String(ready)}</div>; }\n`,
  // 리뷰 재현: 타입만 가져오는 줄은 층도 API 클라이언트도 아니다
  'src/pages/ok-no-fetch-in-component-3.tsx': `import { type Book } from '../api/books';\nimport type { AxiosError } from 'axios';\nexport const P = ({ b, e }: { b: Book; e: AxiosError }) => <div>{String(b && e)}</div>;\n`,
  // 리뷰 재현: Next 서버 컴포넌트(app/ 아래, 'use client' 없음)는 서버에서 불러오는 자리다. 'use client' 파일은 본다
  'src/app/books/page.tsx': `import { getBooks } from '@/api/books';\nexport default async function Page() { const r = await fetch('/x'); return <div>{String(r && getBooks)}</div>; }\n`,
  'src/app/books/Client.tsx': `'use client';\nexport const C = () => <button onClick={() => fetch('/x')}>다시</button>;\n`,
  // 리뷰 재현: features/*/data.ts는 api 층(서버의 cache 포함), lib/는 공용(React 훅이 흔하다)
  'src/features/books/data.ts': `import { cache } from 'react';\nexport const getBook = cache(async (id: string) => id);\n`,
  'src/lib/hooks.ts': `import { useState } from 'react';\nexport const useToggle = () => useState(false);\n`,
  'src/features/books/components/bad-layer-imports-1.tsx': `import { get } from '../../../api/books';\nimport { useToggle } from '@/lib/hooks';\nexport const F = () => <div>{String(get && useToggle)}</div>;\n`,
  // 리뷰 재현: setTimeout은 setState가 아니다(이 파일에는 useState가 없다)
  'src/pages/ok-no-effect-derived-state-2.tsx': `import { useEffect } from 'react';\nexport function P({ a }: { a: number }) { useEffect(() => { setTimeout(() => console.info(a), 100); }, [a]); return null; }\n`,
  // A5, A6 useEffect로 파생 값 맞추기
  'src/pages/bad-no-effect-derived-state-3.tsx': `import { useEffect, useState } from 'react';\nexport function P({ a }: { a: number }) { const [b, setB] = useState(0); const [c, setC] = useState(0); useEffect(() => { setB(a * 2); }, [a]); useEffect(() => { if (a > 1) { setC(a); } else { setC(0); } }, [a]); useEffect(() => setB(1), [a]); return <div>{b + c}</div>; }\n`,
  'src/pages/ok-no-effect-derived-state.tsx': `import { useEffect, useState } from 'react';\nexport function P() { const [b, setB] = useState(0); useEffect(() => { const id = setInterval(() => setB((x) => x + 1), 1000); return () => clearInterval(id); }, []); return <button onClick={() => setB(0)}>{b}</button>; }\n`,
  // A5 서버 상태 복사
  'src/pages/bad-no-server-state-copy-3.tsx': `import { useEffect, useState } from 'react';\ndeclare const useBooksQuery: any, useQuery: any;\nexport function P() { const q = useBooksQuery(); const [rows] = useState(q.data); const { data: books } = useQuery({}); const [list, setList] = useState<unknown[]>([]); useEffect(() => { setList(books ?? []); }, [books]); const [n] = useState(books?.length ?? 0); return <div>{String(rows && list && n)}</div>; }\n`,
  'src/pages/ok-no-server-state-copy.tsx': `import { useState } from 'react';\ndeclare const useBooksQuery: any;\nexport function P() { const q = useBooksQuery(); const [open, setOpen] = useState(false); const total = q.data?.length ?? 0; return <button onClick={() => setOpen(!open)}>{total}</button>; }\n`,
  // A4 컴포넌트 안의 상수 표(columns, options 같은 설정 이름은 F2 규칙이 본다)
  'src/pages/bad-no-inline-constant-map-2.tsx': `export function P() { const TONE = { a: 'x', b: 'y', c: 'z' }; const opts = [{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }]; const options = [{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }]; return <div>{String(TONE && opts && options)}</div>; }\n`,
  'src/pages/ok-no-inline-constant-map.tsx': `const LABEL = { a: 'x', b: 'y', c: 'z' };\nfunction helper() { const m = { a: '1', b: '2', c: '3' }; return m; }\nexport function P() { const box = { display: 'flex', alignItems: 'center', justifyContent: 'space-between' }; const style = { a: 'x', b: 'y' }; const user = { name: 'a', id: 1, x: 'y' }; return <div>{String(LABEL && helper && style && user && box)}</div>; }\n`,
  // F2 렌더마다 새로 만드는 설정
  'src/pages/bad-no-render-recreated-config-2.tsx': `export function P() { const columns = [{ key: 'a' }]; const options = { a: 1 }; return <div>{String(columns && options)}</div>; }\n`,
  'src/pages/ok-no-render-recreated-config.tsx': `import { useMemo } from 'react';\nconst columns = [{ key: 'a' }];\nexport function P({ n }: { n: number }) { const options = useMemo(() => [{ key: n }], [n]); return <div>{String(columns && options)}</div>; }\n`,
  // F2 Compiler가 켜진 상태의 수동 메모
  'src/pages/bad-no-manual-memo-3.tsx': `import { memo, useCallback, useMemo } from 'react';\nconst A = memo(function A() { return null; });\nexport function P() { const a = useMemo(() => 1, []); const f = useCallback(() => {}, []); return <div onClick={f}>{a}{String(A)}</div>; }\n`,
  'src/pages/ok-no-manual-memo.tsx': `import React, { useCallback, useMemo } from 'react';\n// memo: 표 1,000줄에서 렌더 40ms가 3ms로 줄었다(Profiler)\nconst B = React.memo(function B() { return null; });\nexport function P() {\n  // memo: 측정함\n  const v = useMemo(() => 1, []);\n  const w = /* memo: 측정함 */ useCallback(() => {}, []);\n  return <div onClick={w}>{v}{String(B)}</div>;\n}\n`,
  // A7 Next.js 경계(frontend.framework: next). page.tsx 파일의 기대 수는 EXPECT에 둔다
  'src/components/bad-client-boundary-2.tsx': `'use client';\nimport 'server-only';\nimport { db } from '../server/db';\nexport const C = () => <div>{String(db)}</div>;\n`,
  'src/app/admin/page.tsx': `'use client';\nexport default function Page() { return null; }\n`,
  'src/components/ok-client-boundary.tsx': `import 'server-only';\nimport { db } from '../server/db';\nexport const C = () => <div>{String(db)}</div>;\n`,
  'src/app/ok-client-boundary/page.tsx': `import { C } from '../../components/ok-client-boundary';\nexport default function Page() { return <C />; }\n`,
  // S10, X4, X10 토큰 밖 클래스(토큰 파일: src/styles/tokens.css)
  'src/styles/tokens.css': `@theme {\n  --color-primary: #175cd3;\n  --color-primary-soft: #e8f0fc;\n  --color-ink: #1b2430;\n  --color-line: #d8e0e8;\n  --text-title: 1.125rem;\n  --radius-card: 0.5rem;\n  --shadow-float: 0 4px 16px rgb(16 24 40 / 0.12);\n}\n`,
  'src/pages/bad-no-off-token-class-6.tsx': `export const P = () => <div className="bg-blue-500 text-gray-500/50 rounded-2xl shadow-lg text-brandy p-5" />;\n`,
  'src/pages/ok-no-off-token-class.tsx': `export const P = () => <div className="bg-primary text-ink text-title text-sm rounded-card rounded-full rounded-lg shadow-float shadow-sm border border-l border-2 border-line text-left bg-white bg-transparent ring-2 outline-none p-4 gap-2 -m-2 bg-[var(--x)] hover:bg-primary/80 hover:bg-primary-soft text-shadow-sm text-shadow-none" />;\n`,
  'src/components/common/Popover.tsx': `export const Popover = () => <div className="shadow-lg bg-primary" />;\n`,
  // S11, X1, X2, X5, X7, X8, X9 slop 클래스와 이모지
  'src/pages/bad-no-slop-pattern-12.tsx': `export const P = () => <div><h1 className="bg-gradient-to-r from-primary to-ink bg-clip-text text-transparent">A</h1><div className="backdrop-blur-md" /><div className="border-l-4" /><span className="uppercase tracking-wider" /><div className="hover:scale-105 transition-all" /><div className="animate-pulse" /><p>완료 ✅</p><img alt={'🚀 시작'} /><div style={{ backgroundImage: 'linear-gradient(red, blue)', backdropFilter: 'blur(4px)' }} /></div>;\n`,
  'src/pages/ok-no-slop-pattern.tsx': `export const P = () => <div><p className="bg-primary text-ink border-l border-l-2 uppercase tracking-tight hover:bg-primary-soft transition-colors">사용 © 2026 → 다음 ▶ 재생 ⚙ 설정 ✔ 완료 ✓ ★ ☆</p><div style={{ background: 'var(--color-surface)' }} /></div>;\n`,
  // W3, X12~X14 slop 문구
  'src/pages/bad-no-slop-copy-4.tsx': `declare const toast: any;\nexport const P = () => <div><p>성공적으로 저장되었습니다</p><input placeholder="Lorem ipsum" /><button onClick={() => toast.success('저장했어요!')}>저장</button><p>{'환영합니다'}</p></div>;\n`,
  'src/pages/bad-no-slop-copy-2.tsx': `export const P = () => <div><h1>처음 오셨군요</h1><p>첫 도서를 등록해 보세요.</p></div>;
`,
  'src/pages/ok-no-slop-copy.tsx': `const internal = '성공적으로';\nexport const P = ({ count }: { count: number }) => <div><p>저장했습니다.</p><input placeholder="제목, 지은이" className="welcome-box" /><p>{count}건</p><span data-x={internal} /></div>;\n`,
  // X12 플레이스홀더 이미지
  'src/pages/bad-no-placeholder-asset-2.tsx': `export const P = () => <div><img src="https://via.placeholder.com/150" /><img src={\`https://i.pravatar.cc/\${1}\`} /></div>;\n`,
  'src/pages/ok-no-placeholder-asset.tsx': `export const P = () => <img src="/avatars/m001.png" alt="김하늘" />;\n`,
  // 시험 파일은 규칙 밖
  'src/pages/ok-tests.test.tsx': `export const P = () => <div className="max-w-[1280px] border-dashed focus:ring-4" aria-modal="true" />;\n`,
};

// 이름 규칙으로 기대 수를 적을 수 없는 파일(Next의 page.tsx)
const EXPECT = {
  'src/app/admin/page.tsx': { 'client-boundary': 1 },
  'src/features/books/queries.ts': { 'layer-imports': 0 },
  'src/features/books/summary.ts': { 'layer-imports': 0 },
  'src/features/books/useColumns.ts': { 'layer-imports': 1 },
  'src/app/books/page.tsx': { 'no-fetch-in-component': 0, 'layer-imports': 0 },
  'src/app/books/Client.tsx': { 'no-fetch-in-component': 1 },
  'src/features/books/data.ts': { 'layer-imports': 0 },
  'src/lib/hooks.ts': { 'layer-imports': 0 },
  'src/pages/ok-no-fetch-in-component-3.tsx': { 'layer-imports': 0 },};

// Compiler가 꺼지고 Vite인 프로젝트: 수동 메모와 경계 규칙은 조용하고, 설정 규칙은 useMemo도 권한다
const compilerOffFiles = {
  'src/pages/memo.tsx': `import { useMemo } from 'react';\nexport function P() { const columns = [{ key: 'a' }]; const v = useMemo(() => 1, []); return <div>{v}{String(columns)}</div>; }\n`,
  'src/app/admin/page.tsx': `'use client';\nexport default function Page() { return null; }\n`,
  // 토큰 파일이 없으면 기본 팔레트만 잡고 모르는 색 이름은 넘긴다
  'src/pages/palette.tsx': `export const P = () => <div className="bg-blue-500 text-brandy" />;\n`,
};

// 설정에 reactCompiler가 없는 프로젝트: package.json에 babel-plugin-react-compiler가 있으면 켜진 것, 없으면 꺼진 것으로 본다
const memoFile = `import { useMemo } from 'react';\nexport function P() { const v = useMemo(() => 1, []); return <div>{v}</div>; }\n`;
const detectOffFiles = { 'package.json': JSON.stringify({ dependencies: { react: '19' } }), 'src/pages/memo.tsx': memoFile };
const detectOnFiles = { 'package.json': JSON.stringify({ devDependencies: { 'babel-plugin-react-compiler': '1' } }), 'src/pages/memo.tsx': memoFile };

const dirs = [];
// 파일을 임시 폴더에 쓰고 실제 oxlint로 돌려 진단 목록을 돌려준다
function runLint(fileMap, config) {
  const dir = mkdtempSync(join(tmpdir(), 'design-lint-'));
  dirs.push(dir);
  for (const [path, body] of Object.entries(fileMap)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), body);
  }
  writeFileSync(join(dir, 'harness.config.json'), JSON.stringify(config));
  writeFileSync(join(dir, '.oxlintrc.json'), JSON.stringify({ plugins: [], jsPlugins: [plugin], rules: Object.fromEntries(RULES.map((r) => [`design/${r}`, 'error'])) }));
  const r = spawnSync(process.execPath, [oxlint, '-c', '.oxlintrc.json', '-f', 'json', 'src'], { cwd: dir, encoding: 'utf8' });
  if (!r.stdout) throw new Error(`oxlint가 결과를 내지 않았다: ${r.stderr}`);
  return JSON.parse(r.stdout).diagnostics.map((d) => ({ file: d.filename.replaceAll('\\', '/'), rule: d.code.replace(/^design\(|\)$/g, ''), message: d.message }));
}

let diagnostics;
let offDiagnostics;
let detectOff;
let detectOn;
before(() => {
  diagnostics = runLint(files, harnessConfig);
  offDiagnostics = runLint(compilerOffFiles, { frontend: { framework: 'vite', reactCompiler: false } });
  detectOff = runLint(detectOffFiles, {});
  detectOn = runLint(detectOnFiles, {});});
after(() => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
});

const hits = (file) => diagnostics.filter((d) => d.file === file);

for (const rule of RULES) {
  test(`${rule}: 어긴 줄만 잡는다`, () => {
    const bad = Object.keys(files).filter((f) => f.includes(`/bad-${rule}-`));
    assert.ok(bad.length > 0, '걸리는 예가 있어야 한다');
    for (const f of bad) {
      const want = Number(f.match(/-(\d+)\.[jt]sx?$/)[1]);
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
  assert.deepEqual(hits('src/components/common/Popover.tsx').filter((d) => d.rule === 'no-off-token-class'), [], '큰 그림자 허용 파일');
});

test('이름 규칙 밖 파일의 기대 수', () => {
  for (const [file, want] of Object.entries(EXPECT)) for (const [rule, n] of Object.entries(want)) assert.equal(hits(file).filter((d) => d.rule === rule).length, n, `${file} ${rule}`);
});

test('Compiler가 꺼지고 Vite이면 수동 메모와 경계 규칙은 조용하고, 설정 규칙은 useMemo도 권한다', () => {
  const memo = offDiagnostics.filter((d) => d.rule === 'no-manual-memo');
  const boundary = offDiagnostics.filter((d) => d.rule === 'client-boundary');
  const config = offDiagnostics.filter((d) => d.rule === 'no-render-recreated-config');
  assert.deepEqual(memo, []);
  assert.deepEqual(boundary, []);
  assert.equal(config.length, 1);
  assert.match(config[0].message, /useMemo/);
  const on = diagnostics.find((d) => d.rule === 'no-render-recreated-config');
  assert.doesNotMatch(on.message, /useMemo/, 'Compiler가 켜져 있으면 useMemo를 권하지 않는다');
});

test('토큰 파일이 없으면 기본 팔레트만 잡는다', () => {
  const off = offDiagnostics.filter((d) => d.rule === 'no-off-token-class');
  assert.equal(off.length, 1, JSON.stringify(off));
  assert.match(off[0].message, /bg-blue-500: Tailwind 기본 팔레트/);
});

test('메시지는 규칙 문서의 자리를 가리킨다', () => {
  for (const d of diagnostics) if (d.rule !== 'no-class-combination') assert.match(d.message, /rules\/[a-z-]+\.md [A-Z]\d+/, d.message);
});

test('Compiler 설정이 비면 package.json으로 정하고, 못 찾으면 꺼진 것으로 본다', () => {
  assert.equal(detectOff.filter((d) => d.rule === 'no-manual-memo').length, 0, JSON.stringify(detectOff));
  assert.equal(detectOn.filter((d) => d.rule === 'no-manual-memo').length, 1, JSON.stringify(detectOn));
});

test('랜딩 파일(landing.files): taste-skill과 부딪히는 항목만 풀고, 그라데이션 글자와 이모지, 기본 팔레트는 그대로 잡는다', () => {
  const page = `export const P = () => <section><div className="bg-radial from-ink to-canvas backdrop-blur-sm rounded-3xl shadow-xl hover:-translate-y-0.5 hover:scale-[1.02] transition-all" /><h1 className="bg-gradient-to-r from-primary to-ink bg-clip-text text-transparent">A</h1><p className="text-blue-500">시작 🚀</p></section>;\n`;
  const config = { landing: { files: ['src/app/(marketing)/**'] } };
  const got = runLint({ 'src/app/(marketing)/page.tsx': page, 'src/pages/Dashboard.tsx': page }, config);
  const of = (file, rule) => got.filter((d) => d.file.endsWith(file) && d.rule === rule).map((d) => d.message);
  const landingSlop = of('(marketing)/page.tsx', 'no-slop-pattern');
  assert.ok(landingSlop.some((m) => /그라데이션 글자/.test(m)), '그라데이션 글자는 랜딩에서도 잡는다');
  assert.ok(landingSlop.some((m) => /이모지/.test(m)), '이모지는 랜딩에서도 잡는다');
  assert.ok(!landingSlop.some((m) => /유리 효과|hover에 크기|transition-all/.test(m)), `풀린 항목: ${landingSlop.join('\n')}`);
  const landingToken = of('(marketing)/page.tsx', 'no-off-token-class');
  assert.ok(landingToken.some((m) => /text-blue-500/.test(m)), '기본 팔레트는 랜딩에서도 잡는다');
  assert.ok(!landingToken.some((m) => /rounded-3xl|shadow-xl/.test(m)), `모서리와 그림자는 풀린다: ${landingToken.join('\n')}`);
  // 랜딩이 아닌 화면은 전부 잡는다
  const appSlop = of('Dashboard.tsx', 'no-slop-pattern');
  assert.ok(appSlop.some((m) => /유리 효과/.test(m)) && appSlop.some((m) => /hover에 크기/.test(m)));
  assert.ok(of('Dashboard.tsx', 'no-off-token-class').some((m) => /rounded-3xl/.test(m)));
});
