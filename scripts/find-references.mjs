#!/usr/bin/env node
// 디자인 레퍼런스 후보 목록을 받는다(skills/design-reference). 페이지 하나를 읽어 제목과 주소만 낸다.
// 캡처는 받지 않는다. 저장소에는 링크만 둔다(skills/design-reference 4절).
//
//   node design-harness/scripts/find-references.mjs --source landingfolio --category saas
//   node design-harness/scripts/find-references.mjs --source landingfolio --component hero
//   node design-harness/scripts/find-references.mjs --source wwit --tag finance
//   node design-harness/scripts/find-references.mjs --source wwit --query 결제          (RSS 전체에서 제목으로 찾기)
//   --limit <n>   낼 후보 수(기본 20)    --json   JSON으로 낸다    --file <html|xml>   받지 않고 이 파일을 읽는다(시험용)
import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';

const { values } = parseArgs({
  options: {
    source: { type: 'string' },
    category: { type: 'string' },
    component: { type: 'string' },
    tag: { type: 'string' },
    query: { type: 'string' },
    limit: { type: 'string', default: '20' },
    json: { type: 'boolean', default: false },
    file: { type: 'string' },
  },
});

const SOURCES = {
  landingfolio: {
    base: 'https://www.landingfolio.com',
    page: (v) => (v.component ? `/components/${v.component}` : v.category ? `/inspiration/landing-page/${v.category}` : '/inspiration/landing-page'),
    parse: (text, v) => (v.component ? parseLandingfolioComponents(text, v.component) : parseLandingfolio(text)),
  },
  wwit: {
    base: 'https://wwit.design',
    page: (v) => (v.tag ? `/tag/${v.tag}` : '/feed.xml'),
    parse: (text, v) => (v.tag || !text.includes('<rss') ? parseWwitPage(text) : parseWwitFeed(text)),
  },
};

const src = SOURCES[values.source];
if (!src) {
  console.error(`출처를 고른다: --source ${Object.keys(SOURCES).join(' | ')}`);
  process.exit(2);
}
const limit = Number(values.limit);
if (!Number.isInteger(limit) || limit <= 0) {
  console.error(`--limit는 양의 정수다: ${values.limit}`);
  process.exit(2);
}
for (const key of ['category', 'component', 'tag']) {
  if (values[key] && !/^[a-z0-9-]+$/.test(values[key])) {
    console.error(`--${key}는 소문자, 숫자, 하이픈만 쓴다: ${values[key]}`);
    process.exit(2);
  }
}

const url = `${src.base}${src.page(values)}`;
let text;
if (values.file) text = readFileSync(values.file, 'utf8');
else {
  // 받을 때 사용자 정보를 보내지 않는다. 일반 이름만 쓴다
  const res = await fetch(url, { headers: { 'user-agent': 'design-harness-reference-finder' } });
  if (!res.ok) {
    console.error(`받지 못했다: ${url} (${res.status})`);
    process.exit(1);
  }
  text = await res.text();
}

const decode = (s) => s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/<!\[CDATA\[|\]\]>/g, '').trim();
const absolute = (href) => new URL(href.replace(/^\/\//, '/'), src.base).href.replace(/([^:])\/\/+/g, '$1/');

let items = src.parse(text, values).map((it) => ({ ...it, url: absolute(it.url), source: values.source }));
const seen = new Set();
// 컴포넌트 페이지는 여러 후보가 같은 주소를 가리키므로 주소와 제목을 함께 본다
const keyOf = (it) => (values.component ? `${it.url} ${it.title}` : it.url);
items = items.filter((it) => !seen.has(keyOf(it)) && seen.add(keyOf(it)));
if (values.query) {
  const q = values.query.toLowerCase();
  items = items.filter((it) => `${it.title} ${it.url} ${(it.tags ?? []).join(' ')}`.toLowerCase().includes(q));
}
items = items.slice(0, limit);

if (values.json) console.log(JSON.stringify({ from: values.file ? values.file : url, items }, null, 2));
else {
  console.log(`레퍼런스 후보 (${values.source}, ${values.file ? values.file : url}) ${items.length}개`);
  for (const it of items) console.log(`- ${it.title}${it.date ? ` (${it.date})` : ''}${it.tags?.length ? ` [${it.tags.join(', ')}]` : ''}\n  ${it.url}`);
  if (!items.length) console.log('후보가 없다. 다른 분류나 낱말로 다시 찾는다.');
}

// Landingfolio: 사례 상세(/inspiration/post/<이름>) 링크. 제목은 링크 글이나 이름에서
function parseLandingfolio(html) {
  const out = [];
  for (const m of html.matchAll(/<a[^>]+href="(\/inspiration\/post\/[a-z0-9-]+)"[^>]*>([\s\S]*?)<\/a>/g)) {
    const label = decode(m[2].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' '));
    const slug = m[1].split('/').pop();
    out.push({ title: label && label.length < 80 ? label : slug.replace(/-/g, ' '), url: m[1] });
  }
  return out;
}

// Landingfolio 컴포넌트 페이지: 상세 링크가 없고 사례 이름이 캡처 파일 이름에 있다(…/components/<번호>-<이름>-<n>.jpg).
// 캡처 주소는 내지 않고, 이름과 컴포넌트 페이지 주소만 낸다
function parseLandingfolioComponents(html, component) {
  const names = [...html.matchAll(/imgix\.net\/components\/\d+-([a-z0-9-]+?)-\d+\.(?:jpg|png|webp)/g)].map((m) => m[1]);
  return [...new Set(names)].map((name) => ({ title: `${name.replace(/-/g, ' ')} (${component})`, url: `/components/${component}` }));
}

// What Was IT 분야 페이지: 날짜 경로(/YYYY/MM/DD/<앱>/) 링크
function parseWwitPage(html) {
  const out = [];
  for (const m of html.matchAll(/<a[^>]+href="((?:https?:\/\/wwit\.design)?\/+\d{4}\/\d{2}\/\d{2}\/[^"/]+\/?)"[^>]*>([\s\S]*?)<\/a>/g)) {
    // 카드에는 제목, 분야, 날짜, 회사가 함께 있다. 제목 칸과 분야 칸만 읽고, 주석 처리된 칸과 빈 링크는 뺀다
    const card = m[2].replace(/<!--[\s\S]*?-->/g, '');
    const field = (cls) => decode((card.match(new RegExp(`class="${cls}"[^>]*>([\\s\\S]*?)</div>`))?.[1] ?? '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' '));
    const title = field('c-post-card__title');
    if (!title) continue;
    const tags = field('c-post-card__tags').split(' ').filter(Boolean);
    const date = m[1].match(/(\d{4})\/(\d{2})\/(\d{2})/);
    out.push({ title, url: m[1], date: date ? `${date[1]}-${date[2]}-${date[3]}` : undefined, ...(tags.length ? { tags } : {}) });
  }
  return out;
}

// What Was IT RSS: 글 제목, 주소, 날짜, 분류
function parseWwitFeed(xml) {
  return [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].map(([, it]) => {
    const pick = (tag) => decode(it.match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`))?.[1] ?? '');
    const date = new Date(pick('pubDate'));
    return {
      title: pick('title'),
      url: pick('link'),
      date: Number.isNaN(date.getTime()) ? undefined : date.toISOString().slice(0, 10),
      tags: [...it.matchAll(/<category>([\s\S]*?)<\/category>/g)].map((c) => decode(c[1])),
    };
  });
}
