// 점검 스크립트들이 함께 쓰는 것: 설정 읽기, 화면 경로, 목 계정 전환, 개발 서버 띄우기와 내리기, 누르지 않을 단추, 넘침 재기.
// 고객사마다 다른 값은 harness.config.json(프로젝트 루트)에서만 읽는다. 이 파일에 고객사 값을 쓰지 않는다.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { get } from 'node:http';
import { get as getHttps } from 'node:https';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export function loadConfig(path = process.env.HARNESS_CONFIG || 'harness.config.json') {
  const file = resolve(path);
  if (!existsSync(file)) fail(`설정 파일이 없습니다: ${file}\n하네스의 harness.config.example.json을 프로젝트 루트에 harness.config.json으로 복사해 고치세요.`);
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch (e) {
    fail(`설정 파일을 JSON으로 읽지 못했습니다: ${file}: ${e.message}`);
  }
}

// 화면 경로 목록. list와 fromFile을 합치고 exclude를 뺀다. :param은 params의 예시 값으로 바꾸고, 값이 없으면 뺀다(빠진 경로는 skipped로 돌려준다).
export function resolveRoutes(config, filter) {
  const r = config.routes ?? {};
  const out = new Map();
  for (const item of r.list ?? []) out.set(item.path, { path: item.path, roles: item.roles ?? [], ...(item.setup ? { setup: item.setup } : {}) });
  if (r.fromFile?.path) {
    const text = readFileSync(resolve(r.fromFile.path), 'utf8');
    const re = new RegExp(r.fromFile.pattern, 'g');
    for (const m of text.matchAll(re)) if (!out.has(m[1])) out.set(m[1], { path: m[1], roles: [] });
  }
  const exclude = (r.exclude ?? []).map((p) => new RegExp(p));
  const skipped = [];
  const routes = [];
  for (const item of out.values()) {
    if (exclude.some((e) => e.test(item.path))) continue;
    if (filter && !new RegExp(filter).test(item.path)) continue;
    let path = item.path;
    for (const [param, value] of Object.entries(r.params ?? {})) path = path.replaceAll(param, value);
    // 준비 스크립트(setup)가 있으면 그 스크립트가 실제 주소를 돌려준다(방을 만들고 /room/abc로 가는 식)
    if (/\/:[^/]+/.test(path) && !item.setup) {
      skipped.push({ path: item.path, reason: 'routes.params에 예시 값이 없는 경로 변수' });
      continue;
    }
    routes.push({ ...item, url: path });
  }
  return { routes, skipped };
}

// 설정 routes.list에서 경로 하나를 찾는다(--route로 준 경로에도 준비 스크립트를 붙이려고). 없으면 경로만 가진 항목
export function findRoute(config, path) {
  const item = (config.routes?.list ?? []).find((r) => r.path === path);
  return item ? { path: item.path, roles: item.roles ?? [], url: path, ...(item.setup ? { setup: item.setup } : {}) } : { path, roles: [], url: path };
}

// 화면을 열기 전 준비. routes.list의 항목에 setup: "scripts/setup-room.mjs"가 있으면 그 모듈의 기본 함수를 부른다.
// 함수는 { page, context, config, route, role, baseUrl }를 받아, 자료 만들기(API 호출), 로그인, 앞 화면 거치기를 하고
// 열 주소를 돌려준다("/room/abc" 또는 { url }). 아무것도 돌려주지 않으면 설정의 경로를 그대로 연다.
// 퍼즐 방, 결제 완료, 초대 받은 화면처럼 상태가 있어야 열리는 화면을 다른 화면과 같은 자로 재려고 둔다
const setupCache = new Map();
export async function prepareRoute(config, page, route, role) {
  let path = route.url ?? route.path;
  if (route.setup) {
    const file = resolve(route.setup);
    if (!existsSync(file)) throw new Error(`준비 스크립트가 없습니다: ${route.setup} (routes.list의 ${route.path})`);
    if (!setupCache.has(file)) setupCache.set(file, import(pathToFileURL(file).href));
    const mod = await setupCache.get(file);
    const fn = mod.default ?? mod.setup;
    if (typeof fn !== 'function') throw new Error(`준비 스크립트는 기본 함수를 내보내야 합니다: ${route.setup}`);
    const out = await fn({ page, context: page.context(), config, route, role, baseUrl: config.devServer.baseUrl });
    const next = typeof out === 'string' ? out : out?.url;
    if (next) path = next;
  }
  if (/\/:[^/]+/.test(new URL(path, config.devServer.baseUrl).pathname)) throw new Error(`경로 변수에 값이 없습니다: ${path}. 준비 스크립트가 주소를 돌려주거나 routes.params에 예시 값을 넣으세요.`);
  return urlFor(config, path, role);
}

