import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { assignRoles, contrast, ensureContrast, rolesToCss, splitCode } from '../lib/palette.mjs';

// 디자인 상담의 색 차례(find-palettes): 팔레트에 역할을 붙이고 대비를 맞추는 계산과, 태그 페이지를 읽는 스크립트를 본다.
const scripts = fileURLToPath(new URL('..', import.meta.url));
let dir;
before(() => {
  dir = mkdtempSync(join(tmpdir(), 'design-palette-'));
});
after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }));

test('팔레트 코드: 24자리 hex를 4색으로 나누고, 꼴이 다르면 null', () => {
  assert.deepEqual(splitCode('fbebdaf8bed7c092ad92745b'), ['#fbebda', '#f8bed7', '#c092ad', '#92745b']);
  assert.equal(splitCode('fbebda'), null);
  assert.equal(splitCode('zzzzzzf8bed7c092ad92745b'), null);
});

test('역할 붙이기: 어떤 팔레트든 결과는 대비 기준(본문 4.5:1, 주색 3:1, 주색 위 글자 4.5:1)을 넘는다', () => {
  const palettes = [
    ['#fbebda', '#f8bed7', '#c092ad', '#92745b'], // 연한 색이 많은 팔레트
    ['#ff9808', '#eccea8', '#a98585', '#494848'], // 쨍한 주황
    ['#e0f7fa', '#b2ebf2', '#80deea', '#4dd0e1'], // 모두 밝은 색
    ['#28301c', '#323d25', '#9a7e3b', '#d2cf9a'],
  ];
  for (const p of palettes) {
    for (const mode of ['light', 'dark']) {
      const r = assignRoles(p, { mode });
      assert.ok(r.checks.every((c) => c.ok), `${p.join(' ')} ${mode}: ${JSON.stringify(r.checks.filter((c) => !c.ok))}`);
    }
  }
});

test('역할 붙이기: 연한 색을 주색으로 맞출 때 쨍한 색으로 바꾸지 않고, 브랜드 주색을 정하면 그 색을 쓴다', () => {
  const r = assignRoles(['#fbebda', '#f8bed7', '#c092ad', '#92745b']);
  const [h, s] = (() => {
    const [R, G, B] = r.roles.primary.slice(1).match(/../g).map((x) => parseInt(x, 16) / 255);
    const max = Math.max(R, G, B);
    const min = Math.min(R, G, B);
    const l = (max + min) / 2;
    return [0, max === min ? 0 : (max - min) / (l > 0.5 ? 2 - max - min : max + min)];
  })();
  assert.ok(s < 0.5, `주색 ${r.roles.primary}의 채도가 원래 팔레트보다 크게 높아지면 안 된다(${s.toFixed(2)})`);
  assert.ok(r.adjusted.some((a) => a.role === 'primary'), '바꾼 색은 adjusted에 남긴다');
  const brand = assignRoles(['#0b3d91', '#f2a541', '#f7f4ea', '#1d1d1f'], { primary: '#0b3d91' });
  assert.equal(brand.roles.primary, '#0b3d91');
  assert.equal(brand.roles.canvas, '#f7f4ea');
});

test('대비 맞추기와 토큰 CSS', () => {
  const fixed = ensureContrast('#f8bed7', '#ffffff', 4.5, '#3a2a20');
  assert.ok(contrast(fixed, '#ffffff') >= 4.5);
  assert.equal(ensureContrast('#111111', '#ffffff', 4.5), '#111111', '이미 넘으면 그대로');
  const css = rolesToCss({ canvas: '#ffffff', ink: '#111111', primary: '#0b3d91' }, { canvas: '--background', ink: '--foreground', primary: '--color-primary', surface: null });
  assert.equal(css, ':root {\n  --background: #ffffff;\n  --foreground: #111111;\n  --color-primary: #0b3d91;\n}');
  assert.throws(() => assignRoles(['#ffffff']), /둘 이상/);
});

let hasBrowser = false;
try {
  const { chromium } = await import('@playwright/test');
  hasBrowser = existsSync(chromium.executablePath());
} catch {
  hasBrowser = false;
}

test('find-palettes: 태그 페이지가 스크립트로 그린 목록을 읽어 견본, 화면 비교 변형, 결과 JSON을 쓴다', { skip: !hasBrowser && 'Playwright chromium 없음' }, async () => {
  // Color Hunt처럼 페이지를 연 뒤 스크립트가 목록을 그린다
  const page = `<!doctype html><html><body><div class="feed"></div><script>setTimeout(() => {
    const feed = document.querySelector('.feed');
    for (const [code, likes] of [['fbebdaf8bed7c092ad92745b', '314'], ['28301c323d259a7e3bd2cf9a', '583'], ['fbebdaf8bed7c092ad92745b', '314'], ['bad', '1']]) {
      const d = document.createElement('div'); d.className = 'item'; d.setAttribute('data-code', code); d.innerHTML = '<div class="like">' + likes + '</div>'; feed.appendChild(d);
    }
  }, 200);</script></body></html>`;
  const server = createServer((req, res) => (req.url === '/palettes/warm' ? res.writeHead(200, { 'content-type': 'text/html' }).end(page) : res.writeHead(404).end()));
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const r = await new Promise((ok) => {
      const child = spawn(process.execPath, [join(scripts, 'find-palettes.mjs'), '--tag', 'warm', '--limit', '5', '--base', base, '--name', 't', '--colors', '#0b3d91,#f2a541,#f7f4ea', '--primary', '#0b3d91'], { cwd: dir });
      let out = '';
      let err = '';
      child.stdout.on('data', (d) => (out += d));
      child.stderr.on('data', (d) => (err += d));
      child.on('close', (status) => ok({ status, out, err }));
    });
    assert.equal(r.status, 0, r.out + r.err);
    const outDir = join(dir, '.design-review/palettes-t');
    const json = JSON.parse(readFileSync(join(outDir, 'palettes.json'), 'utf8'));
    assert.equal(json.results.length, 3, '사용자 색 1 + 겹침과 잘못된 코드를 뺀 Color Hunt 2');
    assert.equal(json.results[0].roles.primary, '#0b3d91');
    assert.equal(json.results[1].url, `${base}/palette/fbebdaf8bed7c092ad92745b`);
    assert.equal(json.results[1].likes, 314);
    const variants = JSON.parse(readFileSync(join(outDir, 'variants.json'), 'utf8'));
    assert.equal(variants[0].css, '', '첫 변형은 지금 모양');
    assert.match(variants[1].css, /--color-primary: #0b3d91;/);
    const html = readFileSync(join(outDir, 'palettes.html'), 'utf8');
    assert.match(html, /주색 위 글자/);
    assert.match(html, /원본<\/a>/);
  } finally {
    server.close();
  }
});
