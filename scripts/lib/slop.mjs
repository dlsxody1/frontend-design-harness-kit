// 디자인 안티패턴(rules/anti-patterns.md) 측정과 판정. slop-audit.mjs가 쓴다.
// measureSlop은 브라우저 안(page.evaluate)에서 돈다. 바깥 변수를 쓰지 않는다. judgeSlop은 node에서 돈다.

export const SLOP_DEFAULTS = { maxFontSizes: 7, maxFontWeights: 3, maxRadii: 4, maxShadowed: 6, maxCardDepth: 1, accentBorderPx: 3, maxIconLabelRatio: 0.5, maxCenteredBlocks: 2, maxPrimaryButtons: 1, colors: 'tokens' };

// 설정 tokens.file의 CSS에서 색 토큰을 잴 식을 뽑는다(--color-*). Tailwind 4 @theme와 :root 모두.
// Tailwind 4의 @theme inline(create-next-app 기본)은 실행 중에 --color-* 변수를 남기지 않는다. 그래서 토큰 이름과 함께
// 값이 가리키는 변수(--color-background: var(--background)의 --background)와 값 그대로의 색(#111)도 낸다.
// 결과에서 "--"로 시작하는 것은 변수 이름, 나머지는 색 값이다(measureSlop이 둘 다 잰다).
export function colorTokenNames(cssText) {
  const out = new Set();
  for (const m of cssText.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/(--color-[\w-]+)\s*:\s*([^;}]+)/g)) {
    out.add(m[1]);
    const value = m[2].trim();
    const refs = [...value.matchAll(/var\(\s*(--[\w-]+)/g)].map((r) => r[1]);
    for (const r of refs) out.add(r);
    if (!refs.length && value !== 'initial') out.add(value);
  }
  return [...out];
}

