// 동작 점검: 같은 종류 부품이 모든 화면에서 같게 움직이는가(rules/component-contract.md).
// 떠 있는 창(드롭다운, 달력, 메뉴), 덮는 창(모달, 서랍), 검색 칸, 칩 테두리를 실제 마우스 좌표 클릭과 키보드로 잰다.
// 결과는 <outDir>/behavior-<이름>/behavior.json과 behavior.md. 저장소 파일은 고치지 않는다. 로컬 전용이다.
//
//   node design-harness/scripts/behavior-audit.mjs                       설정의 모든 화면 x 역할
//   node design-harness/scripts/behavior-audit.mjs --route '^/admin/users$' --role admin
//   node design-harness/scripts/behavior-audit.mjs --strict-off          StrictMode를 이 브라우저에서만 끄고 다시 잰다(아래 메모)
//
// 재는 것
//   떠 있는 창마다: 열림, 바깥 빈 곳 누름으로 닫힘, 포커스가 body일 때 Esc로 닫힘, 창 안 Esc로 닫힘과 트리거로 포커스 복귀,
//                   열린 채 [초기화]를 누르면 함께 접힘, 닫힘과 열림의 테두리 색(설정 tokens와 비교)
//   기간 달력 트리거(selectors.rangeCalendarTrigger): 같은 날을 두 번 누르면 그 하루로 정하고 닫힘
//   덮는 창: 어두운 바깥 누름, body Esc, 창 안 Esc로 닫힘과 연 단추로 포커스 복귀
//   검색 칸: 글을 넣고 Esc로 비워짐
// 안전: 이름이 safety.neverClick이나 safety.skipDownloads에 걸린 단추는 누르지 않는다. 창을 여는 단추 후보는 safety.dialogOpeners에 걸린 것만.
//
// StrictMode 포커스 복귀 함정(메모)
//   개발 모드의 React StrictMode는 처음 마운트 때 효과를 두 번 돌린다. 열 때의 포커스(document.activeElement)를 효과 안에서 읽는 닫힘 훅은,
//   두 번째 실행에서 창이 이미 안으로 옮긴 포커스(창 자신)를 잡는다. 닫히면 그 요소가 사라져 연 단추로 돌아오지 않는다.
//   조건부로 마운트하는 창({open ? <Dialog/> : null})에서만 나고 운영 빌드에서는 나지 않을 수 있다.
//   덮는 창의 포커스 복귀가 일부 화면에서만 실패하면 --strict-off로 다시 재서 원인을 가른다. 고칠 때는 열 때의 포커스를 렌더 전(이벤트나 ref)에서 잡는다.
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { chromium } from '@playwright/test';
import { applyPersona, prepareRoute, ensureServer, fail, loadConfig, resolveRoutes, rolesFor, safety, sleep, stamp, stopServers, urlFor } from './lib/harness.mjs';

const { values } = parseArgs({
  options: {
    route: { type: 'string' },
    role: { type: 'string' },
    name: { type: 'string' },
    config: { type: 'string' },
    'strict-off': { type: 'boolean', default: false },
    'max-openers': { type: 'string', default: '8' },
    'screen-timeout': { type: 'string', default: '180' },
  },
});
const config = loadConfig(values.config);
const sel = config.selectors ?? {};
const safe = safety(config);
const { routes, skipped } = resolveRoutes(config, values.route);
if (routes.length === 0) fail('잴 화면이 없습니다. 설정 routes와 --route를 보세요.');
const outDir = resolve(config.project?.outDir ?? '.design-review', `behavior-${values.name ?? stamp()}`);