// 목 계정(역할) 전환. 새 브라우저 문맥마다 부른다
export async function applyPersona(config, context, role) {
  const p = config.persona ?? { method: 'none' };
  if (!role || p.method === 'none') return;
  if (p.method === 'localStorage') await context.addInitScript(([k, v]) => localStorage.setItem(k, v), [p.key, role]);
  else if (p.method === 'cookie') await context.addCookies([{ name: p.key, value: role, url: config.devServer.baseUrl }]);
  // query는 urlFor가 붙인다
}

export function urlFor(config, path, role) {
  const url = new URL(path, config.devServer.baseUrl);
  if (role && config.persona?.method === 'query') url.searchParams.set(config.persona.key, role);
  return url.toString();
}

export function rolesFor(config, route) {
  const all = config.persona?.method && config.persona.method !== 'none' ? config.persona.roles ?? [] : [];
  if (all.length === 0) return [null];
  return route.roles?.length ? route.roles.filter((r) => all.includes(r)) : all;
}

// ---------- 서버 ----------
const servers = [];

export function fail(message) {
  console.error(message);
  for (const child of servers) stop(child);
  process.exit(1);
}

// shell로 띄운 서버는 셸만 죽이면 자식이 남는다. Windows는 프로세스 트리를, 그 밖은 프로세스 그룹을 내린다
function stop(child) {
  if (!child || child.exitCode !== null) return;
  if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
  else {
    try {
      process.kill(-child.pid);
    } catch {
      child.kill();
    }
  }
}

export function stopServers() {
  for (const child of servers) stop(child);
}

function reachable(url) {
  return new Promise((done) => {
    const request = (url.startsWith('https:') ? getHttps : get)(url, (response) => {
      response.resume();
      done((response.statusCode ?? 0) < 400);
    });
    request.on('error', () => done(false));
    request.setTimeout(3000, () => request.destroy());
  });
}

// 서버가 떠 있으면 그대로 쓰고(내리지 않는다), 없으면 띄우고 이 실행이 끝날 때 내린다
export async function ensureServer({ baseUrl, readyPath = '/', startCommand, startTimeoutSec = 120 }, label) {
  const url = new URL(readyPath, baseUrl).toString();
  if (await reachable(url)) return { started: false };
  if (!startCommand) fail(`${label}가 떠 있지 않고 startCommand도 없습니다: ${url}`);
  const child = spawn(startCommand, { shell: true, stdio: 'ignore', detached: process.platform !== 'win32' });
  servers.push(child);
  for (let i = 0; i < startTimeoutSec; i++) {
    if (await reachable(url)) return { started: true };
    if (child.exitCode !== null) fail(`${label}를 띄우지 못했습니다: ${startCommand}`);
    await new Promise((r) => setTimeout(r, 1000));
  }
  fail(`${label}가 ${startTimeoutSec}초 안에 응답하지 않았습니다: ${url}`);
}

// ---------- 안전 ----------
// 데이터를 바꾸는 단추는 누르지 않는다. 이름이 neverClick에 걸리면 연 창 후보에서도 뺀다
export function safety(config) {
  const s = config.safety ?? {};
  const re = (p) => (p ? new RegExp(p) : null);
  const never = re(s.neverClick);
  const downloads = re(s.skipDownloads);
  return {
    never,
    openers: re(s.dialogOpeners),
    downloads,
    clickable: (name) => !(never && never.test(name)) && !(downloads && downloads.test(name)),
  };
}

// ---------- 화면 안에서 도는 측정 ----------
// 넘침과 잘림. page: 문서가 가로로 넘치는가, clipped: 넘치는데 스크롤 없이 잘린 요소(말줄임 포함),
// ellipsisInScroll: 가로 스크롤 영역 안의 말줄임(가로 스크롤 표에는 말줄임을 쓰지 않는다), wrappedShort: 한 줄이어야 할 짧은 값이 줄바꿈됨
export function measureOverflow({ shortValue, shortValuePattern }) {
  const describe = (el) => ({
    tag: el.tagName.toLowerCase(),
    label: el.getAttribute('aria-label') || el.getAttribute('data-testid') || '',
    text: (el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 40),
    scrollWidth: el.scrollWidth,
    clientWidth: el.clientWidth,
  });
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    return r.width > 1 && r.height > 1;
  };
  const clipped = [];
  const ellipsisInScroll = [];
  for (const el of document.body.querySelectorAll('*')) {
    if (!visible(el) || el.scrollWidth <= el.clientWidth + 1) continue;
    const style = getComputedStyle(el);
    if (style.overflowX !== 'hidden' && style.overflowX !== 'clip') continue;
    let inScroll = false;
    for (let p = el.parentElement; p; p = p.parentElement) {
      const x = getComputedStyle(p).overflowX;
      if (x === 'auto' || x === 'scroll') {
        inScroll = p.scrollWidth > p.clientWidth + 1;
        break;
      }
    }
    if (style.textOverflow === 'ellipsis' && inScroll) ellipsisInScroll.push(describe(el));
    else clipped.push({ ...describe(el), ellipsis: style.textOverflow === 'ellipsis' });
  }
  // 짧은 값(날짜 등)이 두 줄 이상인가: 글자 줄 높이로 잰다
  const wrappedShort = [];
  const pattern = shortValuePattern ? new RegExp(shortValuePattern) : null;
  const candidates = new Set(shortValue ? document.querySelectorAll(shortValue) : []);
  if (pattern) {
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) if (pattern.test(n.textContent.trim()) && n.parentElement) candidates.add(n.parentElement);
  }
  for (const el of candidates) {
    if (!visible(el)) continue;
    const range = document.createRange();
    range.selectNodeContents(el);
    const lines = new Set([...range.getClientRects()].filter((r) => r.width > 0).map((r) => Math.round(r.top)));
    if (lines.size > 1) wrappedShort.push(describe(el));
  }
  return {
    page: { scrollWidth: document.documentElement.scrollWidth, innerWidth: window.innerWidth, overflows: document.documentElement.scrollWidth > window.innerWidth },
    clipped,
    ellipsisInScroll,
    wrappedShort,
  };
}