export function measureSlop({ tokenNames = [], exclude = '', accentBorderPx = 3, primaryButton = '' }) {
  const MAX_EXAMPLES = 5;
  const skip = (el) => Boolean(exclude) && Boolean(el.closest(exclude));
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return false;
    const cs = getComputedStyle(el);
    return cs.visibility !== 'hidden' && cs.display !== 'none' && Number(cs.opacity) > 0;
  };
  const path = (el) => {
    const parts = [];
    for (let e = el; e && e !== document.body && parts.length < 3; e = e.parentElement) {
      let p = e.tagName.toLowerCase();
      if (e.id) p += `#${e.id}`;
      else if (typeof e.className === 'string' && e.className.trim()) p += `.${e.className.trim().split(/\s+/).slice(0, 2).join('.')}`;
      parts.unshift(p);
    }
    const text = (el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 30);
    return text ? `${parts.join(' > ')} "${text}"` : parts.join(' > ');
  };
  const ownText = (el) => [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());

  // 색을 rgba 정수로 맞춘다(oklch, color-mix, 이름 색 모두 캔버스로)
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const rgba = (color) => {
    if (!color || color === 'transparent') return [0, 0, 0, 0];
    ctx.clearRect(0, 0, 1, 1);
    ctx.fillStyle = '#000';
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, 1, 1);
    const d = ctx.getImageData(0, 0, 1, 1).data;
    return [d[0], d[1], d[2], d[3]];
  };
  const probe = document.createElement('span');
  document.body.appendChild(probe);
  const tokens = [];
  // 풀리지 않는 변수(Tailwind 4 @theme inline, 쓰지 않은 토큰)는 상속한 글자색이 되어 토큰으로 잘못 들어간다.
  // 있을 수 없는 대체 색을 주고, 대체 색이 나오면 풀리지 않은 것으로 본다
  const SENTINEL = 'rgb(1, 2, 3)';
  for (const name of tokenNames) {
    const isVar = name.startsWith('--');
    if (!isVar && !CSS.supports('color', name)) continue;
    probe.style.color = '';
    probe.style.color = isVar ? `var(${name}, ${SENTINEL})` : name;
    const raw = getComputedStyle(probe).color;
    if (raw === SENTINEL) continue;
    const c = rgba(raw);
    if (c[3] > 0) tokens.push(c);
  }
  probe.remove();
  // 흰색과 검정, 투명은 토큰 밖으로 보지 않는다(브라우저 기본 바탕과 글자)
  const near = (a, b) => Math.abs(a[0] - b[0]) <= 3 && Math.abs(a[1] - b[1]) <= 3 && Math.abs(a[2] - b[2]) <= 3;
  const BASE = [[255, 255, 255], [0, 0, 0]];
  const onToken = (c) => c[3] === 0 || BASE.some((b) => near(b, c)) || tokens.some((t) => near(t, c));

  const shadowVisible = (value) => {
    if (!value || value === 'none') return false;
    return value.split(/,(?![^(]*\))/).some((s) => {
      const color = s.match(/(rgba?|oklch|oklab|hsla?|color)\([^)]*\)|#[0-9a-f]{3,8}/i)?.[0] ?? 'black';
      const lengths = (s.replace(/(rgba?|oklch|oklab|hsla?|color)\([^)]*\)/gi, '').match(/-?[\d.]+px/g) ?? []).map(parseFloat);
      return rgba(color)[3] > 0 && lengths.some((n) => n !== 0);
    });
  };
  // 줄무늬, 격자, 점선처럼 색이 딱 끊기는 무늬(1px 선을 그리는 흔한 방법)는 그라데이션 꾸밈이 아니다.
  // 바탕 그림의 그라데이션마다, 색이 바뀌는 자리가 모두 같은 위치의 두 정지점(딱 끊김)이면 무늬로 본다
  const splitTop = (str) => {
    const out = [];
    let depth = 0;
    let cur = '';
    for (const ch of str) {
      if (ch === '(') depth++;
      if (ch === ')') depth--;
      if (ch === ',' && depth === 0) {
        out.push(cur.trim());
        cur = '';
      } else cur += ch;
    }
    if (cur.trim()) out.push(cur.trim());
    return out;
  };
  const isPatternGradient = (layer) => {
    const g = layer.match(/^(repeating-)?(linear|radial|conic)-gradient\((.*)\)$/s);
    if (!g) return false;
    const stops = [];
    for (const part of splitTop(g[3])) {
      const color = part.match(/^((?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\([^)]*\)|#[0-9a-f]{3,8}|transparent|currentcolor|[a-z]+)/i)?.[0];
      if (!color || !CSS.supports('color', color)) continue; // 방향, 각도, 모양
      const pos = part.slice(color.length).trim().split(/\s+/).filter(Boolean);
      const c = rgba(getColor(color)).join(',');
      if (pos.length === 0) stops.push({ c, p: null });
      for (const p of pos) stops.push({ c, p });
    }
    if (stops.length < 2) return false;
    const zero = (p) => p != null && parseFloat(p) === 0;
    for (let i = 1; i < stops.length; i++) {
      const [a, b] = [stops[i - 1], stops[i]];
      if (a.c === b.c) continue;
      if (a.p == null || b.p == null) return false;
      if (a.p !== b.p && !zero(b.p)) return false;
    }
    return true;
  };
  // 정지점 색을 rgb로 맞춘다(계산된 값은 대개 이미 rgb지만 color(), oklch가 올 수 있다). 잴 때만 잠깐 붙인다
  const getColor = (c) => {
    const el = document.createElement('i');
    el.style.color = c;
    document.body.append(el);
    const out = getComputedStyle(el).color;
    el.remove();
    return out;
  };
  const gradientKind = (bg) => {
    const layers = splitTop(bg).filter((l) => l.includes('gradient('));
    if (layers.length === 0) return null;
    return layers.every(isPatternGradient) ? 'pattern' : 'gradient';
  };
  const hasBg = (cs) => rgba(cs.backgroundColor)[3] > 0 || cs.backgroundImage !== 'none';
  const allBorders = (cs) => ['Top', 'Right', 'Bottom', 'Left'].every((s) => parseFloat(cs[`border${s}Width`]) > 0 && cs[`border${s}Style`] !== 'none');

  const m = {
    gradient: [], gradientPattern: [], clipText: [], backdrop: [], accentBorder: [], shadowed: [], cardDepth: { max: 0, examples: [] },
    fontSizes: new Map(), fontWeights: new Map(), radii: new Map(), offTokenColors: new Map(), emoji: [], uppercaseLabel: [],
    iconLabels: { withIcon: 0, total: 0, examples: [] }, hoverTransform: [], centered: [], transitionAll: [],
  };
  const push = (list, el, extra) => {
    if (list.length < 200) list.push(extra ? `${path(el)} (${extra})` : path(el));
  };
  const tally = (map, key, el) => {
    if (!map.has(key)) map.set(key, []);
    const arr = map.get(key);
    if (arr.length < 2) arr.push(path(el));
  };
  const cardOf = new Map();
  const NOT_CARD = /^(input|select|textarea|button|img|svg|video|canvas|iframe|hr)$/;

  for (const el of document.body.querySelectorAll('*')) {
    if (skip(el) || !visible(el)) continue;
    const cs = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    const gk = cs.backgroundImage.includes('gradient(') ? gradientKind(cs.backgroundImage) : null;
    if (gk === 'gradient') push(m.gradient, el);
    else if (gk === 'pattern') push(m.gradientPattern, el);
    if (cs.backgroundClip === 'text' || cs.webkitBackgroundClip === 'text') push(m.clipText, el);
    if (cs.backdropFilter && cs.backdropFilter !== 'none') push(m.backdrop, el, cs.backdropFilter);
    // 한쪽만 굵은 색 막대(아래쪽은 탭 밑줄이 흔해 보지 않는다)
    const widths = { Top: parseFloat(cs.borderTopWidth), Right: parseFloat(cs.borderRightWidth), Bottom: parseFloat(cs.borderBottomWidth), Left: parseFloat(cs.borderLeftWidth) };
    for (const side of ['Left', 'Right', 'Top']) {
      const w = widths[side];
      if (w >= accentBorderPx && cs[`border${side}Style`] !== 'none' && rgba(cs[`border${side}Color`])[3] > 0 && Object.entries(widths).every(([s, v]) => s === side || v < w)) {
        push(m.accentBorder, el, `${side.toLowerCase()} ${w}px`);
        break;
      }
    }
    const shadow = shadowVisible(cs.boxShadow);
    if (shadow) push(m.shadowed, el);
    // 카드: 바탕이 있고 네 변 테두리나 그림자가 있는 큰 상자. 카드 안 카드의 깊이를 잰다
    if (!NOT_CARD.test(el.tagName.toLowerCase()) && r.width >= 120 && r.height >= 48 && hasBg(cs) && (allBorders(cs) || shadow)) {
      let depth = 1;
      for (let p = el.parentElement; p; p = p.parentElement) if (cardOf.has(p)) {
        depth = cardOf.get(p) + 1;
        break;
      }
      cardOf.set(el, depth);
      if (depth > m.cardDepth.max) m.cardDepth.max = depth;
      if (depth >= 2 && m.cardDepth.examples.length < MAX_EXAMPLES) m.cardDepth.examples.push(path(el));
    }
    const radius = parseFloat(cs.borderTopLeftRadius);
    if (radius > 0 && (hasBg(cs) || allBorders(cs))) tally(m.radii, cs.borderTopLeftRadius, el);
    if (cs.transitionProperty.split(',').some((p) => p.trim() === 'all') && cs.transitionDuration.split(',').some((d) => parseFloat(d) > 0)) push(m.transitionAll, el);

    const tag = el.tagName.toLowerCase();
    if (ownText(el)) {
      tally(m.fontSizes, cs.fontSize, el);
      tally(m.fontWeights, cs.fontWeight, el);
      if (cs.textTransform === 'uppercase' && parseFloat(cs.letterSpacing) > 0) push(m.uppercaseLabel, el, `letter-spacing ${cs.letterSpacing}`);
      const color = rgba(cs.color);
      if (tokens.length && !onToken(color)) tally(m.offTokenColors, `color ${cs.color}`, el);
      const blocky = /^(block|flex|grid|flow-root|list-item)$/.test(cs.display);
      if (blocky && cs.textAlign === 'center' && !/^(button|th|td|a|label|input|option|summary)$/.test(tag) && el.getAttribute('role') !== 'button' && !el.closest('table,[role=grid],[role=table],button')) push(m.centered, el);
    }
    if (tokens.length) {
      const bg = rgba(cs.backgroundColor);
      if (!onToken(bg)) tally(m.offTokenColors, `background ${cs.backgroundColor}`, el);
      for (const side of ['Top', 'Right', 'Bottom', 'Left']) {
        if (parseFloat(cs[`border${side}Width`]) > 0 && cs[`border${side}Style`] !== 'none') {
          const bc = rgba(cs[`border${side}Color`]);
          if (!onToken(bc)) {
            tally(m.offTokenColors, `border ${cs[`border${side}Color`]}`, el);
            break;
          }
        }
      }
    }
    // 아이콘이 붙은 이름표: 글이 있는 단추와 제목 가운데 아이콘(svg, img, 아이콘 글꼴)을 함께 가진 비율
    if (/^(button|h1|h2|h3)$/.test(tag) || el.getAttribute('role') === 'button') {
      const text = (el.textContent || '').trim();
      if (text) {
        m.iconLabels.total++;
        if (el.querySelector('svg,img,[class*="icon" i]')) {
          m.iconLabels.withIcon++;
          if (m.iconLabels.examples.length < MAX_EXAMPLES) m.iconLabels.examples.push(path(el));
        }
      }
    }
  }
  // 그림 문자(🚀 ✨ ✅). 글 표현이 기본인 기호(©, ↔)는 세지 않는다
  const EMOJI = /\p{Emoji_Presentation}|\p{Extended_Pictographic}️/u;
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const el = n.parentElement;
    if (!el || skip(el) || !visible(el) || /^(script|style)$/i.test(el.tagName)) continue;
    const hit = n.textContent.match(EMOJI);
    if (hit) push(m.emoji, el, hit[0]);
  }
  // :hover 규칙의 transform(scale, translate, rotate). 쓰이는 선택자만 센다. 다른 출처 시트는 읽을 수 없어 건너뛴다
  const seen = new Set();
  // Tailwind 4는 규칙을 중첩한다(.hover\:scale-105 { &:hover { @media (hover: hover) { scale: ... } } }).
  // 중첩된 &를 바깥 선택자로 풀어야 실제로 쓰인 요소를 찾을 수 있다. 풀지 않으면 '&:hover'가 '*'가 되어 모든 화면에서 걸린다.
  const visit = (rules, hoverSelector, parentSelector = '') => {
    for (const rule of rules) {
      const own = rule.selectorText ?? '';
      const sel = !own ? parentSelector : own.includes('&') ? own.replaceAll('&', parentSelector) : parentSelector ? `${parentSelector} ${own}` : own;
      const hover = sel.includes(':hover') ? sel : hoverSelector;
      const st = rule.style;
      if (hover && st && ['transform', 'scale', 'translate', 'rotate'].some((p) => st.getPropertyValue(p) && st.getPropertyValue(p) !== 'none')) {
        const base = hover.replace(/:hover/g, '').replace(/&/g, '').trim() || '*';
        let used = false;
        try {
          used = Boolean(document.querySelector(base));
        } catch {
          used = true;
        }
        if (used && !seen.has(hover)) {
          seen.add(hover);
          m.hoverTransform.push(hover.slice(0, 80));
        }
      }
      if (rule.cssRules) visit(rule.cssRules, hover, sel);
    }
  };
  for (const sheet of document.styleSheets) {
    try {
      visit(sheet.cssRules, null);
    } catch {
      // 다른 출처 시트
    }
  }

  const fromMap = (map) => ({ count: map.size, values: [...map.keys()], examples: [...map.entries()].slice(0, MAX_EXAMPLES).map(([k, v]) => `${k}: ${v[0]}`) });
  const list = (arr) => ({ count: arr.length, examples: arr.slice(0, MAX_EXAMPLES) });
  return {
    tokens: tokens.length,
    gradient: list(m.gradient),
    // 판정하지 않는다. 무늬로 보고 뺀 것을 확인할 수 있게 남긴다
    gradientPattern: list(m.gradientPattern),
    clipText: list(m.clipText),
    backdrop: list(m.backdrop),
    accentBorder: list(m.accentBorder),
    shadowed: list(m.shadowed),
    cardDepth: { count: m.cardDepth.max, examples: m.cardDepth.examples },
    fontSizes: fromMap(m.fontSizes),
    fontWeights: fromMap(m.fontWeights),
    radii: fromMap(m.radii),
    offTokenColors: fromMap(m.offTokenColors),
    emoji: list(m.emoji),
    uppercaseLabel: list(m.uppercaseLabel),
    iconLabels: { count: m.iconLabels.withIcon, total: m.iconLabels.total, ratio: m.iconLabels.total ? m.iconLabels.withIcon / m.iconLabels.total : 0, examples: m.iconLabels.examples },
    hoverTransform: list(m.hoverTransform),
    centered: list(m.centered),
    transitionAll: list(m.transitionAll),
    // X18 주 단추 수(설정 selectors.primaryButton이 있을 때만. 없으면 -1)
    primaryButtons: primaryButton ? list([...document.querySelectorAll(primaryButton)].filter((el) => visible(el) && !skip(el) && !el.disabled).map(path)) : { count: -1, examples: [] },
  };
}