// ---------- 페이지 안 도우미 ----------
// 설정의 선택자를 받아 window.__audit을 만든다. 문자열로 넣지 않고 함수로 넘겨 문법 검사를 받게 한다
function installAudit(S) {
  const vis = (el) => {
    if (!el) return false;
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return false;
    const cs = getComputedStyle(el);
    return cs.visibility !== 'hidden' && cs.display !== 'none' && Number(cs.opacity) > 0.01;
  };
  const text = (el) => ((el.getAttribute('aria-label') || '') + '|' + (el.textContent || '')).trim().replace(/\s+/g, ' ').slice(0, 60);
  const main = () => document.querySelector(S.main || 'main') || document.body;
  const skip = (el) => (S.devTool && el.closest(S.devTool)) || el.closest('[aria-hidden=true]');
  const INTERACTIVE = 'button,a,input,select,textarea,label,summary,[role=button],[role=gridcell],[role=row],[role=columnheader],[role=tab],[role=grid],[role=table],[role=combobox],[role=menu],[role=listbox],[role=dialog],table,[contenteditable],[tabindex],nav';
  window.__audit = {
    vis,
    popups() {
      return [...document.querySelectorAll(S.floating)].filter((e) => vis(e) && !skip(e));
    },
    popupCount() {
      const ps = this.popups();
      return ps.filter((p) => !ps.some((q) => q !== p && q.contains(p))).length;
    },
    dialogs() {
      return [...document.querySelectorAll(S.dialog)].filter(vis);
    },
    blankPoint() {
      const m = main();
      const r = m.getBoundingClientRect();
      for (let y = r.top + 6; y < Math.min(r.bottom, innerHeight) - 4; y += 14) {
        for (let x = r.left + 6; x < Math.min(r.right, innerWidth) - 4; x += 20) {
          const el = document.elementFromPoint(x, y);
          if (el && m.contains(el) && !el.closest(INTERACTIVE) && !el.closest(S.floating)) return { x: Math.round(x), y: Math.round(y) };
        }
      }
      return null;
    },
    mark() {
      const out = [];
      let n = 0;
      const add = (el, kind) => {
        if (el.dataset.auditId || !vis(el) || skip(el) || el.closest(S.dialog)) return;
        el.dataset.auditId = 't' + n++;
        out.push({ id: el.dataset.auditId, kind, label: text(el), expanded: el.getAttribute('aria-expanded'), haspopup: el.getAttribute('aria-haspopup') });
      };
      const m = main();
      if (S.rangeCalendarTrigger) m.querySelectorAll(S.rangeCalendarTrigger).forEach((e) => add(e, '기간 달력'));
      if (S.chip) m.querySelectorAll(S.chip).forEach((e) => add(e, '칩'));
      m.querySelectorAll(S.floatingTrigger).forEach((e) => add(e, e.getAttribute('aria-haspopup') === 'dialog' ? '달력과 창 트리거' : e.getAttribute('aria-haspopup') === 'listbox' ? '목록' : '메뉴'));
      return out;
    },
    style(id) {
      const el = document.querySelector('[data-audit-id="' + id + '"]');
      if (!el) return null;
      const cs = getComputedStyle(el);
      return { border: cs.borderTopColor, borderWidth: cs.borderTopWidth, bg: cs.backgroundColor, color: cs.color, expanded: el.getAttribute('aria-expanded') };
    },
    focusDesc() {
      const a = document.activeElement;
      if (!a || a === document.body) return 'body';
      return (a.dataset && a.dataset.auditId ? '[' + a.dataset.auditId + '] ' : '') + a.tagName + ' ' + text(a).slice(0, 30);
    },
    activeIs(id) {
      const a = document.activeElement;
      return !!(a && a.closest && a.closest('[data-audit-id="' + id + '"]'));
    },
    activeInPopup() {
      const a = document.activeElement;
      return !!a && a !== document.body && this.popups().some((p) => p.contains(a));
    },
    focusIntoPopup() {
      const ps = this.popups();
      const p = ps[ps.length - 1];
      if (!p) return false;
      const f = p.querySelector('[aria-checked=true],[aria-selected=true],button:not(:disabled),[role=option],[role=menuitem],[role=menuitemradio],input,[tabindex]') || p;
      if (!f.hasAttribute('tabindex') && !/BUTTON|INPUT|A/.test(f.tagName)) f.setAttribute('tabindex', '-1');
      f.focus();
      return document.activeElement === f;
    },
    blur() {
      document.activeElement?.blur?.();
      return document.activeElement === document.body;
    },
    resetButton() {
      const re = new RegExp(S.resetButtonName || '^$');
      const b = [...main().querySelectorAll('button')].find((b) => vis(b) && re.test((b.getAttribute('aria-label') || b.textContent || '').trim()));
      if (!b) return null;
      const r = b.getBoundingClientRect();
      const x = r.left + r.width / 2;
      const y = r.top + r.height / 2;
      const hit = document.elementFromPoint(x, y);
      return { disabled: b.disabled || b.getAttribute('aria-disabled') === 'true', x, y, covered: !(hit && (hit === b || b.contains(hit))) };
    },
    center(selector) {
      const el = document.querySelector(selector);
      if (!el) return null;
      el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    },
    calendarDay() {
      const ps = this.popups();
      const p = ps[ps.length - 1];
      const grid = p && p.querySelector('[role=grid]');
      if (!grid) return null;
      const days = [...grid.querySelectorAll('button')].filter((b) => !b.disabled && b.getAttribute('aria-disabled') !== 'true' && /^\d{1,2}$/.test((b.textContent || '').trim()) && vis(b));
      const d = days[Math.min(9, days.length - 1)];
      if (!d) return null;
      const r = d.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2, label: d.getAttribute('aria-label') || d.textContent };
    },
    otherOption() {
      const ps = this.popups();
      const p = ps[ps.length - 1];
      if (!p) return null;
      const o = [...p.querySelectorAll('[role=menuitemradio],[role=menuitem],[role=option]')].find((e) => vis(e) && e.getAttribute('aria-disabled') !== 'true' && e.getAttribute('aria-checked') !== 'true' && e.getAttribute('aria-selected') !== 'true');
      if (!o) return null;
      o.scrollIntoView({ block: 'nearest' });
      const r = o.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2, label: (o.textContent || '').trim() };
    },
    buttons() {
      return [...main().querySelectorAll('button,a[role=button]')].filter((b) => vis(b) && !b.disabled && !b.closest(S.dialog) && !b.closest(S.floating) && !skip(b) && !b.getAttribute('aria-haspopup')).map(text);
    },
    markOpener(t) {
      document.querySelectorAll('[data-audit-opener]').forEach((e) => delete e.dataset.auditOpener);
      const b = [...main().querySelectorAll('button,a[role=button]')].find((b) => vis(b) && !b.disabled && !b.closest(S.dialog) && text(b) === t);
      if (!b) return null;
      b.dataset.auditOpener = '1';
      b.scrollIntoView({ block: 'nearest' });
      const r = b.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    },
    openerFocused() {
      const a = document.activeElement;
      return !!(a && a.dataset && a.dataset.auditOpener === '1');
    },
    dialogInfo() {
      const ds = this.dialogs();
      const d = ds[ds.length - 1];
      if (!d) return null;
      const dr = d.getBoundingClientRect();
      // 어두운 바깥: 창 밖 화면 가장자리에서 맨 위에 있는 요소가 창을 감싼 덮개(또는 창의 형제 덮개)인 점. selectors.backdrop을 주면 그것만 본다
      let backdrop = null;
      const top = (el) => el && el !== document.body && el !== document.documentElement;
      const isBackdrop = (hit) => (S.backdrop ? !!hit?.closest(S.backdrop) : top(hit) && (hit.contains(d) || (top(hit.parentElement) && hit.parentElement.contains(d))));
      for (const [x, y] of [[8, 8], [8, innerHeight - 8], [innerWidth - 8, 8], [innerWidth - 8, innerHeight - 8], [8, innerHeight / 2]]) {
        if (x >= dr.left && x <= dr.right && y >= dr.top && y <= dr.bottom) continue;
        const hit = document.elementFromPoint(x, y);
        if (isBackdrop(hit)) {
          backdrop = { x, y };
          break;
        }
      }
      return { title: ((d.querySelector('h1,h2,h3') || {}).textContent || d.getAttribute('aria-label') || '').trim().slice(0, 40), backdrop, count: ds.length, focusInside: d.contains(document.activeElement) };
    },
    searchInputs() {
      return [...main().querySelectorAll(S.searchField)].filter((e) => vis(e) && !e.closest(S.dialog)).map((e, i) => {
        e.dataset.auditSearch = 's' + i;
        return { id: 's' + i, label: e.getAttribute('aria-label') || e.placeholder || '' };
      });
    },
  };
}

