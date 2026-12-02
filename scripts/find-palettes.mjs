// 디자인 상담의 색 차례: 추천 팔레트 후보를 받아 역할(바탕, 면, 글자, 주색, 선)을 붙이고 대비를 맞춰 견본 페이지로 보인다.
// Color Hunt(https://colorhunt.co)의 공개 태그 페이지를 브라우저로 한 번 열어 팔레트를 읽는다(페이지가 스크립트로 목록을 그린다).
// 사용자가 가진 색(브랜드 색)이나 팔레트 코드도 같은 방식으로 본다.
//
//   node design-harness/scripts/find-palettes.mjs --tag warm --limit 6
//   node design-harness/scripts/find-palettes.mjs --colors "#0b3d91,#f2a541,#f7f4ea,#1d1d1f"    사용자가 준 색
//   node design-harness/scripts/find-palettes.mjs --colors "#0b3d91,#f2a541,#f7f4ea" --primary "#0b3d91"  브랜드 주색을 정해 둔다
//   node design-harness/scripts/find-palettes.mjs --code fbebdaf8bed7c092ad92745b --mode dark
//
// 결과: <outDir>/palettes-<이름>/palettes.html(견본과 대비), variants.json(design-compare에 그대로 넣는 화면 비교 변형), palettes.json
// 이용 조건(2026-12-02 확인): robots.txt는 /c/*, /create, /likes, /blog, /tab만 막는다. 이용 약관에 수집이나 복제 금지 조항은 없다.
// 한 번에 태그 페이지 하나만 연다. 저장소에는 팔레트 링크와 고른 색 값만 남긴다.
import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { assignRoles, DEFAULT_ROLE_NAMES, hexOk, normHex, rolesToCss, splitCode } from './lib/palette.mjs';
import { loadConfig, stamp } from './lib/harness.mjs';

const { values } = parseArgs({
  options: {
    tag: { type: 'string' },
    limit: { type: 'string', default: '6' },
    colors: { type: 'string', multiple: true, default: [] },
    code: { type: 'string', multiple: true, default: [] },
    mode: { type: 'string', default: 'light' },
    primary: { type: 'string' },
    name: { type: 'string' },
    base: { type: 'string', default: 'https://colorhunt.co' },
    config: { type: 'string' },
    json: { type: 'boolean', default: false },
  },
});
const die = (m) => {
  console.error(m);
  process.exit(2);
};
const limit = Number(values.limit);
if (!Number.isInteger(limit) || limit < 1 || limit > 20) die('--limit은 1~20 사이의 정수입니다.');
if (!['light', 'dark'].includes(values.mode)) die('--mode는 light 또는 dark입니다.');
if (values.primary && !hexOk(values.primary)) die('--primary는 #rrggbb 색입니다(브랜드 주색).');
if (values.tag && !/^[a-z-]+$/.test(values.tag)) die('--tag는 Color Hunt 태그 이름(영어 소문자)입니다. 예: warm, pastel, navy, earth');
if (!values.tag && values.colors.length === 0 && values.code.length === 0) die('--tag, --colors, --code 가운데 하나를 주세요.');

const config = existsSync(resolve(values.config ?? process.env.HARNESS_CONFIG ?? 'harness.config.json')) ? loadConfig(values.config) : {};
const roleNames = { ...DEFAULT_ROLE_NAMES, ...(config.design?.colorRoles ?? {}) };
const outDir = resolve(config.project?.outDir ?? '.design-review', `palettes-${values.name ?? values.tag ?? stamp()}`);

const sources = [];
for (const c of values.colors) {
  const list = c.split(/[\s,]+/).filter(Boolean);
  if (list.length < 2 || !list.every(hexOk)) die(`--colors에는 #rrggbb 색을 둘 이상 쉼표로 줍니다: ${c}`);
  sources.push({ from: '사용자가 준 색', colors: list.map(normHex) });
}
for (const code of values.code) {
  const colors = splitCode(code);
  if (!colors) die(`--code는 24자리 hex입니다(Color Hunt 팔레트 주소의 끝): ${code}`);
  sources.push({ from: 'Color Hunt', url: `${values.base}/palette/${code.toLowerCase()}`, colors });
}

// Color Hunt 태그 페이지를 브라우저로 열어 목록을 읽는다
if (values.tag) {
  const { chromium } = await import('@playwright/test');
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ userAgent: 'design-harness-palette-finder' });
    await page.goto(`${values.base}/palettes/${values.tag}`, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForSelector('.feed .item[data-code]', { timeout: 15000 }).catch(() => {});
    const items = await page.evaluate(() => [...document.querySelectorAll('.feed .item[data-code]')].map((e) => ({ code: e.getAttribute('data-code'), likes: Number((e.querySelector('.like, .button')?.textContent ?? '').replace(/[^\d]/g, '')) || null })));
    const seen = new Set();
    for (const it of items) {
      const colors = splitCode(it.code ?? '');
      if (!colors || seen.has(it.code)) continue;
      seen.add(it.code);
      sources.push({ from: `Color Hunt ${values.tag}`, url: `${values.base}/palette/${it.code.toLowerCase()}`, likes: it.likes, colors });
      if (sources.filter((s) => s.from.startsWith('Color Hunt ')).length >= limit) break;
    }
    if (!items.length) console.error(`${values.base}/palettes/${values.tag}에서 팔레트를 찾지 못했습니다. 태그 이름을 확인하거나 사이트 구조가 바뀌었는지 봅니다.`);
  } finally {
    await browser.close();
  }
}
if (sources.length === 0) die('볼 팔레트가 없습니다.');