// 측정값을 기준과 견준다. 실패는 rules/anti-patterns.md 번호와 함께
// 랜딩 경로(설정 landing.routes)에서 taste-skill 규칙을 따르는 항목(rules/anti-patterns.md "랜딩 예외").
// 바탕 그라데이션(X1의 배경), 유리 효과(X2), 카드 깊이(X3), 모서리와 그림자(X4), hover 들림과 확대(X9).
// 그라데이션 글자(clipText), 이모지, 대문자 머리말, 토큰 밖 색, 주 단추 수는 랜딩에서도 실패다
export const LANDING_RELAX = ['gradient', 'backdrop', 'cardDepth', 'shadowed', 'radii', 'hoverTransform', 'transitionAll'];

export function judgeSlop(metrics, options = {}) {
  const o = { ...SLOP_DEFAULTS, ...options };
  const relax = new Set(o.relax ?? []);
  const fails = [];
  const warns = [];
  const over = (key, max, id, what) => {
    if (metrics[key].count <= max) return;
    const item = { key, id, what, value: metrics[key].count, max, examples: metrics[key].examples };
    if (relax.has(key)) warns.push({ ...item, what: `${what}(랜딩 예외: taste-skill 규칙을 따른다)` });
    else fails.push(item);
  };
  over('gradient', 0, 'X1', '그라데이션 배경이나 글자');
  over('clipText', 0, 'X1', '글자 모양 배경(background-clip: text)');
  over('backdrop', 0, 'X2', '유리 효과(backdrop-filter)');
  over('accentBorder', 0, 'X5', `한쪽 ${o.accentBorderPx}px 이상 색 막대`);
  over('shadowed', o.maxShadowed, 'X4', '그림자 있는 요소');
  over('cardDepth', o.maxCardDepth, 'X3', '카드 안 카드 깊이');
  over('fontSizes', o.maxFontSizes, 'X11', '서로 다른 글자 크기');
  over('fontWeights', o.maxFontWeights, 'X11', '서로 다른 글자 굵기');
  over('radii', o.maxRadii, 'X4', '서로 다른 모서리');
  if (o.colors !== 'none' && metrics.tokens > 0) over('offTokenColors', 0, 'X10', '토큰 밖 색');
  over('emoji', 0, 'X7', '그림 문자(이모지)');
  over('uppercaseLabel', 0, 'X8', '작은 대문자 머리말(대문자와 자간)');
  over('hoverTransform', 0, 'X9', 'hover 때 크기나 위치가 바뀜');
  over('centered', o.maxCenteredBlocks, 'X11', '가운데 정렬 글 묶음');
  if (metrics.primaryButtons && metrics.primaryButtons.count >= 0) over('primaryButtons', o.maxPrimaryButtons, 'X18', '주 단추(primary)');
  if (metrics.iconLabels.total >= 4 && metrics.iconLabels.ratio > o.maxIconLabelRatio) fails.push({ key: 'iconLabels', id: 'X7', what: '아이콘이 붙은 단추와 제목 비율', value: Number(metrics.iconLabels.ratio.toFixed(2)), max: o.maxIconLabelRatio, examples: metrics.iconLabels.examples });
  if (metrics.transitionAll.count > 0) warns.push({ key: 'transitionAll', id: 'X9', what: 'transition: all', value: metrics.transitionAll.count, examples: metrics.transitionAll.examples });
  if (o.colors === 'tokens' && metrics.tokens === 0) warns.push({ key: 'offTokenColors', id: 'X10', what: '색 토큰을 읽지 못해 토큰 밖 색을 세지 않았다(설정 tokens.file 확인)', value: 0, examples: [] });
  return { fails, warns };
}