const call = (page, fn, ...args) => page.evaluate(({ fn, args }) => window.__audit[fn](...args), { fn, args });
const settle = (ms = 250) => sleep(ms);

async function isOpen(page, id, base) {
  return page.evaluate(({ id, base }) => {
    const el = document.querySelector('[data-audit-id="' + id + '"]');
    const exp = el ? el.getAttribute('aria-expanded') : null;
    const cnt = window.__audit.popupCount();
    return { open: exp === 'true' || cnt > base, connected: !!el };
  }, { id, base });
}
async function clickId(page, id) {
  const c = await page.evaluate((id) => window.__audit.center('[data-audit-id="' + id + '"]'), id);
  if (c) await page.mouse.click(c.x, c.y);
  return Boolean(c);
}
async function open(page, t, base) {
  let st = await isOpen(page, t.id, base);
  if (st.open || !st.connected) return st;
  await clickId(page, t.id);
  await settle(350);
  return isOpen(page, t.id, base);
}
async function closeAll(page, base) {
  for (let i = 0; i < 3; i++) {
    if ((await call(page, 'popupCount')) <= base && (await call(page, 'dialogs')).length === 0) return;
    await page.keyboard.press('Escape');
    await settle(200);
  }
}

// ---------- 떠 있는 창 ----------
async function testTrigger(page, t, base, enableReset) {
  const r = { kind: t.kind, label: t.label, tests: {}, style: {}, notes: [] };
  if (!safe.clickable(t.label)) {
    r.notes.push('이름이 안전 목록에 걸려 누르지 않음');
    return r;
  }
  await page.mouse.move(2, 2);
  r.style.closed = await call(page, 'style', t.id);
  let st = await open(page, t, base);
  r.tests.open = st.open;
  if (!st.open) {
    r.notes.push('눌러도 열린 창을 찾지 못함');
    return r;
  }
  await page.mouse.move(2, 2);
  await settle(120);
  r.style.open = await call(page, 'style', t.id);
  const blank = await call(page, 'blankPoint');
  if (blank) {
    await page.mouse.click(blank.x, blank.y);
    await settle(300);
    r.tests.outside = !(await isOpen(page, t.id, base)).open;
    await closeAll(page, base);
  } else r.notes.push('본문 빈 곳을 찾지 못해 바깥 누름을 재지 못함');
  st = await open(page, t, base);
  if (st.open) {
    if (!(await call(page, 'blur'))) r.notes.push('포커스를 body로 빼지 못함');
    await page.keyboard.press('Escape');
    await settle(300);
    r.tests.bodyEsc = !(await isOpen(page, t.id, base)).open;
    await closeAll(page, base);
  }
  st = await open(page, t, base);
  if (st.open) {
    let inside = await call(page, 'activeInPopup');
    if (!inside) {
      r.notes.push('열 때 포커스가 창 안에 없어 스크립트가 옮김');
      inside = await call(page, 'focusIntoPopup');
    }
    if (inside) {
      await page.keyboard.press('Escape');
      await settle(300);
      const closed = !(await isOpen(page, t.id, base)).open;
      r.tests.innerEsc = closed;
      r.tests.focusReturn = closed ? await call(page, 'activeIs', t.id) : null;
      r.focusAfterEsc = await call(page, 'focusDesc');
    }
    await closeAll(page, base);
  }
  let reset = await call(page, 'resetButton');
  if (!reset) r.tests.reset = 'n/a';
  else {
    if (reset.disabled) await enableReset();
    reset = await call(page, 'resetButton');
    if (!reset || reset.disabled) r.notes.push('[초기화]가 꺼져 있어 켜지 못함');
    else if ((await open(page, t, base)).open) {
      const rb = await call(page, 'resetButton');
      if (rb.covered) r.notes.push('[초기화]가 열린 창에 가려 누를 수 없음');
      else {
        await page.mouse.click(rb.x, rb.y);
        await settle(400);
        r.tests.reset = !(await isOpen(page, t.id, base)).open;
      }
      await closeAll(page, base);
    }
  }
  return r;
}