const results = sources.map((s, i) => ({ id: i + 1, ...s, ...assignRoles(s.colors, { mode: values.mode, primary: s.from === '사용자가 준 색' ? values.primary : null }) }));
const variants = [{ name: '지금 모양', note: '토큰 그대로', css: '' }, ...results.map((r) => ({ name: `팔레트 ${r.id}`, note: `${r.from}${r.adjusted.length ? `, 대비 맞춰 ${r.adjusted.length}색 조정` : ''}`, css: rolesToCss(r.roles, roleNames) }))];

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const ROLE_LABEL = { canvas: '바탕', surface: '면', ink: '글자', line: '선', primary: '주색', onPrimary: '주색 위 글자', primarySoft: '주색 옅은 바탕', accent: '보조색' };
const card = (r) => {
  const R = r.roles;
  const sw = (hex, label) => `<div class="sw"><i style="background:${hex}"></i><span>${esc(label)}<br><code>${hex}</code></span></div>`;
  return `<section class="pal"><h2>팔레트 ${r.id} <small>${esc(r.from)}${r.likes ? `, 좋아요 ${r.likes}` : ''}${r.url ? `, <a href="${esc(r.url)}">원본</a>` : ''}</small></h2>
<div class="src">${r.source.map((h) => `<i style="background:${h}" title="${h}"></i>`).join('')}</div>
<div class="roles">${Object.entries(R).map(([k, v]) => sw(v, ROLE_LABEL[k] ?? k)).join('')}</div>
<div class="demo" style="background:${R.canvas};color:${R.ink}"><div class="panel" style="background:${R.surface};border:1px solid ${R.line}"><b>이번 주 예약 12건</b><p>오늘 확인할 예약이 3건 있습니다.</p><span class="row" style="background:${R.primarySoft}">선택한 줄</span><button style="background:${R.primary};color:${R.onPrimary};border:1px solid ${R.primary}">예약 확인</button> <button style="background:${R.surface};color:${R.ink};border:1px solid ${R.line}">취소</button></div></div>
<ul class="checks">${r.checks.map((c) => `<li class="${c.ok ? 'ok' : 'bad'}">${esc(c.what)}: ${c.ratio}:1 (기준 ${c.min}:1) ${c.ok ? '통과' : '미달'}</li>`).join('')}</ul>
${r.adjusted.length ? `<ul class="adj">${r.adjusted.map((a) => `<li>${esc(ROLE_LABEL[a.role] ?? a.role)}: <code>${a.from}</code> → <code>${a.to}</code> ${esc(a.why)}</li>`).join('')}</ul>` : '<p class="adj">원래 색 그대로 대비 기준을 넘는다</p>'}
<details><summary>토큰 CSS</summary><pre>${esc(rolesToCss(R, roleNames))}</pre></details></section>`;
};
const html = `<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>추천 팔레트</title>
<style>body{margin:0;padding:16px;font:14px/1.5 system-ui,sans-serif;background:#f4f5f7;color:#1d1f23}h1{font-size:18px;margin:0 0 4px}.pal{background:#fff;border:1px solid #d8dde3;border-radius:6px;padding:12px;margin:16px 0}h2{font-size:15px;margin:0 0 8px}h2 small{font-weight:400;color:#4a5260}.src{display:flex;height:28px;border-radius:4px;overflow:hidden;width:240px;margin-bottom:8px}.src i{flex:1}.roles{display:grid;grid-template-columns:repeat(auto-fill,minmax(130px,1fr));gap:8px}.sw{display:flex;gap:6px;align-items:center}.sw i{width:28px;height:28px;border-radius:4px;border:1px solid #d8dde3;flex:none}.sw span{font-size:12px}.demo{padding:16px;margin:12px 0;border-radius:4px}.panel{padding:12px;border-radius:6px;max-width:420px}.panel p{margin:4px 0 8px}.row{display:block;padding:4px 8px;margin-bottom:8px;border-radius:4px}button{font:inherit;padding:6px 12px;border-radius:6px}.checks{margin:0;padding-left:18px}.checks .bad{color:#a3261b}.adj{color:#4a5260;font-size:13px}pre{background:#f4f5f7;padding:8px;overflow:auto}</style>
<h1>추천 팔레트 (${values.mode === 'dark' ? '어두운 바탕' : '밝은 바탕'})</h1><p>원본 4색에 역할을 붙이고, 대비 기준(본문 4.5:1, 테두리와 큰 글자 3:1)을 못 넘는 색은 팔레트의 글자색이나 흰색 쪽으로 조금씩 섞어 맞췄다. 실제 화면에 입혀 보려면 variants.json을 design-compare에 넣는다.</p>
${results.map(card).join('\n')}</html>`;

await mkdir(outDir, { recursive: true });
await writeFile(join(outDir, 'palettes.html'), html);
await writeFile(join(outDir, 'variants.json'), JSON.stringify(variants, null, 2));
await writeFile(join(outDir, 'palettes.json'), JSON.stringify({ createdAt: new Date().toISOString(), mode: values.mode, roleNames, results }, null, 2));
if (values.json) console.log(JSON.stringify(results, null, 2));
else {
  for (const r of results) console.log(`팔레트 ${r.id} ${r.source.join(' ')} → 바탕 ${r.roles.canvas}, 글자 ${r.roles.ink}, 주색 ${r.roles.primary}${r.adjusted.length ? ` (조정 ${r.adjusted.length})` : ''}${r.checks.every((c) => c.ok) ? '' : ' 대비 미달 있음'}${r.url ? ` ${r.url}` : ''}`);
  console.log(`견본: ${join(outDir, 'palettes.html')}`);
  console.log(`화면 비교: node design-harness/scripts/design-compare.mjs --route <경로> --variants ${join(outDir, 'variants.json')}`);
}
