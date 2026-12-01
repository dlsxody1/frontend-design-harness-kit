import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// 레퍼런스 후보 찾기(find-references)를 사이트 대신 꾸민 페이지로 돌린다. 실제 사이트 글은 저장소에 두지 않는다.
const script = fileURLToPath(new URL('../find-references.mjs', import.meta.url));
const dir = mkdtempSync(join(tmpdir(), 'design-refs-'));
const file = (name, text) => {
  writeFileSync(join(dir, name), text);
  return join(dir, name);
};
const run = (...args) => {
  const r = spawnSync(process.execPath, [script, '--json', ...args], { encoding: 'utf8' });
  return { status: r.status, out: r.status === 0 ? JSON.parse(r.stdout) : null, err: r.stderr };
};

test.after(() => rmSync(dir, { recursive: true, force: true }));

test('Landingfolio 업종 페이지: 사례 상세 링크와 이름을 낸다', () => {
  const html = `<a href="/inspiration/post/alpha-app"><img src="data:image/svg+xml,x"></a><a href="/inspiration/post/beta-tool">Beta Tool</a><a href="/inspiration/post/alpha-app">again</a><a href="/blog">blog</a>`;
  const { status, out } = run('--source', 'landingfolio', '--category', 'saas', '--file', file('lf.html', html));
  assert.equal(status, 0);
  assert.deepEqual(out.items.map((i) => i.url), ['https://www.landingfolio.com/inspiration/post/alpha-app', 'https://www.landingfolio.com/inspiration/post/beta-tool']);
  assert.equal(out.items[0].title, 'alpha app', '링크 글이 없으면 이름에서 제목을 만든다');
  assert.equal(out.items[1].title, 'Beta Tool');
});

test('Landingfolio 컴포넌트 페이지: 캡처 주소는 내지 않고 이름과 페이지 주소만 낸다', () => {
  const html = `<img src="https://landingfoliocom.imgix.net/components/111-prointro-0.jpg?w=1000"><img src="https://landingfoliocom.imgix.net/components/222-lindy-0.jpg"><img src="https://landingfoliocom.imgix.net/components/333-lindy-1.jpg">`;
  const { out } = run('--source', 'landingfolio', '--component', 'hero', '--file', file('hero.html', html));
  assert.deepEqual(out.items.map((i) => i.title), ['prointro (hero)', 'lindy (hero)']);
  assert.ok(out.items.every((i) => i.url === 'https://www.landingfolio.com/components/hero'));
  assert.ok(!JSON.stringify(out).includes('imgix'), '캡처 주소를 내지 않는다');
});

test('What Was IT 분야 페이지: 카드의 제목과 분야만 읽고 날짜를 붙인다', () => {
  const card = (path, title, tag) => `<a href="${path}"><div class="c-post-card__title">${title}</div><div class="c-post-card__tags"> ${tag} </div><!-- <div class="c-post-card__meta">15 Feb 2025 회사</div> --></a>`;
  const html = card('/2025/02/15/pay/', '페이 앱', '금융') + card('/2021/02/16/bank/', '은행 앱', '금융') + '<a href="/2020/01/01/empty/">--></a>';
  const { out } = run('--source', 'wwit', '--tag', 'finance', '--file', file('tag.html', html));
  assert.deepEqual(out.items.map((i) => [i.title, i.date, i.tags.join()]), [['페이 앱', '2025-02-15', '금융'], ['은행 앱', '2021-02-16', '금융']]);
});

test('What Was IT RSS: 제목, 주소, 날짜, 분류를 내고 --query로 거른다', () => {
  const xml = `<rss><channel><item><title>결제 앱</title><link>https://wwit.design//2025/03/15/pay/</link><pubDate>Sat, 15 Mar 2025 12:00:00 +0000</pubDate><category>커머스</category></item><item><title>알람 앱</title><link>https://wwit.design//2025/04/06/alarm/</link><pubDate>Sun, 06 Apr 2025 12:00:00 +0000</pubDate></item></channel></rss>`;
  const { out } = run('--source', 'wwit', '--query', '결제', '--file', file('feed.xml', xml));
  assert.equal(out.items.length, 1);
  assert.deepEqual([out.items[0].title, out.items[0].url, out.items[0].date, out.items[0].tags[0]], ['결제 앱', 'https://wwit.design/2025/03/15/pay/', '2025-03-15', '커머스']);
});

test('잘못된 입력은 받지 않는다(출처, 분류 이름, 개수)', () => {
  assert.equal(run('--source', 'nowhere').status, 2);
  assert.equal(run('--source', 'landingfolio', '--category', '../admin').status, 2);
  assert.equal(run('--source', 'wwit', '--limit', 'abc').status, 2);
});