async function testSameDay(page, t, base) {
  const r = { label: t.label };
  if (!(await open(page, t, base)).open) return { ...r, result: null, note: '열지 못함' };
  const d = await call(page, 'calendarDay');
  if (!d) {
    await closeAll(page, base);
    return { ...r, result: null, note: '달력 날짜 칸을 찾지 못함' };
  }
  await page.mouse.click(d.x, d.y);
  await settle(200);
  if (!(await isOpen(page, t.id, base)).open) return { ...r, result: null, note: '첫 누름에 닫힘(하루 달력이면 맞는 동작)' };
  await page.mouse.click(d.x, d.y);
  await settle(400);
  r.result = !(await isOpen(page, t.id, base)).open;
  r.day = d.label;
  await closeAll(page, base);
  return r;
}

async function testSearch(page, s) {
  const selector = `[data-audit-search="${s.id}"]`;
  const c = await page.evaluate((sl) => window.__audit.center(sl), selector);
  if (!c) return { label: s.label, result: null, note: '칸을 찾지 못함' };
  await page.mouse.click(c.x, c.y);
  await page.keyboard.type('a');
  await settle(300);
  const before = await page.$eval(selector, (e) => e.value).catch(() => null);
  await page.keyboard.press('Escape');
  await settle(400);
  const after = await page.$eval(selector, (e) => e.value).catch(() => null);
  if (after) {
    await page.$eval(selector, (e) => e.select()).catch(() => {});
    await page.keyboard.press('Backspace');
  }
  return { label: s.label, before, after, result: before ? after === '' : null, note: before ? undefined : '글을 넣지 못함' };
}

