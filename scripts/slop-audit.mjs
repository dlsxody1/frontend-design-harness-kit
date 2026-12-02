// 디자인 안티패턴 측정(rules/anti-patterns.md): 화면마다 계산된 스타일로 AI가 만든 티가 나는 모양을 잰다.
// 린트는 클래스 문자열만 본다. 이 스크립트는 CSS 파일, 변수에 담은 클래스, 라이브러리 기본 스타일까지 실제 화면에서 잡는다.
// 결과는 <outDir>/slop-<이름>/slop.json과 slop.md. 화면을 누르지 않는다(보조 패널 여닫기 단추만). 로컬 전용이다.
//
//   node design-harness/scripts/slop-audit.mjs
//   node design-harness/scripts/slop-audit.mjs --route '^/books$' --width wide --states empty,long
//
// 인자
//   --route <정규식>  잴 화면 경로(설정 routes에서 거른다)
//   --width <이름>    설정 widths의 이름(여러 번). 기본은 설정 shotWidths
//   --role <역할>     목 계정 역할. 기본은 그 경로의 첫 역할
//   --states <목록>   데이터 상태 시나리오(all 또는 empty,error). 주소에 states.param을 붙인다(rules/testing.md T4)
//   --name <이름>     결과 폴더 이름. 기본은 시각
//   --config <파일>   설정 파일. 기본 harness.config.json
// 기준값은 설정 slop.*(harness.config.example.json). 실패가 하나라도 있으면 끝 상태 1로 끝난다.
import { existsSync, readFileSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { chromium } from '@playwright/test';
import { applyPersona, prepareRoute, contextOptions, ensureServer, fail, loadConfig, resolveRoutes, rolesFor, setSidePanel, stamp, statesFrom, stopServers, widthsFrom, withState, settle, settleFor } from './lib/harness.mjs';
import { colorTokenNames, judgeSlop, LANDING_RELAX, measureSlop, SLOP_DEFAULTS } from './lib/slop.mjs';

const { values } = parseArgs({
  options: {
    route: { type: 'string' },
    role: { type: 'string' },
    width: { type: 'string', multiple: true },
    states: { type: 'string' },
    name: { type: 'string' },
    config: { type: 'string' },
  },
});
const config = loadConfig(values.config);
const sel = config.selectors ?? {};
const options = { ...SLOP_DEFAULTS, ...(config.slop ?? {}) };
const widths = widthsFrom(config, values.width ?? config.shotWidths);
const states = statesFrom(config, values.states);
const { routes, skipped } = resolveRoutes(config, values.route);
if (routes.length === 0) fail('잴 화면이 없습니다. 설정 routes와 --route를 보세요.');
const outDir = resolve(config.project?.outDir ?? '.design-review', `slop-${values.name ?? stamp()}`);

const tokensFile = config.tokens?.file ? resolve(config.tokens.file) : null;
// 사용자가 고른 색(디자인 상담에서 고른 팔레트 design.palette.roles, 직접 정한 slop.allowColors)은 토큰 파일에 아직 없어도 토큰 밖 색으로 세지 않는다.
// 고른 크림 바탕을 "토큰 밖 색"으로 잡아 예외를 손으로 등록하던 일을 막는다
const chosenColors = [...Object.values(config.design?.palette?.roles ?? {}), ...(options.allowColors ?? [])].filter((c) => typeof c === 'string');
const tokenNames = options.colors === 'tokens' ? [...(tokensFile && existsSync(tokensFile) ? colorTokenNames(readFileSync(tokensFile, 'utf8')) : []), ...chosenColors] : [];
// 떠 있는 창, 덮는 창, 개발 도구는 그림자와 카드 판정에서 뺀다(그림자가 맞는 자리다)
const exclude = [sel.floating, sel.dialog, sel.devTool].filter(Boolean).join(',');

// 랜딩 경로(설정 landing.routes, 정규식)는 taste-skill과 부딪히는 항목을 참고로 돌린다(rules/anti-patterns.md "랜딩 예외")
const landingRes = (config.landing?.routes ?? []).map((r) => new RegExp(r));
const isLanding = (path) => landingRes.some((re) => re.test(path));

const all = { startedAt: new Date().toISOString(), base: config.devServer.baseUrl, options, tokenNames: tokenNames.length, results: [], skipped };
await ensureServer(config.devServer, '개발 서버');
let browser;
try {
  browser = await chromium.launch();
  await mkdir(outDir, { recursive: true });
  for (const route of routes) {
    const role = values.role ?? rolesFor(config, route)[0];
    for (const state of states) {
      for (const w of widths) {
        const context = await browser.newContext(contextOptions(config, w));
        await applyPersona(config, context, role);
        const page = await context.newPage();
        const item = { role, path: route.path, state, width: w.name, landing: isLanding(route.path) };
        try {
          await page.goto(withState(config, await prepareRoute(config, page, route, role), state), { waitUntil: 'load' });
          await settle(page);
          await setSidePanel(config, page, w.sidePanel);
          await settle(page, settleFor(config, state));
          await page.evaluate(() => document.fonts?.ready);
          item.metrics = await page.evaluate(measureSlop, { tokenNames, exclude, accentBorderPx: options.accentBorderPx, primaryButton: config.selectors?.primaryButton ?? '' });
          Object.assign(item, judgeSlop(item.metrics, item.landing ? { ...options, relax: [...(options.relax ?? []), ...LANDING_RELAX] } : options));
        } catch (e) {
          item.error = e.message.split('\n')[0];
        }
        all.results.push(item);
        console.log(route.path, state ?? '-', w.name, item.error ?? (item.fails.length ? `실패 ${item.fails.map((f) => `${f.id} ${f.key}=${f.value}`).join(', ')}` : '실패 없음'));
        await context.close();
      }
    }
  }
} finally {
  await browser?.close();
  stopServers();
}

const failed = all.results.filter((r) => r.error || r.fails?.length);
const L = ['# 디자인 안티패턴 측정 결과', '', `- 기준 주소: ${all.base}, 실행 ${all.startedAt}, 색 토큰 ${all.tokenNames}개`, `- 기준: 글자 크기 ${options.maxFontSizes}, 굵기 ${options.maxFontWeights}, 모서리 ${options.maxRadii}, 그림자 ${options.maxShadowed}, 카드 깊이 ${options.maxCardDepth}, 색 막대 ${options.accentBorderPx}px, 아이콘 이름표 비율 ${options.maxIconLabelRatio}, 가운데 정렬 ${options.maxCenteredBlocks}. 그라데이션, 유리 효과, 이모지, 대문자 머리말, hover 변형, 토큰 밖 색은 하나라도 실패.${landingRes.length ? ` (랜딩) 경로는 바탕 그라데이션, 유리 효과, 카드 깊이, 모서리, 그림자, hover 들림을 참고로만 본다(taste-skill 규칙).` : ''}`, ''];
L.push('| 역할 | 화면 | 상태 | 폭 | 실패 | 글자 크기 | 굵기 | 모서리 | 그림자 | 카드 깊이 | 토큰 밖 색 |', '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |');
for (const r of all.results) {
  if (r.error) L.push(`| ${r.role ?? '-'} | ${r.path} | ${r.state ?? '-'} | ${r.width} | 오류: ${r.error} | | | | | | |`);
  else {
    const x = r.metrics;
    L.push(`| ${r.role ?? '-'} | ${r.path}${r.landing ? ' (랜딩)' : ''} | ${r.state ?? '-'} | ${r.width} | ${r.fails.map((f) => f.id).join(', ') || '없음'} | ${x.fontSizes.count} | ${x.fontWeights.count} | ${x.radii.count} | ${x.shadowed.count} | ${x.cardDepth.count} | ${x.offTokenColors.count} |`);
  }
}
for (const r of failed.filter((x) => !x.error)) {
  L.push('', `## ${r.path} ${r.state ?? ''} ${r.width}`.replace(/\s+/g, ' ').trim(), '');
  for (const f of r.fails) {
    L.push(`- ${f.id} ${f.what}: ${f.value} (기준 ${f.max})`);
    for (const e of f.examples ?? []) L.push(`  - ${e}`);
  }
  for (const wn of r.warns ?? []) L.push(`- 참고 ${wn.id} ${wn.what}: ${wn.value}`);
}
if (skipped.length) L.push('', '## 열지 않은 경로', '', ...skipped.map((s) => `- ${s.path}: ${s.reason}`));
L.push('', '대신 쓸 것은 rules/anti-patterns.md 대체표에 있다. 팀이 일부러 쓰기로 한 항목은 설정 slop에서 기준을 바꾸고 그 번호에 팀 합의 줄을 남긴다. 요소별 내용은 slop.json에 있다.');
await writeFile(join(outDir, 'slop.json'), JSON.stringify(all, null, 2));
await writeFile(join(outDir, 'slop.md'), L.join('\n') + '\n');
console.log(`결과: ${outDir}`);
process.exit(failed.length ? 1 : 0);
