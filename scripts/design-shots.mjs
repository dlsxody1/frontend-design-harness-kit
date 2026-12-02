// 디자인 평가용 화면 찍기. 화면(목 모드 개발 서버)과 story를 정해진 폭으로 찍고, 기계로 잴 수 있는 것(axe 접근성 위반, 잘림과 넘침)을
// 함께 뽑아 <outDir>/<이름>/에 둔다. 점수는 매기지 않는다. 결과 폴더를 디자인 평가자(agents/design-reviewer.md)가 읽는다. 로컬 전용이다.
//
//   node design-harness/scripts/design-shots.mjs --route /admin/users --route /admin/orders
//   node design-harness/scripts/design-shots.mjs --story button--primary --width wide --name button
//
// 인자
//   --route <경로>   찍을 화면 경로(여러 번). devServer.baseUrl에서 연다. --route와 --story를 모두 빼면 설정 routes 전부
//   --story <id>     찍을 story id(여러 번). storybook.baseUrl의 iframe으로 연다
//   --width <이름>   설정 widths의 이름(여러 번). 기본은 설정 shotWidths
//   --role <역할>    목 계정 역할. 기본은 persona.roles의 첫 역할
//   --name <이름>    결과 폴더 이름. 기본은 시각
//   --config <파일>  설정 파일. 기본 harness.config.json
//   --states <목록>  데이터 상태 시나리오(all 또는 empty,error). 화면 주소에 설정 states.param을 붙여 시나리오마다 찍는다(rules/testing.md T4)
//   --no-cache       캐시를 쓰지 않고 다시 찍는다
// 캐시: 같은 커밋과 같은 바뀜(작업 상태 열쇠), 같은 대상, 폭, 역할이면 앞서 찍은 결과를 복사하고 다시 찍지 않는다(<outDir>/shots-cache.json).
// 서버가 떠 있지 않으면 띄우고 끝나면 내린다. 이미 떠 있으면 그대로 쓰고 내리지 않는다.
// Git Bash는 /로 시작하는 인자를 Windows 경로로 바꾼다. MSYS_NO_PATHCONV=1을 붙여 실행한다.
import { existsSync, readFileSync } from 'node:fs';
import { copyFile, mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import AxeBuilder from '@axe-core/playwright';
import { chromium } from '@playwright/test';
import { workingStateKey } from './lib/changes.mjs';
import { applyPersona, prepareRoute, findRoute, contextOptions, ensureServer, fail, fileSafe, loadConfig, measureOverflow, setSidePanel, stamp, statesFrom, stopServers, widthsFrom, withState, settle, settleFor, resolveRoutes } from './lib/harness.mjs';

const { values } = parseArgs({
  options: {
    route: { type: 'string', multiple: true, default: [] },
    story: { type: 'string', multiple: true, default: [] },
    width: { type: 'string', multiple: true },
    role: { type: 'string' },
    states: { type: 'string' },
    name: { type: 'string' },
    config: { type: 'string' },
    'no-cache': { type: 'boolean', default: false },
  },
});
const config = loadConfig(values.config);
const widths = widthsFrom(config, values.width ?? config.shotWidths);
for (const r of values.route) if (!r.startsWith('/')) fail(`화면 경로는 /로 시작해야 합니다: ${r}\nGit Bash에서는 MSYS_NO_PATHCONV=1을 앞에 붙여 실행하세요.`);
// 아무것도 주지 않으면 다른 점검처럼 설정 routes의 경로를 모두 찍는다(경로 변수에 예시 값이 없는 경로는 뺀다)
// 설정에 준비 스크립트(setup)가 있는 경로는 그 스크립트를 거쳐 연다
const routeItems = new Map();
if (values.route.length === 0 && values.story.length === 0) for (const r of resolveRoutes(config).routes) routeItems.set(r.url, r);
else for (const r of values.route) routeItems.set(r, findRoute(config, r));
values.route = [...routeItems.keys()];
if (values.route.length === 0 && values.story.length === 0) fail('찍을 것이 없습니다. 설정 routes.list를 채우거나 --route, --story를 주세요.');
if (values.story.length && !existsSync(resolve('.storybook'))) fail('Storybook 설정(.storybook/)이 없습니다. story는 Storybook을 들인 뒤에 찍을 수 있습니다.');

const role = values.role ?? config.persona?.roles?.[0] ?? null;
const sel = config.selectors ?? {};
const name = values.name ?? stamp();
const outRoot = resolve(config.project?.outDir ?? '.design-review');
const outDir = resolve(outRoot, name);
await mkdir(outDir, { recursive: true });
const cacheFile = join(outRoot, 'shots-cache.json');
const cache = existsSync(cacheFile) ? JSON.parse(readFileSync(cacheFile, 'utf8')) : {};
const state = values['no-cache'] ? null : workingStateKey();
// 상태 시나리오가 없으면 열쇠는 예전과 같다(plan-checks가 같은 꼴로 캐시를 찾는다)
const cacheKey = (target, w) => (state ? `${state.key}|${target.kind}|${target.id}|${w.name}|${role}${target.state ? `|${target.state}` : ''}` : null);
const SUFFIXES = ['.png', '.axe.json', '.overflow.json'];

const targets = [
  ...values.route.flatMap((route) => statesFrom(config, values.states).map((s) => ({ kind: 'route', id: route, state: s, route: routeItems.get(route) }))),
  ...values.story.map((id) => ({ kind: 'story', id, url: `${config.storybook.baseUrl}/iframe.html?id=${encodeURIComponent(id)}&viewMode=story` })),
];
// 모두 캐시에 있으면 서버를 띄우지 않는다
const missing = (kind) => targets.some((t) => t.kind === kind && widths.some((w) => !cache[cacheKey(t, w)]));
if (values.route.length && missing('route')) await ensureServer(config.devServer, '개발 서버');
if (values.story.length && missing('story')) await ensureServer({ ...config.storybook, readyPath: '/iframe.html' }, 'Storybook');

// 목 모드의 개발 도구는 제품 화면이 아니다. 그림과 접근성 검사에서 뺀다
const DEV_TOOL_HIDDEN = sel.devTool ? `${sel.devTool} { visibility: hidden !important; }` : '';
const manifest = { name, createdAt: new Date().toISOString(), role, state: state ? { head: state.head, key: state.key } : null, shots: [] };
let browser;
try {
  browser = await chromium.launch();
  for (const target of targets) {
    for (const w of widths) {
      const key = cacheKey(target, w);
      const hit = key ? cache[key] : null;
      if (hit && SUFFIXES.every((x) => existsSync(join(outRoot, hit.dir, `${hit.shot.file.replace(/.png$/, '')}${x}`)))) {
        for (const x of SUFFIXES) await copyFile(join(outRoot, hit.dir, `${hit.shot.file.replace(/.png$/, '')}${x}`), join(outDir, `${hit.shot.file.replace(/.png$/, '')}${x}`));
        manifest.shots.push({ ...hit.shot, cached: hit.dir });
        console.log(`${hit.shot.file}  캐시(${hit.dir}): 같은 작업 상태라 다시 찍지 않음`);
        continue;
      }
      const context = await browser.newContext(contextOptions(config, w));
      await applyPersona(config, context, role);
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      const url = target.kind === 'route' ? withState(config, await prepareRoute(config, page, target.route, role), target.state) : target.url;
      await page.goto(url, { waitUntil: 'load' });
      await settle(page);
      const panel = target.kind === 'route' ? await setSidePanel(config, page, w.sidePanel) : 'n/a';
      // 다 기다리지 못하고 찍었으면(네트워크나 불러오는 중 표시가 끝나지 않음) 결과에 남긴다
      const settled = await settle(page, settleFor(config, target.state));
      // 웹 글꼴이 들어온 뒤에 잰다(글꼴이 바뀌면 글 폭이 바뀐다)
      await page.evaluate(() => document.fonts?.ready);
      const file = `${target.kind}-${fileSafe(target.id)}${target.state ? `-${fileSafe(target.state)}` : ''}-${w.name}`;
      const root = target.kind === 'story' ? page.locator('#storybook-root') : null;
      if (root && (await root.count()) > 0) await root.screenshot({ path: join(outDir, `${file}.png`), style: DEV_TOOL_HIDDEN });
      else await page.screenshot({ path: join(outDir, `${file}.png`), fullPage: true, style: DEV_TOOL_HIDDEN });
      // story는 부품 하나만 그리므로 페이지 단위 규칙(main 랜드마크, h1, 랜드마크 밖 내용)은 늘 걸린다. 부품 평가에서는 뺀다
      const builder = new AxeBuilder({ page });
      if (sel.devTool) builder.exclude(sel.devTool);
      if (target.kind === 'story') builder.include('#storybook-root').disableRules(['landmark-one-main', 'page-has-heading-one', 'region']);
      const axe = await builder.analyze();
      const overflow = await page.evaluate(measureOverflow, { shortValue: sel.shortValue, shortValuePattern: config.dateFormat?.shortValuePattern });
      await writeFile(join(outDir, `${file}.axe.json`), JSON.stringify(axe.violations, null, 2));
      await writeFile(join(outDir, `${file}.overflow.json`), JSON.stringify(overflow, null, 2));
      const count = (impact) => axe.violations.filter((v) => v.impact === impact).length;
      const shot = {
        file: `${file}.png`, ...(settled ? {} : { settled: false }), kind: target.kind, id: target.id, ...(target.state ? { state: target.state } : {}), url, width: w, sidePanel: panel,
        axe: { critical: count('critical'), serious: count('serious'), moderate: count('moderate'), minor: count('minor') },
        overflow: { page: overflow.page.overflows, clipped: overflow.clipped.length, ellipsisInScroll: overflow.ellipsisInScroll.length, wrappedShort: overflow.wrappedShort.length },
        pageErrors: errors,
      };
      manifest.shots.push(shot);
      if (key) cache[key] = { dir: name, shot };
      console.log(`${shot.file}  axe c${shot.axe.critical}/s${shot.axe.serious}  넘침 page=${shot.overflow.page} clipped=${shot.overflow.clipped} ellipsisInScroll=${shot.overflow.ellipsisInScroll} wrappedShort=${shot.overflow.wrappedShort}${errors.length ? `  페이지 오류 ${errors.length}` : ''}${settled ? '' : '  덜 그려짐(기다리다 시간 넘음)'}`);
      await context.close();
    }
  }
} finally {
  await browser?.close();
  stopServers();
}
await writeFile(join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2));
if (state) await writeFile(cacheFile, JSON.stringify(cache, null, 2));
console.log(`결과: ${outDir}`);