// ---------- 덮는 창 ----------
async function testDialog(page, opener) {
  const r = { opener, tests: {}, notes: [] };
  const show = async () => {
    const p = await call(page, 'markOpener', opener);
    if (!p) return null;
    await page.mouse.click(p.x, p.y);
    await settle(600);
    return call(page, 'dialogInfo');
  };
  let info = await show();
  if (!info) return { ...r, opened: false };
  r.opened = true;
  r.title = info.title;
  r.focusInsideOnOpen = info.focusInside;
  if (info.backdrop) {
    await page.mouse.click(info.backdrop.x, info.backdrop.y);
    await settle(400);
    r.tests.backdrop = (await call(page, 'dialogs')).length === 0;
    if (r.tests.backdrop) r.tests.backdropFocusReturn = await call(page, 'openerFocused');
    await closeAll(page, 0);
  } else {
    r.notes.push('어두운 바깥 점을 찾지 못함');
    await closeAll(page, 0);
  }
  info = await show();
  if (info) {
    await call(page, 'blur');
    await page.keyboard.press('Escape');
    await settle(400);
    r.tests.bodyEsc = (await call(page, 'dialogs')).length === 0;
    if (r.tests.bodyEsc) r.tests.bodyEscFocusReturn = await call(page, 'openerFocused');
    await closeAll(page, 0);
  }
  info = await show();
  if (info) {
    if (!info.focusInside) {
      r.notes.push('열 때 포커스가 창 안에 없어 스크립트가 창에 둠');
      await page.evaluate(() => {
        const ds = window.__audit.dialogs();
        const d = ds[ds.length - 1];
        if (!d.hasAttribute('tabindex')) d.setAttribute('tabindex', '-1');
        d.focus();
      });
    }
    await page.keyboard.press('Escape');
    await settle(400);
    r.tests.innerEsc = (await call(page, 'dialogs')).length === 0;
    r.focusAfterEsc = await call(page, 'focusDesc');
    if (r.tests.innerEsc) r.tests.innerEscFocusReturn = await call(page, 'openerFocused');
    await closeAll(page, 0);
  }
  return r;
}

