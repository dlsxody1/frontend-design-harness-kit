// 반응형 점검: 설정 widths의 폭마다 화면을 열어 가로 넘침, 잘린 글, 줄바꿈된 짧은 값, 작은 누를 자리, 같은 줄 카드의 높이 어긋남을 잰다.
// 결과는 <outDir>/responsive-<이름>/responsive.json과 responsive.md. 화면을 누르지 않는다(보조 패널 여닫기 단추만). 로컬 전용이다.
//
//   node design-harness/scripts/responsive-audit.mjs
//   node design-harness/scripts/responsive-audit.mjs --route '^/admin/users$' --width full --width laptop --role admin
//
// 누를 자리 기준(minTouchTarget, 기본 44px)은 WCAG 2.5.5(AAA) 값이다. 마우스 전용 업무 화면이면 팀이 기준을 정하고 설정에서 바꾼다.
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { chromium } from '@playwright/test';
import { applyPersona, contextOptions, ensureServer, fail, loadConfig, measureOverflow, resolveRoutes, rolesFor, setSidePanel, stamp, stopServers, urlFor, widthsFrom, settle, settleFor } from './lib/harness.mjs';

const { values } = parseArgs({
  options: {
    route: { type: 'string' },
    role: { type: 'string' },
    width: { type: 'string', multiple: true },
    name: { type: 'string' },
    config: { type: 'string' },
  },
});
const config = loadConfig(values.config);
const sel = config.selectors ?? {};
const widths = widthsFrom(config, values.width);
const { routes, skipped } = resolveRoutes(config, values.route);
if (routes.length === 0) fail('잴 화면이 없습니다. 설정 routes와 --route를 보세요.');
const outDir = resolve(config.project?.outDir ?? '.design-review', `responsive-${values.name ?? stamp()}`);

// 브라우저 안: 작은 누를 자리와 같은 줄 카드
function measureLayout({ minTarget, card, devTool }) {
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    return r.width > 1 && r.height > 1 && cs.visibility !== 'hidden' && cs.display !== 'none';
  };
  const label = (el) => (el.getAttribute('aria-label') || el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 40);
  const smallTargets = [];
  for (const el of document.querySelectorAll('button,a[href],input:not([type=hidden]),select,textarea,[role=button],[role=checkbox],[role=tab],[role=menuitem],[role=option]')) {
    if (!visible(el) || (devTool && el.closest(devTool))) continue;
    // 글 안의 링크는 WCAG 예외(inline)다
    if (el.tagName === 'A' && getComputedStyle(el).display === 'inline') continue;
    const r = el.getBoundingClientRect();
    if (r.width < minTarget || r.height < minTarget) smallTargets.push({ tag: el.tagName.toLowerCase(), label: label(el), width: Math.round(r.width), height: Math.round(r.height) });
  }
  const misaligned = [];
  if (card) {
    // 같은 부모 안에서 top이 같은 카드끼리 한 줄로 본다
    const rows = new Map();
    const parentIds = new Map();
    for (const el of document.querySelectorAll(card)) {
      if (!visible(el)) continue;
      const r = el.getBoundingClientRect();
      if (!parentIds.has(el.parentElement)) parentIds.set(el.parentElement, parentIds.size);
      const key = `${parentIds.get(el.parentElement)}:${Math.round(r.top)}`;
      if (!rows.has(key)) rows.set(key, []);
      rows.get(key).push({ label: label(el), top: Math.round(r.top), height: Math.round(r.height) });
    }
    for (const cards of rows.values()) {
      if (cards.length < 2) continue;
      const hs = new Set(cards.map((c) => c.height));
      if (hs.size > 1) misaligned.push(cards);
    }
  }
  return { smallTargets, misaligned };
}

// 브라우저 안(터치 폭만): 가로로 넘치는 표(R4)와 16px 미만 입력 칸(R7)
function measureMobile({ devTool }) {
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    return r.width > 1 && r.height > 1 && cs.visibility !== 'hidden' && cs.display !== 'none';
  };
  const label = (el) => (el.getAttribute('aria-label') || el.getAttribute('name') || el.getAttribute('placeholder') || el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 40);
  const wideTables = [];
  for (const el of document.querySelectorAll('table,[role=table],[role=grid],[role=treegrid]')) {
    if (!visible(el) || (devTool && el.closest(devTool))) continue;
    // 표가 넘치거나, 표를 감싼 스크롤 상자가 가로로 넘친다
    let box = el;
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
      if (/(auto|scroll)/.test(getComputedStyle(p).overflowX)) {
        box = p;
        break;
      }
    }
    if (box.scrollWidth > box.clientWidth + 1) wideTables.push({ label: label(el.querySelector('th,[role=columnheader]') ?? el), scrollWidth: box.scrollWidth, clientWidth: box.clientWidth });
  }
  const smallInputFont = [];
  for (const el of document.querySelectorAll('input:not([type=hidden]):not([type=checkbox]):not([type=radio]),select,textarea,[contenteditable=true]')) {
    if (!visible(el) || (devTool && el.closest(devTool))) continue;
    const size = parseFloat(getComputedStyle(el).fontSize);
    if (size < 16) smallInputFont.push({ tag: el.tagName.toLowerCase(), label: label(el), fontSize: size });
  }
  return { wideTables, smallInputFont };
}