// 보조 패널(도우미 대화 칸 등)을 원하는 상태로. 이름으로 찾은 단추를 누른다
export async function setSidePanel(config, page, open) {
  const sp = config.sidePanel ?? {};
  const name = open ? sp.openButtonName : sp.closeButtonName;
  if (!name) return 'no-toggle';
  const button = page.getByRole('button', { name, exact: true });
  if ((await button.count()) === 0) return 'no-toggle';
  if ((await button.first().getAttribute('aria-pressed')) !== 'true') await button.first().click();
  return open ? 'open' : 'closed';
}

export function widthsFrom(config, names) {
  const all = config.widths ?? [];
  if (!names?.length) return all;
  return names.map((n) => all.find((w) => w.name === n) ?? fail(`모르는 폭 이름: ${n} (설정의 widths: ${all.map((w) => w.name).join(', ')})`));
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const stamp = () => new Date().toISOString().replace(/[:.]/g, '-');
export const fileSafe = (s) => s.replace(/[^\p{L}\p{N}-]+/gu, '_').replace(/^_+|_+$/g, '') || 'root';

// 데이터 상태 행렬(rules/testing.md T4). --states all이면 설정 states.list 전부, "empty,error"면 그것만, 없으면 상태를 붙이지 않는다([null])
export function statesFrom(config, arg) {
  if (!arg) return [null];
  const list = config.states?.list ?? ['loading', 'error', 'empty', 'many', 'long'];
  const names = arg === 'all' ? list : arg.split(',').map((s) => s.trim()).filter(Boolean);
  return names.length ? names : [null];
}

// 주소에 상태 시나리오를 붙인다(목 핸들러가 states.param 값으로 시나리오를 고른다)
export function withState(config, url, state) {
  if (!state) return url;
  const u = new URL(url);
  u.searchParams.set(config.states?.param ?? 'mockState', state);
  return u.toString();
}

// 브라우저 문맥 옵션: 폭, 언어, 터치 폭이면 터치 에뮬레이션(rules/mobile.md R9)
export function contextOptions(config, w) {
  return {
    viewport: { width: w.width, height: w.height },
    locale: config.project?.language === 'ko' ? 'ko-KR' : undefined,
    ...(w.touch ? { hasTouch: true, isMobile: true } : {}),
  };
}

// 화면이 자리 잡기를 기다린다. 불러오는 중 상태(mockState=loading)처럼 응답이 끝나지 않는 화면도 있어
// networkidle은 짧게 기다리고 넘긴다. 넘겼으면 false를 돌려준다.
// busy를 주면(불러오는 중 표시 선택자, 기본 [aria-busy="true"]) 그 표시가 사라질 때까지도 기다린다.
// 오류 상태는 서버 상태 라이브러리가 다시 시도하는 동안 불러오는 중으로 보여, 이것을 기다리지 않으면 오류 화면을 찍지 못한다.
export async function settle(page, { timeout = 8000, busy = null, busyTimeout = 15000 } = {}) {
  const idle = await page.waitForLoadState('networkidle', { timeout }).then(() => true, () => false);
  if (!busy) return idle;
  return page.waitForFunction((sel) => !document.querySelector(sel), busy, { timeout: busyTimeout }).then(() => idle, () => false);
}

// 상태 시나리오에 맞는 settle 옵션. 불러오는 중 상태는 그 표시를 찍어야 하므로 기다리지 않는다
export const settleFor = (config, state) => ({ busy: state === 'loading' ? null : (config.selectors?.busy ?? '[aria-busy="true"]') });