// ---------- 화면 하나 ----------
async function load(page, url) {
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => {});
  await settle(1000);
  await page.evaluate(installAudit, sel);
}

async function auditScreen(page, route, role) {
  let url = urlFor(config, route.url, role);
  const screen = { role, path: route.path, url, status: 'ok', triggers: [], sameDay: [], searches: [], dialogs: [], unmeasured: [], pageErrors: [] };
  const onErr = (e) => screen.pageErrors.push(e.message);
  page.on('pageerror', onErr);
  try {
    // 준비 스크립트(routes.list의 setup)가 있으면 먼저 돌려 실제 주소를 받는다
    url = await prepareRoute(config, page, route, role);
    screen.url = url;
    await load(page, url);
    const base = await call(page, 'popupCount');
    // 창을 여는 단추
    const seen = new Set();
    const openers = (await call(page, 'buttons')).filter((t) => {
      const name = t.replace(/^\|/, '');
      // 행마다 있는 같은 단추([상세] 등)는 한 번만 잰다: 보이는 글자로 묶는다
      const key = (t.split('|').slice(1).join('|').trim() || name).replace(/\d+/g, '#');
      if (seen.has(key) || !safe.openers?.test(name) || !safe.clickable(name)) return false;
      seen.add(key);
      return true;
    });
    for (const t of openers.slice(0, Number(values['max-openers']))) {
      try {
        const r = await testDialog(page, t);
        if (r.opened) screen.dialogs.push(r);
        else screen.unmeasured.push(`단추 "${t}": 눌러도 덮는 창이 뜨지 않음(다른 동작일 수 있음)`);
        if (page.url().split('?')[0] !== url.split('?')[0]) await load(page, url);
      } catch (e) {
        screen.unmeasured.push(`단추 "${t}": ${e.message.split('\n')[0]}`);
        await closeAll(page, base).catch(() => {});
      }
    }
    await load(page, url);
    const triggers = await call(page, 'mark');
    const enableReset = async () => {
      const t = triggers.find((x) => x.kind === '칩' || x.kind === '목록');
      if (!t || !(await open(page, t, base)).open) return;
      const o = await call(page, 'otherOption');
      if (o) await page.mouse.click(o.x, o.y);
      await settle(500);
      await closeAll(page, base);
    };
    for (const t of triggers) {
      try {
        screen.triggers.push(await testTrigger(page, t, base, enableReset));
      } catch (e) {
        screen.unmeasured.push(`부품 ${t.kind} "${t.label}": ${e.message.split('\n')[0]}`);
        await closeAll(page, base).catch(() => {});
      }
    }
    for (const t of triggers.filter((x) => x.kind === '기간 달력')) {
      try {
        screen.sameDay.push(await testSameDay(page, t, base));
      } catch (e) {
        screen.unmeasured.push(`같은 날 두 번 "${t.label}": ${e.message.split('\n')[0]}`);
      }
    }
    for (const s of await call(page, 'searchInputs')) {
      try {
        screen.searches.push(await testSearch(page, s));
      } catch (e) {
        screen.unmeasured.push(`검색 칸 "${s.label}": ${e.message.split('\n')[0]}`);
      }
    }
  } catch (e) {
    screen.status = '스크립트 오류';
    screen.error = e.message.split('\n')[0];
  } finally {
    page.off('pageerror', onErr);
  }
  return screen;
}