const all = { startedAt: new Date().toISOString(), base: config.devServer.baseUrl, minTouchTarget: config.minTouchTarget ?? 44, results: [], skipped };
await ensureServer(config.devServer, '개발 서버');
let browser;
try {
  browser = await chromium.launch();
  await mkdir(outDir, { recursive: true });
  for (const route of routes) {
    const role = values.role ?? rolesFor(config, route)[0];
    for (const w of widths) {
      const context = await browser.newContext(contextOptions(config, w));
      await applyPersona(config, context, role);
      const page = await context.newPage();
      const url = urlFor(config, route.url, role);
      const item = { role, path: route.path, width: w.name, viewport: `${w.width}x${w.height}`, touch: Boolean(w.touch) };
      try {
        await page.goto(url, { waitUntil: 'load' });
        await settle(page);
        item.sidePanel = await setSidePanel(config, page, w.sidePanel);
        await settle(page, settleFor(config, null));
        await page.evaluate(() => document.fonts?.ready);
        item.overflow = await page.evaluate(measureOverflow, { shortValue: sel.shortValue, shortValuePattern: config.dateFormat?.shortValuePattern });
        Object.assign(item, await page.evaluate(measureLayout, { minTarget: all.minTouchTarget, card: sel.card, devTool: sel.devTool }));
        if (w.touch) Object.assign(item, await page.evaluate(measureMobile, { devTool: sel.devTool }));
      } catch (e) {
        item.error = e.message.split('\n')[0];
      }
      all.results.push(item);
      const o = item.overflow;
      console.log(route.path, w.name, item.error ?? `page=${o.page.overflows} clipped=${o.clipped.length} ellipsisInScroll=${o.ellipsisInScroll.length} wrappedShort=${o.wrappedShort.length} small=${item.smallTargets.length} cards=${item.misaligned.length}${w.touch ? ` wideTables=${item.wideTables.length} smallInputFont=${item.smallInputFont.length}` : ''}`);
      await context.close();
    }
  }
} finally {
  await browser?.close();
  stopServers();
}

const L = ['# 반응형 점검 결과', '', `- 기준 주소: ${all.base}, 실행 ${all.startedAt}, 누를 자리 기준 ${all.minTouchTarget}px`, '- 실패로 보는 것: 문서 가로 넘침, 잘린 글, 가로 스크롤 안 말줄임, 줄바꿈된 짧은 값, 같은 줄 카드 높이 어긋남. 작은 누를 자리는 팀 기준에 따라 판단한다.', ''];
L.push('| 역할 | 화면 | 폭 | 보조 패널 | 문서 넘침 | 잘림 | 스크롤 안 말줄임 | 짧은 값 줄바꿈 | 카드 어긋남 | 작은 누를 자리 |', '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |');
for (const r of all.results) {
  if (r.error) L.push(`| ${r.role ?? '-'} | ${r.path} | ${r.width} | | 오류: ${r.error} | | | | | |`);
  else L.push(`| ${r.role ?? '-'} | ${r.path} | ${r.width} | ${r.sidePanel} | ${r.overflow.page.overflows ? '있음' : '없음'} | ${r.overflow.clipped.length} | ${r.overflow.ellipsisInScroll.length} | ${r.overflow.wrappedShort.length} | ${r.misaligned.length} | ${r.smallTargets.length} |`);
}
const touched = all.results.filter((r) => r.touch && !r.error);
if (touched.length) {
  L.push('', '## 터치 폭의 모바일 구조 (rules/mobile.md)', '', '터치 에뮬레이션(hasTouch, isMobile)으로 연 폭이다. 가로로 넘치는 표는 구조 바꿈 표의 예외(R4)가 아니면 카드로 바꾼다. 16px 미만 입력 칸은 iOS에서 포커스할 때 화면을 확대한다(R7).', '');
  L.push('| 역할 | 화면 | 폭 | 가로로 넘치는 표 | 16px 미만 입력 칸 |', '| --- | --- | --- | --- | --- |');
  for (const r of touched) L.push(`| ${r.role ?? '-'} | ${r.path} | ${r.width} | ${r.wideTables.length} | ${r.smallInputFont.length} |`);
}
if (skipped.length) L.push('', '## 열지 않은 경로', '', ...skipped.map((s) => `- ${s.path}: ${s.reason}`));
L.push('', '요소별 내용은 responsive.json에 있다. 보조 패널 칸이 no-toggle이면 설정 sidePanel이 비어 있거나 단추를 찾지 못해 패널을 연 폭을 재지 못한 것이다.');
await writeFile(join(outDir, 'responsive.json'), JSON.stringify(all, null, 2));
await writeFile(join(outDir, 'responsive.md'), L.join('\n') + '\n');
console.log(`결과: ${outDir}`);
