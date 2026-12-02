// 디자인 상담(skills/design-consult)의 비교 화면. 같은 화면을 변형마다 CSS를 덧씌워 찍고 한 페이지에 나란히 놓는다.
// 말로 고르기 어려운 항목(모서리, 깊이, 밀도, 색)을 사용자가 눈으로 비교해 고르게 한다. 프로젝트 파일은 고치지 않는다.
//
//   node design-harness/scripts/design-compare.mjs --route /books --variants .design-review/corners.json --name corners
//   node design-harness/scripts/design-compare.mjs --route / --variants v.json --width wide --width phone
//
// 변형 JSON: [{ "name": "작은 모서리", "note": "정돈되고 단단한 인상", "css": ":root { --radius-md: 4px; }" }, ...]
//   css는 화면에 덧씌울 스타일이다. 토큰 변수를 덮어쓰는 것이 기본이고, 선택자 규칙도 된다. 첫 변형을 지금 모양(빈 css)으로 두면 비교가 쉽다.
// 결과: <outDir>/compare-<이름>/compare.html(나란히 보기), 변형과 폭마다 png, manifest.json
import { existsSync, readFileSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { chromium } from '@playwright/test';
import { applyPersona, prepareRoute, findRoute, contextOptions, ensureServer, fail, fileSafe, loadConfig, rolesFor, settle, stamp, stopServers, widthsFrom } from './lib/harness.mjs';

const { values } = parseArgs({
  options: {
    route: { type: 'string' },
    variants: { type: 'string' },
    width: { type: 'string', multiple: true },
    role: { type: 'string' },
    name: { type: 'string' },
    config: { type: 'string' },
  },
});
if (!values.route?.startsWith('/')) fail('비교할 화면 경로를 /로 시작하게 주세요: --route /books\nGit Bash에서는 MSYS_NO_PATHCONV=1을 앞에 붙여 실행하세요.');
if (!values.variants || !existsSync(resolve(values.variants))) fail('변형 JSON 파일을 주세요: --variants <파일>');
let variants;
try {
  variants = JSON.parse(readFileSync(resolve(values.variants), 'utf8'));
} catch (e) {
  fail(`변형 JSON을 읽지 못했습니다: ${e.message}`);
}
if (!Array.isArray(variants) || variants.length < 2) fail('변형은 두 개 이상이어야 비교할 수 있습니다.');
for (const v of variants) if (!v?.name || typeof v.css !== 'string') fail('변형마다 name과 css(문자열, 지금 모양이면 빈 문자열)가 있어야 합니다.');

const config = loadConfig(values.config);
const widths = widthsFrom(config, values.width ?? [config.shotWidths?.[0] ?? 'wide']);
const outDir = resolve(config.project?.outDir ?? '.design-review', `compare-${values.name ?? stamp()}`);
const role = values.role ?? rolesFor(config, { path: values.route, roles: [] })[0];
const shots = [];

await ensureServer(config.devServer, '개발 서버');
let browser;
try {
  browser = await chromium.launch();
  await mkdir(outDir, { recursive: true });
  for (const w of widths) {
    for (const [i, v] of variants.entries()) {
      const context = await browser.newContext(contextOptions(config, w));
      await applyPersona(config, context, role);
      const page = await context.newPage();
      const file = `${String(i + 1).padStart(2, '0')}-${fileSafe(v.name)}-${w.name}.png`;
      try {
        await page.goto(await prepareRoute(config, page, findRoute(config, values.route), role), { waitUntil: 'load' });
        await settle(page);
        if (v.css) await page.addStyleTag({ content: v.css });
        await page.evaluate(() => document.fonts?.ready);
        await page.waitForTimeout(150);
        await page.screenshot({ path: join(outDir, file), fullPage: false });
        shots.push({ variant: v.name, note: v.note ?? '', width: w.name, file });
      } catch (e) {
        shots.push({ variant: v.name, note: v.note ?? '', width: w.name, error: e.message.split('\n')[0] });
      } finally {
        await context.close();
      }
    }
  }
} finally {
  await browser?.close();
  stopServers();
}

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const sections = widths.map((w) => {
  const cells = shots.filter((s) => s.width === w.name).map((s) => `<figure><figcaption><b>${esc(s.variant)}</b>${s.note ? ` <span>${esc(s.note)}</span>` : ''}</figcaption>${s.error ? `<p class="err">찍지 못함: ${esc(s.error)}</p>` : `<a href="${esc(s.file)}"><img src="${esc(s.file)}" alt="${esc(s.variant)}"></a>`}</figure>`);
  return `<h2>${esc(w.name)} (${w.width}px)</h2><div class="row">${cells.join('')}</div>`;
});
const html = `<!doctype html><html lang="${esc(config.project?.language ?? 'ko')}"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>디자인 비교 ${esc(values.route)}</title>
<style>body{margin:0;padding:16px;font:14px/1.5 system-ui,sans-serif;background:#f4f5f7;color:#1d1f23}h1{font-size:18px;margin:0 0 4px}h2{font-size:15px;margin:24px 0 8px}.row{display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:16px}figure{margin:0;background:#fff;border:1px solid #d8dde3;border-radius:6px;padding:8px}figcaption{margin-bottom:8px}figcaption span{color:#4a5260}img{width:100%;height:auto;display:block;border:1px solid #e3e6ea}.err{color:#a3261b}</style>
<h1>같은 화면, 다른 디자인: ${esc(values.route)}</h1><p>그림을 누르면 원래 크기로 열린다. 마음에 드는 쪽의 이름을 알려 주면 된다.</p>${sections.join('')}</html>`;
await writeFile(join(outDir, 'compare.html'), html);
await writeFile(join(outDir, 'manifest.json'), JSON.stringify({ createdAt: new Date().toISOString(), route: values.route, variants, shots }, null, 2));
for (const s of shots) console.log(s.width, s.variant, s.error ? `실패 ${s.error}` : s.file);
console.log(`비교 페이지: ${join(outDir, 'compare.html')}`);
process.exit(shots.some((s) => s.error) ? 1 : 0);