function withTimeout(p, ms) {
  let to;
  return Promise.race([p, new Promise((_, rej) => (to = setTimeout(() => rej(new Error('TIMEOUT')), ms)))]).finally(() => clearTimeout(to));
}

// ---------- 보고 ----------
const mark = (v) => (v === true ? '통과' : v === false ? '실패' : v === 'n/a' ? '없음' : '못 잼');
function toMarkdown(all) {
  const L = [];
  L.push('# 동작 점검 결과', '');
  L.push(`- 기준 주소: ${all.base}, 폭 ${all.viewport}, 실행 ${all.startedAt}${all.strictOff ? ', StrictMode를 이 브라우저에서만 끄고 잼' : ''}`);
  L.push('- 기대값: rules/component-contract.md. 클릭은 모두 마우스 좌표 클릭이다. 안전 목록에 걸린 단추는 누르지 않았다.');
  L.push(`- 잰 화면 ${all.screens.length}개, 열지 않은 경로 ${all.skipped.length}개`, '');
  const fails = [];
  for (const s of all.screens) {
    for (const t of s.triggers ?? []) {
      for (const [k, v] of Object.entries(t.tests)) if (v === false) fails.push(`${s.role ?? '-'} ${s.path} | ${t.kind} "${t.label}" | ${k}`);
      // 테두리 색은 조건 칩과 목록 트리거(입력 부품)만 비교한다. 메뉴 단추는 버튼 모양이라 기준이 다르다
      const exp = t.kind === '칩' || t.kind === '목록' || t.kind === '기간 달력' ? config.tokens ?? {} : {};
      if (exp.inputBorderColor && t.style.closed && t.style.closed.border !== exp.inputBorderColor) fails.push(`${s.role ?? '-'} ${s.path} | ${t.kind} "${t.label}" | 닫힘 테두리 ${t.style.closed.border} (기대 ${exp.inputBorderColor})`);
      if (exp.focusBorderColor && t.style.open && t.style.open.border !== exp.focusBorderColor) fails.push(`${s.role ?? '-'} ${s.path} | ${t.kind} "${t.label}" | 열림 테두리 ${t.style.open.border} (기대 ${exp.focusBorderColor})`);
    }
    for (const d of s.dialogs ?? []) for (const [k, v] of Object.entries(d.tests)) if (v === false) fails.push(`${s.role ?? '-'} ${s.path} | 덮는 창 "${d.opener}" | ${k}`);
    for (const x of s.sameDay ?? []) if (x.result === false) fails.push(`${s.role ?? '-'} ${s.path} | 기간 달력 "${x.label}" | 같은 날 두 번`);
    for (const x of s.searches ?? []) if (x.result === false) fails.push(`${s.role ?? '-'} ${s.path} | 검색 칸 "${x.label}" | Esc로 비움`);
  }
  L.push('## 1. 실패', '');
  if (fails.length === 0) L.push('없음(잴 수 있었던 것 기준. 못 잰 것은 3절).');
  else L.push('| 역할 화면 | 부품 | 항목 |', '| --- | --- | --- |', ...fails.map((f) => `| ${f} |`));
  if (fails.some((f) => /FocusReturn/.test(f))) {
    L.push('', '덮는 창 포커스 복귀가 일부 화면에서만 실패하면 StrictMode 함정일 수 있다. --strict-off로 다시 재서 원인을 가른다(스크립트 머리 메모).');
  }
  L.push('', '## 2. 화면별 요약', '', '| 역할 | 화면 | 상태 | 떠 있는 창 | 덮는 창 | 검색 칸 | 페이지 오류 |', '| --- | --- | --- | --- | --- | --- | --- |');
  for (const s of all.screens) L.push(`| ${s.role ?? '-'} | ${s.path} | ${s.status} | ${(s.triggers ?? []).length} | ${(s.dialogs ?? []).length} | ${(s.searches ?? []).length} | ${(s.pageErrors ?? []).length} |`);
  L.push('', '## 3. 못 잰 것', '');
  const un = all.screens.flatMap((s) => [...(s.unmeasured ?? []).map((u) => `${s.role ?? '-'} ${s.path}: ${u}`), ...(s.triggers ?? []).flatMap((t) => t.notes.map((n) => `${s.role ?? '-'} ${s.path} ${t.kind} "${t.label}": ${n}`))]);
  for (const x of all.skipped) un.push(`${x.path}: ${x.reason}`);
  L.push(...(un.length ? un.map((u) => `- ${u}`) : ['없음']));
  L.push('', '## 4. 부품별 결과', '', '| 역할 화면 | 부품 | 열림 | 바깥 | body Esc | 창 안 Esc | 포커스 복귀 | 초기화 |', '| --- | --- | --- | --- | --- | --- | --- | --- |');
  for (const s of all.screens) for (const t of s.triggers ?? []) L.push(`| ${s.role ?? '-'} ${s.path} | ${t.kind} "${t.label}" | ${mark(t.tests.open)} | ${mark(t.tests.outside)} | ${mark(t.tests.bodyEsc)} | ${mark(t.tests.innerEsc)} | ${mark(t.tests.focusReturn)} | ${mark(t.tests.reset)} |`);
  L.push('', '이 점검은 스크립트가 흉내 낸 입력이다. 실제 한글 입력기, 터치, 화면 읽기 프로그램은 따로 확인하고 보고에 구별해 적는다.');
  return L.join('\n') + '\n';
}

