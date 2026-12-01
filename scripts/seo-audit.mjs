// 검색 노출 점검(rules/seo.md G1~G4): 경로마다 <head>의 메타데이터와 제목 구조, 구조화 데이터, 사이트의 robots.txt와 sitemap.xml을 잰다.
// 설정 frontend.seo가 true인 프로젝트에서 쓴다. claude-seo 플러그인 없이 돈다. 결과는 <outDir>/seo-<이름>/seo.json과 seo.md.
//
//   node design-harness/scripts/seo-audit.mjs                      설정 routes의 경로를 개발 서버(또는 next start)에서 연다
//   node design-harness/scripts/seo-audit.mjs --route '^/products'
//   node design-harness/scripts/seo-audit.mjs --file out/index.html --file out/about.html   고정 HTML만 본다(서버 없이, robots와 sitemap은 보지 않는다)
//
// 기준: 설정 seo.title, seo.description의 [최소, 최대] 글자 수, project.language. 실패가 하나라도 있으면 끝 상태 1로 끝난다.
// Next.js 메타데이터는 서버가 그린다. 운영 빌드(next build && next start)에서 재는 것이 정확하다. 개발 서버에서 쟀으면 보고에 적는다.
import { existsSync, readFileSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, relative, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { chromium } from '@playwright/test';
import { applyPersona, ensureServer, fail, loadConfig, resolveRoutes, stamp, stopServers, urlFor, settle } from './lib/harness.mjs';

const { values } = parseArgs({
  options: {
    route: { type: 'string' },
    file: { type: 'string', multiple: true, default: [] },
    name: { type: 'string' },
    config: { type: 'string' },
  },
});
// --file 모드는 설정 파일이 없어도 돈다(시험과 정적 내보내기)
const config = values.file.length && !existsSync(resolve(values.config ?? process.env.HARNESS_CONFIG ?? 'harness.config.json')) ? {} : loadConfig(values.config);
const [titleMin, titleMax] = config.seo?.title ?? [10, 60];
const [descMin, descMax] = config.seo?.description ?? [50, 160];
const lang = config.project?.language ?? 'ko';
const outDir = resolve(config.project?.outDir ?? '.design-review', `seo-${values.name ?? stamp()}`);

// 브라우저 안: head와 본문 구조
function readHead() {
  const meta = (sel) => document.querySelector(sel)?.getAttribute('content')?.trim() ?? null;
  const ld = [...document.querySelectorAll('script[type="application/ld+json"]')].map((s) => {
    try {
      const data = JSON.parse(s.textContent);
      const types = (Array.isArray(data) ? data : data['@graph'] ?? [data]).map((d) => d?.['@type']).flat().filter(Boolean);
      return { ok: true, types };
    } catch (e) {
      return { ok: false, error: e.message };
    }
  });
  return {
    title: document.title?.trim() || null,
    description: meta('meta[name="description"]'),
    canonical: document.querySelector('link[rel="canonical"]')?.getAttribute('href') ?? null,
    og: { title: meta('meta[property="og:title"]'), description: meta('meta[property="og:description"]'), image: meta('meta[property="og:image"]'), url: meta('meta[property="og:url"]') },
    twitterCard: meta('meta[name="twitter:card"]'),
    lang: document.documentElement.getAttribute('lang'),
    robots: meta('meta[name="robots"]'),
    h1: document.querySelectorAll('h1').length,
    jsonLd: ld,
  };
}

function judge(head) {
  const fails = [];
  const warns = [];
  const len = (s) => [...(s ?? '')].length;
  if (!head.title) fails.push({ id: 'G1', what: 'title 없음' });
  else if (len(head.title) < titleMin || len(head.title) > titleMax) fails.push({ id: 'G1', what: `title 길이 ${len(head.title)}자(기준 ${titleMin}~${titleMax})` });
  if (!head.description) fails.push({ id: 'G1', what: 'description 없음' });
  else if (len(head.description) < descMin || len(head.description) > descMax) fails.push({ id: 'G1', what: `description 길이 ${len(head.description)}자(기준 ${descMin}~${descMax})` });
  if (!head.canonical) fails.push({ id: 'G1', what: 'canonical 없음' });
  else if (!/^https?:\/\//.test(head.canonical)) warns.push({ id: 'G1', what: `canonical이 절대 주소가 아님: ${head.canonical}` });
  const missingOg = Object.entries(head.og).filter(([, v]) => !v).map(([k]) => `og:${k}`);
  if (missingOg.length) fails.push({ id: 'G1', what: `Open Graph 빠짐: ${missingOg.join(', ')}` });
  if (!head.twitterCard) fails.push({ id: 'G1', what: 'twitter:card 없음' });
  if (!head.lang) fails.push({ id: 'G1', what: '<html lang> 없음' });
  else if (!head.lang.toLowerCase().startsWith(lang)) fails.push({ id: 'G1', what: `<html lang="${head.lang}">가 설정 언어(${lang})와 다름` });
  if (head.robots && /noindex/i.test(head.robots)) warns.push({ id: 'G1', what: `robots: ${head.robots}(공개 경로면 색인을 허용해야 한다)` });
  if (head.h1 !== 1) fails.push({ id: 'G3', what: `h1이 ${head.h1}개(하나여야 한다)` });
  const badLd = head.jsonLd.filter((l) => !l.ok);
  if (badLd.length) fails.push({ id: 'G3', what: `JSON-LD를 읽지 못함: ${badLd.map((l) => l.error).join('; ')}` });
  if (head.jsonLd.length === 0) warns.push({ id: 'G3', what: '구조화 데이터(JSON-LD) 없음' });
  return { fails, warns };
}

const pages = [];
const site = {};
let browser;
try {
  browser = await chromium.launch();
  if (values.file.length) {
    const page = await browser.newPage();
    for (const f of values.file) {
      const abs = resolve(f);
      if (!existsSync(abs)) fail(`파일이 없습니다: ${abs}`);
      await page.setContent(readFileSync(abs, 'utf8'), { waitUntil: 'domcontentloaded' });
      // 경로 이름은 파일 이름만이 아니라 상대 경로다(out/index.html과 out/blog/index.html을 가른다)
      pages.push({ path: relative(process.cwd(), abs).split(/[\\/]/).join('/'), file: f, head: await page.evaluate(readHead) });
    }
  } else {
    const { routes } = resolveRoutes(config, values.route);
    if (routes.length === 0) fail('잴 화면이 없습니다. 설정 routes와 --route를 보세요.');
    await ensureServer(config.devServer, '개발 서버');
    const context = await browser.newContext();
    await applyPersona(config, context, null);
    const page = await context.newPage();
    for (const route of routes) {
      try {
        await page.goto(urlFor(config, route.url, null), { waitUntil: 'load' });
        await settle(page);
        pages.push({ path: route.path, head: await page.evaluate(readHead) });
      } catch (e) {
        pages.push({ path: route.path, error: e.message.split('\n')[0] });
      }
    }
    // G4: robots.txt와 sitemap.xml
    for (const [key, path] of [['robots', '/robots.txt'], ['sitemap', '/sitemap.xml']]) {
      const res = await context.request.get(new URL(path, config.devServer.baseUrl).toString()).catch((e) => ({ status: () => 0, text: async () => e.message }));
      site[key] = { status: res.status(), body: (await res.text()).slice(0, 2000) };
    }
  }
} finally {
  await browser?.close();
  stopServers();
}

for (const p of pages) if (p.head) Object.assign(p, judge(p.head));
// 경로 사이 중복(G1)
for (const key of ['title', 'description']) {
  const seen = new Map();
  for (const p of pages.filter((x) => x.head?.[key])) seen.set(p.head[key], [...(seen.get(p.head[key]) ?? []), p.path]);
  for (const [value, paths] of seen) if (paths.length > 1) for (const p of pages.filter((x) => paths.includes(x.path))) p.fails.push({ id: 'G1', what: `${key}가 ${paths.length}개 경로에서 같음: "${value.slice(0, 40)}"` });
}
const siteFails = [];
if (site.robots) {
  if (site.robots.status !== 200) siteFails.push({ id: 'G4', what: `/robots.txt 응답 ${site.robots.status}` });
  else if (!/^sitemap:/im.test(site.robots.body)) siteFails.push({ id: 'G4', what: '/robots.txt에 Sitemap 주소가 없음' });
}
if (site.sitemap) {
  if (site.sitemap.status !== 200) siteFails.push({ id: 'G4', what: `/sitemap.xml 응답 ${site.sitemap.status}` });
  else if (!/<(urlset|sitemapindex)\b/.test(site.sitemap.body)) siteFails.push({ id: 'G4', what: '/sitemap.xml이 sitemap 꼴이 아님' });
}

const failedPages = pages.filter((p) => p.error || p.fails?.length);
const L = ['# 검색 노출 점검 결과', '', `- 기준: title ${titleMin}~${titleMax}자, description ${descMin}~${descMax}자, 언어 ${lang}${values.file.length ? ', 고정 HTML 모드(robots와 sitemap은 보지 않음)' : ''}`, ''];
L.push('| 경로 | title | description | canonical | og | h1 | JSON-LD | 실패 |', '| --- | --- | --- | --- | --- | --- | --- | --- |');
for (const p of pages) {
  if (p.error) L.push(`| ${p.path} | 오류: ${p.error} | | | | | | |`);
  else {
    const h = p.head;
    L.push(`| ${p.path} | ${h.title ? `${[...h.title].length}자` : '없음'} | ${h.description ? `${[...h.description].length}자` : '없음'} | ${h.canonical ? '있음' : '없음'} | ${Object.values(h.og).filter(Boolean).length}/4 | ${h.h1} | ${h.jsonLd.map((l) => (l.ok ? l.types.join('+') || '?' : '오류')).join(', ') || '없음'} | ${p.fails.length} |`);
  }
}
for (const p of failedPages.filter((x) => !x.error)) L.push('', `## ${p.path}`, '', ...p.fails.map((f) => `- ${f.id} ${f.what}`), ...p.warns.map((w) => `- 참고 ${w.id} ${w.what}`));
if (siteFails.length || site.robots) L.push('', '## 사이트', '', ...(siteFails.length ? siteFails.map((f) => `- ${f.id} ${f.what}`) : ['- robots.txt와 sitemap.xml 통과']));
L.push('', '고칠 방법은 rules/seo.md에 있다. 메타 값은 lib/seo.ts 한 곳에서 만든다(G2).');
await mkdir(outDir, { recursive: true });
await writeFile(join(outDir, 'seo.json'), JSON.stringify({ createdAt: new Date().toISOString(), pages, site, siteFails }, null, 2));
await writeFile(join(outDir, 'seo.md'), L.join('\n') + '\n');
for (const p of pages) console.log(p.path, p.error ?? (p.fails.length ? `실패 ${p.fails.map((f) => f.what).join('; ')}` : '실패 없음'));
for (const f of siteFails) console.log(`사이트 실패 ${f.what}`);
console.log(`결과: ${outDir}`);
process.exit(failedPages.length || siteFails.length ? 1 : 0);
