// 색 팔레트 계산(디자인 상담의 색 차례). 순수 함수만 둔다. find-palettes.mjs가 쓴다.
// 팔레트 4색(Color Hunt 꼴)이나 사용자가 준 색에 역할(바탕, 면, 글자, 주색, 주색 옅은 바탕, 선)을 붙이고,
// 대비 기준(원리 고정: 본문 글자 4.5:1, 테두리와 큰 글자 3:1)을 못 넘는 색은 글자색이나 흰색 쪽으로 섞어 맞춘다. 바꾼 색은 adjusted에 적는다.

export const hexOk = (s) => /^#?[0-9a-f]{6}$/i.test(String(s).trim());
export const normHex = (s) => `#${String(s).trim().replace(/^#/, '').toLowerCase()}`;

// Color Hunt 팔레트 코드: 4색의 hex 6자리를 이어 붙인 24자
export function splitCode(code) {
  if (!/^[0-9a-f]{24}$/i.test(code)) return null;
  return code.toLowerCase().match(/.{6}/g).map((h) => `#${h}`);
}

export function hexToRgb(hex) {
  const h = normHex(hex).slice(1);
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
}
export const rgbToHex = (rgb) => `#${rgb.map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')).join('')}`;

// WCAG 상대 휘도와 대비
export function luminance(hex) {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export function contrast(a, b) {
  const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
}

function rgbToHsl([r, g, b]) {
  const [rr, gg, bb] = [r / 255, g / 255, b / 255];
  const max = Math.max(rr, gg, bb);
  const min = Math.min(rr, gg, bb);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === rr ? ((gg - bb) / d + (gg < bb ? 6 : 0)) / 6 : max === gg ? ((bb - rr) / d + 2) / 6 : ((rr - gg) / d + 4) / 6;
  return [h, s, l];
}
function hslToRgb([h, s, l]) {
  if (s === 0) return [l * 255, l * 255, l * 255];
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const f = (t) => {
    const u = t < 0 ? t + 1 : t > 1 ? t - 1 : t;
    if (u < 1 / 6) return p + (q - p) * 6 * u;
    if (u < 1 / 2) return q;
    if (u < 2 / 3) return p + (q - p) * (2 / 3 - u) * 6;
    return p;
  };
  return [f(h + 1 / 3) * 255, f(h) * 255, f(h - 1 / 3) * 255];
}
export const saturation = (hex) => rgbToHsl(hexToRgb(hex))[1];
export const lightness = (hex) => rgbToHsl(hexToRgb(hex))[2];
// 색상과 채도는 두고 밝기만 바꾼다
export function withLightness(hex, l) {
  const [h, s] = rgbToHsl(hexToRgb(hex));
  return rgbToHex(hslToRgb([h, s, Math.min(1, Math.max(0, l))]));
}
// 두 색을 섞는다(t: b의 비율)
export function mix(a, b, t) {
  const [x, y] = [hexToRgb(a), hexToRgb(b)];
  return rgbToHex(x.map((v, i) => v + (y[i] - v) * t));
}

// fg를 bg에 대해 min 대비가 될 때까지 toward 색 쪽으로 조금씩 섞는다. 어둡게 갈지 밝게 갈지는 bg의 밝기로 정한다.
// HSL 밝기만 내리면 연한 색이 쨍한 색이 된다(연분홍이 진한 자홍). 그래서 팔레트의 글자색(어둡게)이나 흰색(밝게) 쪽으로 섞는다
export function ensureContrast(fg, bg, min, toward = null) {
  if (contrast(fg, bg) >= min) return fg;
  const darker = luminance(bg) > 0.18;
  const target = toward && (darker ? luminance(toward) < luminance(fg) : luminance(toward) > luminance(fg)) ? toward : darker ? '#000000' : '#ffffff';
  for (let t = 0.02; t <= 1.0001; t += 0.02) {
    const next = mix(fg, target, t);
    if (contrast(next, bg) >= min) return next;
  }
  return darker ? '#000000' : '#ffffff';
}

// 4색 안팎의 팔레트에 역할을 붙인다. mode: light(밝은 바탕) | dark(어두운 바탕)
export function assignRoles(input, { mode = 'light', primary: primaryHint = null } = {}) {
  const colors = [...new Set(input.filter(hexOk).map(normHex))];
  if (colors.length < 2) throw new Error('색이 둘 이상 있어야 역할을 붙일 수 있다');
  const byLum = [...colors].sort((a, b) => luminance(b) - luminance(a));
  const adjusted = [];
  const note = (role, from, to, why) => {
    if (from !== to) adjusted.push({ role, from, to, why });
  };
  const light = mode !== 'dark';
  // 바탕: 밝은 모드면 가장 밝은 색. 충분히 밝지 않으면(본문을 오래 읽기 어려움) 흰색 쪽으로 옮긴다
  const lightest = byLum[0];
  const darkest = byLum.at(-1);
  let canvas = light ? lightest : darkest;
  if (light && luminance(canvas) < 0.8) {
    const to = mix(canvas, '#ffffff', 0.85);
    note('canvas', canvas, to, '바탕이 어두워 긴 글을 읽기 어렵다. 흰색 쪽으로 옮겼다');
    canvas = to;
  }
  if (!light && luminance(canvas) > 0.03) {
    const to = mix(canvas, '#000000', 0.8);
    note('canvas', canvas, to, '어두운 바탕이 충분히 어둡지 않다');
    canvas = to;
  }
  // 글자: 반대쪽 끝 색. 본문 대비 4.5:1(원리 고정)
  const inkFrom = light ? darkest : lightest;
  const ink = ensureContrast(inkFrom, canvas, 7);
  note('ink', inkFrom, ink, '본문 글자 대비를 맞췄다(목표 7:1, 최소 4.5:1)');
  // 주색: 남은 색 가운데 채도가 가장 높은 색. 바탕에 대해 3:1(단추 테두리, 큰 글자), 주색 위 글자는 흰색이나 글자색 중 4.5:1이 되는 쪽
  // 고르는 기준: 채도가 높되, 대비를 맞추려고 밝기를 덜 옮겨도 되는 색(많이 옮기면 원래 느낌이 사라진다: 연분홍이 진한 자홍이 된다).
  // 사용자가 주색을 정했으면(브랜드 색) 그 색을 쓴다
  const rest = colors.filter((c) => c !== (light ? lightest : darkest) && c !== inkFrom);
  const shift = (c) => Math.abs(lightness(ensureContrast(c, canvas, 3, ink)) - lightness(c));
  const primaryFrom = primaryHint && hexOk(primaryHint) ? normHex(primaryHint) : [...(rest.length ? rest : colors)].sort((a, b) => saturation(b) - 2 * shift(b) - (saturation(a) - 2 * shift(a)))[0];
  let primary = ensureContrast(primaryFrom, canvas, 3, ink);
  // 주색 위 글자 후보(흰색, 글자색, 바탕색)마다 주색을 맞춰 보고, 바탕 대비 3:1과 주색 위 글자 4.5:1을 함께 넘으면서
  // 주색을 가장 덜 바꾸는 조합을 고른다. 한쪽만 맞추면 다른 쪽이 깨진다(어두운 바탕에서 주색을 어둡게 하면 바탕과 붙는다)
  let onPrimary = null;
  const base = primary;
  let best = null;
  for (const on of [...new Set(['#ffffff', ink, canvas, '#000000'])]) {
    const p = contrast(on, base) >= 4.5 ? base : ensureContrast(base, on, 4.5, contrast(on, '#000000') > contrast(on, '#ffffff') ? '#000000' : '#ffffff');
    if (contrast(p, canvas) < 3 || contrast(on, p) < 4.5) continue;
    const cost = Math.abs(luminance(p) - luminance(base));
    if (!best || cost < best.cost) best = { on, p, cost };
  }
  if (best) {
    primary = best.p;
    onPrimary = best.on;
  } else onPrimary = contrast('#ffffff', primary) >= contrast(ink, primary) ? '#ffffff' : ink;
  note('primary', primaryFrom, primary, '바탕 대비 3:1과 주색 위 글자 대비 4.5:1을 맞췄다');
  // 나머지: 면(카드, 표 머리), 선, 주색 옅은 바탕(선택, 강조 줄)
  const surface = light ? '#ffffff' : mix(canvas, '#ffffff', 0.06);
  const line = mix(canvas, ink, light ? 0.16 : 0.22);
  const primarySoft = mix(canvas, primary, light ? 0.12 : 0.22);
  const accentFrom = rest.find((c) => c !== primaryFrom) ?? null;
  const roles = { canvas, surface, ink, line, primary, onPrimary, primarySoft, ...(accentFrom ? { accent: accentFrom } : {}) };
  const checks = [
    { what: '본문 글자 / 바탕', pair: [ink, canvas], ratio: contrast(ink, canvas), min: 4.5 },
    { what: '본문 글자 / 면', pair: [ink, surface], ratio: contrast(ink, surface), min: 4.5 },
    { what: '주색 / 바탕(단추 테두리, 큰 글자)', pair: [primary, canvas], ratio: contrast(primary, canvas), min: 3 },
    { what: '주색 위 글자', pair: [onPrimary, primary], ratio: contrast(onPrimary, primary), min: 4.5 },
    { what: '본문 글자 / 주색 옅은 바탕', pair: [ink, primarySoft], ratio: contrast(ink, primarySoft), min: 4.5 },
  ].map((c) => ({ ...c, ratio: Math.round(c.ratio * 100) / 100, ok: c.ratio >= c.min }));
  return { source: colors, mode, roles, checks, adjusted };
}

// 역할을 프로젝트 토큰 이름에 맞춘 CSS(:root 덮어쓰기). names: { canvas: '--color-canvas', ... }
export const DEFAULT_ROLE_NAMES = { canvas: '--color-canvas', surface: '--color-surface', ink: '--color-ink', line: '--color-line', primary: '--color-primary', onPrimary: '--color-on-primary', primarySoft: '--color-primary-soft' };
export function rolesToCss(roles, names = DEFAULT_ROLE_NAMES) {
  const lines = Object.entries(names).filter(([role, name]) => name && roles[role]).map(([role, name]) => `  ${name}: ${roles[role]};`);
  return `:root {\n${lines.join('\n')}\n}`;
}