// ---------- 실행 ----------
await ensureServer(config.devServer, '개발 서버');
const viewport = config.widths?.find((w) => w.name === 'wide') ?? { width: 1440, height: 900 };
const all = { startedAt: new Date().toISOString(), base: config.devServer.baseUrl, viewport: `${viewport.width}x${viewport.height}`, strictOff: values['strict-off'], screens: [], skipped };
let browser;
try {
  browser = await chromium.launch();
  await mkdir(outDir, { recursive: true });
  const roles = [...new Set(routes.flatMap((r) => rolesFor(config, r)))].filter((r) => !values.role || r === values.role);
  for (const role of roles.length ? roles : [null]) {
    const context = await browser.newContext({ viewport: { width: viewport.width, height: viewport.height }, locale: config.project?.language === 'ko' ? 'ko-KR' : undefined });
    await applyPersona(config, context, role);
    const probe = config.strictModeProbe;
    if (values['strict-off']) {
      if (!probe?.urlPattern) fail('--strict-off에는 설정 strictModeProbe { urlPattern, find, replace }가 필요합니다.');
      await context.route(new RegExp(probe.urlPattern), async (route) => {
        const res = await route.fetch();
        const body = (await res.text()).replace(probe.find, probe.replace);
        await route.fulfill({ response: res, body });
      });
    }
    let page = await context.newPage();
    for (const route of routes.filter((r) => rolesFor(config, r).includes(role))) {
      const t0 = Date.now();
      let s;
      try {
        s = await withTimeout(auditScreen(page, route, role), Number(values['screen-timeout']) * 1000);
      } catch {
        s = { role, path: route.path, status: '시간 초과', unmeasured: [`${values['screen-timeout']}초 넘어 건너뜀`] };
        await page.close().catch(() => {});
        page = await context.newPage();
      }
      s.ms = Date.now() - t0;
      all.screens.push(s);
      console.log(role ?? '-', route.path, s.status, `${s.ms}ms`, '떠 있는 창', (s.triggers ?? []).length, '덮는 창', (s.dialogs ?? []).length);
      await writeFile(join(outDir, 'behavior.json'), JSON.stringify(all, null, 2));
    }
    await context.close();
  }
} finally {
  await browser?.close();
  stopServers();
}
all.finishedAt = new Date().toISOString();
await writeFile(join(outDir, 'behavior.json'), JSON.stringify(all, null, 2));
await writeFile(join(outDir, 'behavior.md'), toMarkdown(all));
console.log(`결과: ${outDir}`);
