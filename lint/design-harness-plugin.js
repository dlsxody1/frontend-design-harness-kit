// 화면 규칙 린트 플러그인. oxlint의 jsPlugins로 쓰고, ESLint 규칙 꼴(meta, create)이라 ESLint 9 flat config의 plugins에도 넣을 수 있다.
// 규칙마다 막는 실패와 근거는 rules/ 문서에 있다. 여기 메시지는 고칠 방법만 쓴다.
//
// 옵션을 읽는 순서(뒤가 앞을 덮는다)
//   1. 규칙의 기본값(아래 DEFAULTS)
//   2. 프로젝트 루트 harness.config.json의 lint.<규칙 이름>  (고객사마다 바꿀 값은 여기 한 곳에 모은다)
//   3. oxlintrc(또는 eslint 설정)의 규칙 옵션 객체
// 공통 옵션
//   files    이 규칙을 적용할 파일 glob(프로젝트 루트 기준). 비우면 모든 파일
//   exclude  적용하지 않을 파일 glob(기본: 시험과 story 파일)
//   allow    규칙이 막는 일을 맡은 공용 부품 파일처럼, 예외로 둘 파일 glob
// 규칙을 끄려면 oxlintrc에서 "off"로 둔다. harness.config.json의 lint.<규칙>.enabled를 false로 둬도 꺼진다.
import { existsSync, readFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';

const EXCLUDE_TESTS = ['**/*.test.*', '**/*.spec.*', '**/*.stories.*', '**/__tests__/**'];
const SCREEN_FILES = ['**/*.tsx', '**/*.jsx'];
const CODE_FILES = ['**/*.ts', '**/*.tsx', '**/*.js', '**/*.jsx', '**/*.mjs'];

// ---------- 설정 ----------
const configCache = new Map();
function harnessConfig(context) {
  const cwd = context.cwd ?? process.cwd();
  const custom = context.settings?.harness?.config;
  const file = custom ? (isAbsolute(custom) ? custom : join(cwd, custom)) : join(cwd, 'harness.config.json');
  if (!configCache.has(file)) {
    let value = null;
    if (existsSync(file)) {
      try {
        value = JSON.parse(readFileSync(file, 'utf8'));
      } catch (e) {
        throw new Error(`${file}을 JSON으로 읽지 못했다: ${e.message}`);
      }
    }
    configCache.set(file, value);
  }
  return configCache.get(file);
}

function optionsFor(context, name, defaults) {
  const fromFile = harnessConfig(context)?.lint?.[name] ?? {};
  const fromRc = context.options?.[0] ?? {};
  return { ...defaults, ...fromFile, ...fromRc };
}

// ---------- 파일 경로 ----------
const globCache = new Map();
function globToRegExp(glob) {
  if (globCache.has(glob)) return globCache.get(glob);
  let re = '';
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (c === '*') {
      if (glob[i + 1] === '*') {
        i++;
        if (glob[i + 1] === '/') {
          i++;
          re += '(?:.*/)?';
        } else re += '.*';
      } else re += '[^/]*';
    } else if (c === '?') re += '[^/]';
    else if ('\\^$+.()|{}[]'.includes(c)) re += `\\${c}`;
    else re += c;
  }
  const out = new RegExp(`^${re}$`);
  globCache.set(glob, out);
  return out;
}
const matchAny = (rel, globs) => (globs ?? []).some((g) => globToRegExp(g).test(rel));

function relPath(context) {
  const cwd = context.cwd ?? process.cwd();
  const file = context.filename ?? context.getFilename?.() ?? '';
  return relative(cwd, file).replaceAll('\\', '/');
}

// 랜딩 파일(설정 landing.files)인가. 랜딩은 taste-skill 규칙을 따르는 항목이 있다(rules/anti-patterns.md "랜딩 예외")
const isLandingFile = (context) => matchAny(relPath(context), harnessConfig(context)?.landing?.files);

// 이 파일에 규칙을 적용하는가
function applies(context, opts) {
  if (opts.enabled === false) return false;
  const rel = relPath(context);
  if (opts.files?.length && !matchAny(rel, opts.files)) return false;
  if (matchAny(rel, opts.exclude) || matchAny(rel, opts.allow)) return false;
  return true;
}

// ---------- AST 도우미 ----------
// 노드 아래의 문자열 조각(문자열 리터럴, 템플릿 조각). 함수 본문 안까지 들어간다(cn(cond && '...') 꼴)
function stringsIn(node, out = []) {
  if (!node || typeof node.type !== 'string') return out;
  if (node.type === 'Literal' && typeof node.value === 'string') out.push({ value: node.value, node });
  else if (node.type === 'TemplateElement') out.push({ value: node.value?.cooked ?? node.value?.raw ?? '', node });
  for (const key of Object.keys(node)) {
    if (key === 'parent' || key === 'loc' || key === 'range') continue;
    const v = node[key];
    if (Array.isArray(v)) for (const c of v) stringsIn(c, out);
    else if (v && typeof v.type === 'string') stringsIn(v, out);
  }
  return out;
}

const jsxName = (name) => {
  if (!name) return '';
  if (name.type === 'JSXIdentifier') return name.name;
  if (name.type === 'JSXMemberExpression') return `${jsxName(name.object)}.${jsxName(name.property)}`;
  if (name.type === 'JSXNamespacedName') return `${name.namespace.name}:${name.name.name}`;
  return '';
};
const attrName = (node) => jsxName(node.name);

const calleeName = (callee) => {
  if (!callee) return '';
  if (callee.type === 'ChainExpression') return calleeName(callee.expression);
  if (callee.type === 'Identifier') return callee.name;
  if (callee.type === 'MemberExpression' && !callee.computed && callee.property.type === 'Identifier') return callee.property.name;
  return '';
};

// Tailwind 클래스 하나를 변형(focus:, md: 등)과 유틸리티로 나눈다. [] 안의 :는 나누지 않는다
function splitClass(token) {
  const parts = [];
  let depth = 0;
  let cur = '';
  for (const ch of token) {
    if (ch === '[') depth++;
    if (ch === ']') depth--;
    if (ch === ':' && depth === 0) {
      parts.push(cur);
      cur = '';
    } else cur += ch;
  }
  parts.push(cur);
  const utility = parts.pop().replace(/^!|!$/g, '');
  return { variants: parts, utility };
}
const tokens = (value) => value.split(/\s+/).filter(Boolean);

// className 자리와 클래스 함수 인자에서 클래스 문자열을 모아 visit(문자열, 노드, 그 자리의 모든 조각)를 부른다.
// 같은 노드를 두 번 보지 않는다(className={cn('...')}).
function classVisitor(opts, visit) {
  const seen = new WeakSet();
  const run = (container) => {
    const parts = stringsIn(container).filter((p) => !seen.has(p.node));
    for (const p of parts) seen.add(p.node);
    if (parts.length) visit(parts, container);
  };
  return {
    JSXAttribute(node) {
      if ((opts.classAttributes ?? ['className', 'class']).includes(attrName(node)) && node.value) run(node.value);
    },
    CallExpression(node) {
      if ((opts.classFunctions ?? []).includes(calleeName(node.callee))) for (const a of node.arguments) run(a);
    },
  };
}
const CLASS_DEFAULTS = { classAttributes: ['className', 'class'], classFunctions: ['cn', 'clsx', 'classNames', 'cva', 'twMerge', 'tv'] };

// style={{ ... }} 객체의 속성들
function styleProperties(attrValue) {
  const out = [];
  const visit = (node) => {
    if (!node || typeof node.type !== 'string') return;
    if (node.type === 'Property') out.push(node);
    for (const key of Object.keys(node)) {
      if (key === 'parent') continue;
      const v = node[key];
      if (Array.isArray(v)) v.forEach(visit);
      else if (v && typeof v.type === 'string') visit(v);
    }
  };
  visit(attrValue);
  return out;
}
const propKey = (p) => (p.key?.type === 'Identifier' ? p.key.name : p.key?.type === 'Literal' ? String(p.key.value) : '');

// ---------- 규칙 ----------
const SCHEMA = [{ type: 'object', additionalProperties: true }];
const rule = (name, defaults, create) => ({
  meta: { type: 'problem', schema: SCHEMA, docs: { description: name } },
  create(context) {
    const opts = optionsFor(context, name, defaults);
    if (!applies(context, opts)) return {};
    return create(context, opts);
  },
});

// L3 업무 화면 본문 폭 고정 금지
const noFixedContentWidth = rule(
  'no-fixed-content-width',
  {
    ...CLASS_DEFAULTS,
    files: SCREEN_FILES,
    exclude: EXCLUDE_TESTS,
    allow: [],
    patterns: ['^max-w-\\[\\d+(\\.\\d+)?(px|rem|em)?\\]$', '^max-w-screen-', '^max-w-[2-7]xl$'],
    checkStyle: true,
  },
  (context, opts) => {
    const res = opts.patterns.map((p) => new RegExp(p));
    const message = '업무 화면 본문과 표 카드에 최대 폭을 걸지 않는다. 남는 폭은 표의 열이 나눠 갖게 한다(rules/layout.md L3). 대화 상자처럼 폭이 정해진 부품이면 harness.config.json lint.no-fixed-content-width.allow에 그 파일을 더한다.';
    const handlers = classVisitor(opts, (parts) => {
      for (const p of parts) if (tokens(p.value).some((t) => res.some((r) => r.test(splitClass(t).utility)))) context.report({ node: p.node, message });
    });
    return {
      ...handlers,
      JSXAttribute(node) {
        handlers.JSXAttribute(node);
        if (!opts.checkStyle || attrName(node) !== 'style' || !node.value) return;
        for (const p of styleProperties(node.value)) {
          if (propKey(p) !== 'maxWidth') continue;
          const v = p.value;
          if (v.type === 'Literal' && ((typeof v.value === 'number' && v.value > 0) || (typeof v.value === 'string' && /\d(px|rem|em)\b/.test(v.value)))) context.report({ node: v, message });
        }
      },
    };
  },
);

// S 점선 테두리 금지
const DASHED_CLASS = /^(border|outline|divide)(-[trblxyse])?-dashed$|^\[(stroke-dasharray|border-style):/;
const noDashedBorder = rule(
  'no-dashed-border',
  { ...CLASS_DEFAULTS, files: SCREEN_FILES, exclude: EXCLUDE_TESTS, allow: [] },
  (context, opts) => {
    const message = '테두리에 점선을 쓰지 않는다. 대기, 확정 전, 파일 올리기 자리는 색, 실선 테두리, 글자로 구별한다(rules/appearance.md S6).';
    const handlers = classVisitor(opts, (parts) => {
      for (const p of parts) if (tokens(p.value).some((t) => DASHED_CLASS.test(splitClass(t).utility))) context.report({ node: p.node, message });
    });
    return {
      ...handlers,
      JSXAttribute(node) {
        handlers.JSXAttribute(node);
        const name = attrName(node);
        if (name === 'strokeDasharray' || name === 'stroke-dasharray') return context.report({ node, message });
        if (name !== 'style' || !node.value) return;
        for (const p of styleProperties(node.value)) {
          const key = propKey(p);
          if (key === 'strokeDasharray') context.report({ node: p, message });
          else if (/^(border|outline)/.test(key) && p.value.type === 'Literal' && typeof p.value.value === 'string' && /\bdashed\b/.test(p.value.value)) context.report({ node: p.value, message });
        }
      },
    };
  },
);

// S1 포커스와 선택: 흰 바탕에 1px 테두리 색만
const noHeavyFocusStyle = rule(
  'no-heavy-focus-style',
  {
    ...CLASS_DEFAULTS,
    files: SCREEN_FILES,
    exclude: EXCLUDE_TESTS,
    allow: [],
    variants: ['focus', 'focus-visible', 'focus-within', 'aria-selected', 'aria-expanded'],
    allowBackground: ['^bg-white$', '^bg-transparent$', '^bg-inherit$'],
    maxWidthPx: 1,
  },
  (context, opts) => {
    const allowBg = opts.allowBackground.map((p) => new RegExp(p));
    const stateVariant = (v) => opts.variants.some((s) => v === s || v.endsWith(`-${s}`));
    const width = (u) => {
      if (/^ring$/.test(u)) return 3; // Tailwind 기본 ring 두께
      const m = u.match(/^(?:ring|border|outline)(?:-[trblxyse])?-(\d+)$/) ?? u.match(/^(?:ring|border|outline)(?:-[trblxyse])?-\[(\d+(?:\.\d+)?)px\]$/);
      return m ? Number(m[1]) : 0;
    };
    const heavy = (t) => {
      const { variants, utility } = splitClass(t);
      if (!variants.some(stateVariant)) return null;
      if (width(utility) > opts.maxWidthPx) return `${t}: 두께 ${width(utility)}px`;
      if (/^bg-/.test(utility) && !allowBg.some((r) => r.test(utility))) return `${t}: 바탕 채움`;
      return null;
    };
    return classVisitor(opts, (parts) => {
      for (const p of parts) {
        const hit = tokens(p.value).map(heavy).find(Boolean);
        if (hit) context.report({ node: p.node, message: `포커스, 선택, 열림 상태는 흰 바탕에 ${opts.maxWidthPx}px 테두리 색만 바꾼다(${hit}). 두꺼운 링, 채움, 이중 테두리를 쓰지 않는다(rules/appearance.md S1).` });
      }
    });
  },
);

// S4 배지와 꼬리표 앞에 점 금지. 점 글자는 탐지 패턴에만 쓴다: 가운뎃점, 글머리 점, 연산자 점, 검은 원, 일본어 가운뎃점
const DOT_CODES = [0x00b7, 0x2022, 0x2219, 0x22c5, 0x25cf, 0x30fb];
const LEADING_DOT = new RegExp(`^[\\s]*[${String.fromCharCode(...DOT_CODES)}]`);
const noDotBeforeBadge = rule(
  'no-dot-before-badge',
  { files: SCREEN_FILES, exclude: EXCLUDE_TESTS, allow: [] },
  (context) => {
    const message = '배지나 값 뒤 꼬리를 점으로 시작하지 않는다. 상태는 배지 글자와 색으로 보이고, 값 옆 꼬리는 구분 열이나 따로 된 줄로 뺀다(rules/appearance.md S4).';
    const check = (value, node) => {
      if (typeof value === 'string' && LEADING_DOT.test(value)) context.report({ node, message });
    };
    return {
      Literal(node) {
        if (node.parent?.type === 'ImportDeclaration') return;
        check(node.value, node);
      },
      TemplateElement(node) {
        check(node.value?.cooked, node);
      },
      JSXText(node) {
        check(node.value, node);
      },
    };
  },
);

// C 떠 있는 창과 덮는 창의 닫힘은 공용 장치가 맡는다
const noDirectDocumentListener = rule(
  'no-direct-document-listener',
  { files: CODE_FILES, exclude: EXCLUDE_TESTS, allow: [], targets: ['document', 'ownerDocument'], events: ['mousedown', 'pointerdown', 'keydown'], hint: '공용 닫힘 훅이나 겹침 부품' },
  (context, opts) => {
    const targetName = (obj) => {
      if (!obj) return '';
      if (obj.type === 'Identifier') return obj.name;
      if (obj.type === 'MemberExpression' && !obj.computed && obj.property.type === 'Identifier') return obj.property.name;
      return '';
    };
    return {
      CallExpression(node) {
        const callee = node.callee.type === 'ChainExpression' ? node.callee.expression : node.callee;
        if (callee.type !== 'MemberExpression' || calleeName(callee) !== 'addEventListener') return;
        if (!opts.targets.includes(targetName(callee.object))) return;
        const ev = node.arguments[0];
        const name = ev?.type === 'Literal' ? ev.value : ev?.type === 'TemplateLiteral' && ev.expressions.length === 0 ? ev.quasis[0].value.cooked : null;
        if (!opts.events.includes(name)) return;
        context.report({
          node,
          message: `부품이나 화면 파일에서 document에 ${name}을 직접 붙여 닫힘을 짜지 않는다. ${opts.hint}를 쓴다(rules/component-contract.md C2, C3). 이 파일이 그 공용 장치면 harness.config.json lint.no-direct-document-listener.allow에 더한다.`,
        });
      },
    };
  },
);

// C 덮는 창은 공용 덮는 창 부품 하나가 aria-modal을 맡는다
const noRawAriaModal = rule(
  'no-raw-aria-modal',
  { files: SCREEN_FILES, exclude: EXCLUDE_TESTS, allow: [], hint: '공용 덮는 창 부품(Modal, Drawer 등)' },
  (context, opts) => {
    const message = `aria-modal은 공용 덮는 창 부품 밖에서 쓰지 않는다. ${opts.hint}를 쓰면 바깥 누름, Esc, 포커스 복귀가 함께 온다(rules/component-contract.md C3). 이 파일이 그 공용 부품이면 harness.config.json lint.no-raw-aria-modal.allow에 더한다.`;
    return {
      JSXAttribute(node) {
        if (attrName(node) === 'aria-modal') context.report({ node, message });
      },
      Property(node) {
        if (propKey(node) === 'aria-modal') context.report({ node, message });
      },
    };
  },
);

// W 상대 날짜 표기 금지
const noRelativeDate = rule(
  'no-relative-date',
  {
    files: CODE_FILES,
    exclude: EXCLUDE_TESTS,
    allow: [],
    functions: ['fromNow', 'toNow', 'formatDistance', 'formatDistanceStrict', 'formatDistanceToNow', 'formatDistanceToNowStrict', 'formatRelative'],
    relativeWords: ['오늘'],
    hint: '날짜 표기 함수 하나',
  },
  (context, opts) => {
    const message = `사람에게 보이는 날짜는 정한 한 꼴로 쓰고 상대 표기를 쓰지 않는다. ${opts.hint}를 거친다(rules/wording.md W1).`;
    const words = opts.relativeWords.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
    const wordThenTime = words ? new RegExp(`^\\s*(${words})\\s+\\d`) : null;
    const wordAtEnd = words ? new RegExp(`(^|\\s)(${words})\\s*$`) : null;
    const wordOnly = words ? new RegExp(`^\\s*(${words})\\s*$`) : null;
    return {
      CallExpression(node) {
        if (opts.functions.includes(calleeName(node.callee))) context.report({ node, message });
      },
      NewExpression(node) {
        if (calleeName(node.callee) === 'RelativeTimeFormat') context.report({ node, message });
      },
      Literal(node) {
        if (wordThenTime && typeof node.value === 'string' && wordThenTime.test(node.value)) context.report({ node, message });
      },
      TemplateLiteral(node) {
        if (!wordAtEnd) return;
        node.quasis.forEach((q, i) => {
          if (i < node.quasis.length - 1 && wordAtEnd.test(q.value.cooked ?? '')) context.report({ node: q, message });
          else if (wordThenTime.test(q.value.cooked ?? '')) context.report({ node: q, message });
        });
      },
      JSXText(node) {
        if (!wordOnly) return;
        if (wordThenTime.test(node.value)) return context.report({ node, message });
        const siblings = node.parent?.children ?? [];
        const next = siblings[siblings.indexOf(node) + 1];
        if (wordOnly.test(node.value) && node.value.trim() && next?.type === 'JSXExpressionContainer') context.report({ node, message });
      },
    };
  },
);

// S 색과 px를 직접 쓰지 않고 디자인 토큰을 쓴다
const HARD_CLASS = /(\d+(\.\d+)?px\b|#[0-9a-fA-F]{3,8}\b|\b(rgba?|hsla?)\()/;
const HARD_STYLE = /(\d+(\.\d+)?px\b|#[0-9a-fA-F]{3,8}\b|\b(rgba?|hsla?)\()/;
const UNITLESS = new Set(['opacity', 'zIndex', 'flex', 'flexGrow', 'flexShrink', 'order', 'lineHeight', 'fontWeight', 'zoom', 'gridRow', 'gridColumn', 'scale', 'aspectRatio', 'tabSize', 'columnCount', 'fillOpacity', 'strokeOpacity']);
const noHardcodedStyle = rule(
  'no-hardcoded-style',
  { ...CLASS_DEFAULTS, files: SCREEN_FILES, exclude: EXCLUDE_TESTS, allow: [], allowTokens: [], numericPx: true, hint: '디자인 토큰(CSS 변수)' },
  (context, opts) => {
    const allowTokens = opts.allowTokens.map((p) => new RegExp(p));
    const classMessage = `className에 색이나 px를 직접 쓰지 않고 ${opts.hint}를 쓴다. 직접 쓴 값은 토큰을 바꿔도 따라오지 않는다(rules/appearance.md S9).`;
    const styleMessage = `style에 색이나 px를 직접 쓰지 않고 ${opts.hint}를 쓴다(rules/appearance.md S9).`;
    const handlers = classVisitor(opts, (parts) => {
      for (const p of parts) if (tokens(p.value).some((t) => HARD_CLASS.test(t) && !allowTokens.some((r) => r.test(t)))) context.report({ node: p.node, message: classMessage });
    });
    return {
      ...handlers,
      JSXAttribute(node) {
        handlers.JSXAttribute(node);
        if (attrName(node) !== 'style' || !node.value) return;
        for (const p of styleProperties(node.value)) {
          const v = p.value;
          if (v?.type !== 'Literal') continue;
          if (typeof v.value === 'string' && HARD_STYLE.test(v.value) && !allowTokens.some((r) => r.test(v.value))) context.report({ node: v, message: styleMessage });
          else if (opts.numericPx && typeof v.value === 'number' && v.value !== 0 && !UNITLESS.has(propKey(p))) context.report({ node: v, message: styleMessage });
        }
      },
    };
  },
);

// W2 여러 건을 고르는 화면의 동작 버튼은 동작 이름만
const noBulkLabel = rule(
  'no-bulk-label',
  { files: SCREEN_FILES, exclude: EXCLUDE_TESTS, allow: [], words: ['일괄'], elements: ['button', 'Button'] },
  (context, opts) => {
    const message = `체크박스로 고르는 화면의 동작 버튼에 "${opts.words.join('", "')}"를 붙이지 않고 동작 이름만 쓴다(rules/wording.md W2).`;
    const has = (s) => typeof s === 'string' && opts.words.some((w) => s.includes(w));
    const inButton = (node) => {
      for (let p = node.parent; p; p = p.parent) {
        if (p.type === 'JSXElement') return opts.elements.includes(jsxName(p.openingElement.name));
      }
      return false;
    };
    return {
      JSXText(node) {
        if (has(node.value) && inButton(node)) context.report({ node, message });
      },
      JSXAttribute(node) {
        const owner = node.parent;
        if (owner?.type !== 'JSXOpeningElement' || !opts.elements.includes(jsxName(owner.name))) return;
        if (!['aria-label', 'label', 'title', 'children'].includes(attrName(node))) return;
        if (stringsIn(node.value).some((p) => has(p.value))) context.report({ node, message });
      },
    };
  },
);

// 설정으로 주는 클래스 조합 금지(예: 글자 단추의 링크 색과 회색 hover 면)
const noClassCombination = rule(
  'no-class-combination',
  { ...CLASS_DEFAULTS, files: SCREEN_FILES, exclude: EXCLUDE_TESTS, allow: [], combos: [] },
  (context, opts) => {
    const combos = opts.combos.map((c) => ({ ...c, res: c.all.map((p) => new RegExp(p)) }));
    if (combos.length === 0) return {};
    return classVisitor(opts, (parts, container) => {
      const all = parts.flatMap((p) => tokens(p.value));
      for (const c of combos) if (c.res.every((r) => all.some((t) => r.test(t)))) context.report({ node: container, message: c.message ?? `클래스 조합 ${c.name ?? c.all.join(' + ')}을 쓰지 않는다.` });
    });
  },
);

// M 날짜 트리거는 달력을 바로 띄운다. 떠 있는 창 안에 날짜 칸을 다시 두지 않는다
const noDateFieldInPopover = rule(
  'no-date-field-in-popover',
  { files: SCREEN_FILES, exclude: EXCLUDE_TESTS, allow: [], floating: ['Popover', 'Overlay', 'Popup', 'Dropdown', 'DropdownMenu'], dateFields: ['DatePicker', 'DateInput', 'DateField'] },
  (context, opts) => {
    const message = '날짜 칩이나 날짜 버튼은 달력을 바로 띄운다. 떠 있는 창 안에 다시 달력을 여는 날짜 칸을 두지 않는다(rules/behavior.md M8).';
    const isDateField = (el) => {
      const name = jsxName(el.name);
      if (opts.dateFields.includes(name)) return true;
      if (name !== 'input') return false;
      const type = el.attributes.find((a) => a.type === 'JSXAttribute' && attrName(a) === 'type');
      return type?.value?.type === 'Literal' && ['date', 'datetime-local', 'month', 'week'].includes(type.value.value);
    };
    return {
      JSXOpeningElement(node) {
        if (!isDateField(node)) return;
        for (let p = node.parent?.parent; p; p = p.parent) {
          if (p.type === 'JSXElement' && opts.floating.includes(jsxName(p.openingElement.name))) return context.report({ node, message });
        }
      },
    };
  },
);

// R 좁은 폭 판정은 공용 장치 한 곳이 맡는다. 화면마다 창 폭을 따로 재지 않는다
const noRawViewportCheck = rule(
  'no-raw-viewport-check',
  { files: CODE_FILES, exclude: EXCLUDE_TESTS, allow: [], properties: ['innerWidth', 'outerWidth'], hint: '공용 좁은 폭 훅' },
  (context, opts) => {
    const message = `창 폭을 화면이나 부품에서 직접 재지 않는다. ${opts.hint} 하나로 좁은 폭을 판정한다(rules/mobile.md R2). 이 파일이 그 공용 장치면 harness.config.json lint.no-raw-viewport-check.allow에 더한다.`;
    const literal = (n) => (n?.type === 'Literal' && typeof n.value === 'string' ? n.value : n?.type === 'TemplateLiteral' ? n.quasis.map((q) => q.value.cooked).join('') : null);
    return {
      CallExpression(node) {
        if (calleeName(node.callee) !== 'matchMedia') return;
        // 색 테마, 움직임 줄이기, hover 같은 매체 조건은 폭 판정이 아니다
        if (/width/.test(literal(node.arguments[0]) ?? '')) context.report({ node, message });
      },
      MemberExpression(node) {
        if (!node.computed && node.property.type === 'Identifier' && opts.properties.includes(node.property.name)) context.report({ node, message });
      },
    };
  },
);

// ---------- 코드 구조와 성능 (rules/architecture.md, rules/performance.md) ----------
const frontend = (context) => harnessConfig(context)?.frontend ?? {};
// React Compiler를 쓰는가: 설정 frontend.reactCompiler가 정본이다. 비어 있으면 package.json의 babel-plugin-react-compiler나
// next.config.*의 reactCompiler 설정으로 정하고, 못 찾으면 꺼진 것으로 본다(Compiler 없는 기존 프로젝트에 수동 메모 경고를 내지 않게)
const projectCache = new Map();
function projectFacts(cwd) {
  if (!projectCache.has(cwd)) {
    let pkg = {};
    try {
      pkg = JSON.parse(readFileSync(join(cwd, 'package.json'), 'utf8'));
    } catch {
      pkg = {};
    }
    const deps = { ...pkg.dependencies, ...pkg.devDependencies };
    const nextConfig = ['next.config.js', 'next.config.mjs', 'next.config.ts', 'next.config.cjs'].map((f) => join(cwd, f)).find((f) => existsSync(f));
    const nextText = nextConfig ? readFileSync(nextConfig, 'utf8') : '';
    projectCache.set(cwd, {
      compiler: Boolean(deps['babel-plugin-react-compiler']) || /reactCompiler\s*:\s*(true|\{)/.test(nextText),
      next: Boolean(deps.next) || Boolean(nextConfig),
      src: existsSync(join(cwd, 'src')),
    });
  }
  return projectCache.get(cwd);
}
const cwdOf = (context) => context.cwd ?? process.cwd();
const compilerOn = (context) => {
  const v = frontend(context).reactCompiler;
  return typeof v === 'boolean' ? v : projectFacts(cwdOf(context)).compiler;
};
const isNext = (context) => {
  const fw = frontend(context).framework;
  return fw === 'next' || (fw === undefined && projectFacts(cwdOf(context)).next);
};
// Next의 서버 컴포넌트: app/ 아래이고 'use client'가 없는 파일. 서버에서 자료를 불러오는 자리다(rules/architecture.md A7)
const isServerComponent = (context, program) => isNext(context) && /^(src\/)?app\//.test(relPath(context)) && !hasDirective(program, 'use client');
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const sourceText = (context) => context.sourceCode?.text ?? context.getSourceCode?.().text ?? '';
const startOf = (node) => node.range?.[0] ?? node.start ?? 0;

// 컴포넌트 함수: 이름이 대문자로 시작하는 함수 선언, 또는 그런 이름의 변수에 든 함수(memo, forwardRef로 감싼 것 포함)
function componentName(fn) {
  if (fn.type === 'FunctionDeclaration') return fn.id?.name ?? '';
  let p = fn.parent;
  while (p && p.type === 'CallExpression') p = p.parent;
  if (p?.type === 'VariableDeclarator' && p.id.type === 'Identifier') return p.id.name;
  return '';
}
const FN_TYPES = new Set(['FunctionDeclaration', 'FunctionExpression', 'ArrowFunctionExpression']);
function enclosingFunction(node) {
  for (let p = node.parent; p; p = p.parent) if (FN_TYPES.has(p.type)) return p;
  return null;
}
const inComponent = (node) => {
  const fn = enclosingFunction(node);
  return Boolean(fn && /^[A-Z]/.test(componentName(fn)));
};
const isUseEffect = (node) => node.type === 'CallExpression' && ['useEffect', 'useLayoutEffect'].includes(calleeName(node.callee));
function insideUseEffect(node) {
  for (let p = node.parent; p; p = p.parent) {
    if (FN_TYPES.has(p.type) && p.parent && isUseEffect(p.parent) && p.parent.arguments[0] === p) return true;
  }
  return false;
}
// 노드 아래 어디든 조건을 만족하는 노드가 있는가(함수 본문 안까지)
function some(node, pred) {
  if (!node || typeof node.type !== 'string') return false;
  if (pred(node)) return true;
  for (const key of Object.keys(node)) {
    if (key === 'parent' || key === 'loc' || key === 'range') continue;
    const v = node[key];
    if (Array.isArray(v)) {
      if (v.some((c) => some(c, pred))) return true;
    } else if (v && typeof v.type === 'string' && some(v, pred)) return true;
  }
  return false;
}
const hasDirective = (program, value) => program.body.some((s) => s.type === 'ExpressionStatement' && (s.directive === value || (s.expression?.type === 'Literal' && s.expression.value === value)));
function programOf(node) {
  let p = node;
  while (p.parent) p = p.parent;
  return p;
}

// 가져오기 경로를 프로젝트 루트 기준 상대 경로 후보로 바꾼다(확장자와 index 후보 포함). 패키지면 null
const candidateCache = new Map();
function importCandidates(context, source, aliases) {
  const cwd = context.cwd ?? process.cwd();
  const key = `${cwd}|${source.startsWith('.') ? dirname(context.filename ?? '') : ''}|${source}|${JSON.stringify(aliases ?? {})}`;
  if (!candidateCache.has(key)) candidateCache.set(key, findCandidates(context, source, aliases, cwd));
  return candidateCache.get(key);
}
function findCandidates(context, source, aliases, cwd) {
  let abs = null;
  if (source.startsWith('.')) abs = resolve(dirname(context.filename ?? ''), source);
  else {
    for (const [from, to] of Object.entries(aliases ?? {})) if (source.startsWith(from)) abs = resolve(cwd, to + source.slice(from.length));
  }
  if (!abs) return null;
  const base = relative(cwd, abs).replaceAll('\\', '/');
  const exts = ['.ts', '.tsx', '.js', '.jsx', '.mjs'];
  // 실제로 있는 파일을 먼저 쓴다(summary.ts를 summary.tsx로 잘못 읽지 않게). 없으면 쓴 그대로의 경로로 판정한다
  const all = [...exts.map((e) => base + e), ...exts.map((e) => `${base}/index${e}`)];
  const existing = all.filter((c) => existsSync(join(cwd, c)));
  return [base, ...existing];
}
const packageName = (source) => (source.startsWith('@') ? source.split('/').slice(0, 2).join('/') : source.split('/')[0]);

// 층은 위에서부터 처음 맞는 것을 쓴다. 그래서 api와 state를 먼저 두고, 기능 폴더의 나머지 .ts(filter, format, constants 등)는 domain이 받는다.
// 자리는 src/ 아래와 src/가 없는 프로젝트(Next 등)의 루트 둘 다 쓴다. 어느 층에도 맞지 않는 파일은 층 검사를 하지 않는다.
// shared(lib, utils)는 어디서나 가져올 수 있고 금지 패키지가 없다(기존 프로젝트의 lib에는 React 훅이 흔하다).
// harness.config.example.json의 frontend.layers는 이 값을 펼친 것이다. 바꾸면 함께 바꾼다.
const both = (globs) => globs.flatMap((g) => [`src/${g}`, g]);
const DEFAULT_LAYERS = [
  { name: 'api', files: both(['api/**', 'features/*/api.ts', 'features/*/api/**', 'features/*/data.ts']), mayImport: ['domain', 'api'] },
  { name: 'state', files: both(['hooks/**', 'stores/**', 'features/*/use*.ts', 'features/*/hooks.ts', 'features/*/hooks/**', 'features/*/queries.ts', 'features/*/store.ts', 'features/*/stores/**']), mayImport: ['domain', 'api', 'state'] },
  { name: 'shared', files: both(['lib/**', 'utils/**']), mayImport: ['domain', 'api', 'state', 'ui', 'shared'] },
  { name: 'domain', files: both(['domain/**', 'features/*/domain/**', 'features/*/*.ts', 'constants/**']), mayImport: ['domain'], forbidPackages: ['react', 'react-dom'] },
  { name: 'ui', files: both(['components/**', 'pages/**', 'routes/**', 'app/**', 'features/*/*.tsx', 'features/*/components/**']), mayImport: ['domain', 'state', 'ui'] },
];
// 타입만 가져오는 줄(import type, 모든 지정자가 type)은 실행 의존이 아니다
const typeOnly = (node) => node.importKind === 'type' || node.exportKind === 'type' || (node.specifiers?.length > 0 && node.specifiers.every((sp) => sp.importKind === 'type' || sp.exportKind === 'type'));

// A1 층과 의존 방향
const layerImports = rule(
  'layer-imports',
  { files: CODE_FILES, exclude: EXCLUDE_TESTS, allow: [], aliases: null, crossFeature: true, featureRoot: null },
  (context, opts) => {
    const layers = opts.layers ?? frontend(context).layers ?? DEFAULT_LAYERS;
    const layerOf = (rel) => layers.find((l) => matchAny(rel, l.files));
    // 별칭과 기능 폴더 기본값: src/가 없는 프로젝트(Next 등)는 @/가 루트를 가리킨다
    const hasSrc = projectFacts(cwdOf(context)).src;
    const aliases = opts.aliases ?? (hasSrc ? { '@/': 'src/', '~/': 'src/' } : { '@/': '', '~/': '' });
    const featureRoot = opts.featureRoot ?? (hasSrc ? 'src/features' : 'features');
    const rel = relPath(context);
    let own = layerOf(rel);
    const featureRe = new RegExp(`^${escapeRe(featureRoot)}/([^/]+)/`);
    const ownFeature = rel.match(featureRe)?.[1];
    const check = (node, source) => {
      if (typeof source !== 'string') return;
      const cands = importCandidates(context, source, aliases);
      if (!cands) {
        const pkg = packageName(source);
        if (own?.forbidPackages?.includes(pkg)) context.report({ node, message: `${own.name} 층은 ${pkg}를 가져오지 않는다. 계산과 판정은 React 없이 순수 함수로 쓰고, 상태와 효과는 state 층 훅으로 옮긴다(rules/architecture.md A1, A2).` });
        return;
      }
      if (opts.crossFeature && ownFeature) {
        const target = cands[0].match(featureRe)?.[1];
        if (target && target !== ownFeature && !/\/index(\.\w+)?$/.test(cands[0]) && cands[0] !== `${featureRoot}/${target}`) {
          context.report({ node, message: `기능 ${ownFeature}가 기능 ${target}의 안쪽 파일을 가져오지 않는다. 함께 쓰는 것은 공용(components/common, lib, hooks)으로 올리거나 그 기능의 index에서 내보낸다(rules/architecture.md A1).` });
          return;
        }
      }
      if (!own) return;
      const target = cands.map(layerOf).find(Boolean);
      if (target && target.name !== 'shared' && !own.mayImport.includes(target.name)) context.report({ node, message: `${own.name} 층은 ${target.name} 층을 가져오지 않는다(가져와도 되는 층: ${own.mayImport.join(', ')}). ${target.name === 'api' ? '화면은 api를 직접 부르지 않고 state 층 훅(쿼리)을 쓴다' : '아래 층이 위 층을 가져오지 않게 옮긴다'}(rules/architecture.md A1).` });
    };
    return {
      Program(node) {
        // Next 서버 컴포넌트는 서버에서 자료를 불러오는 자리라 api 층을 가져와도 된다
        if (own?.name === 'ui' && isServerComponent(context, node)) own = { ...own, name: '서버 컴포넌트', mayImport: [...own.mayImport, 'api'] };
      },
      ImportDeclaration(node) {
        if (typeOnly(node)) return;
        check(node, node.source.value);
      },
      ExportNamedDeclaration(node) {
        if (node.source && !typeOnly(node)) check(node, node.source.value);
      },
      ExportAllDeclaration(node) {
        check(node, node.source.value);
      },
      ImportExpression(node) {
        if (node.source.type === 'Literal') check(node, node.source.value);
      },
    };
  },
);

// A3 컴포넌트는 그리기만 한다
const noFetchInComponent = rule(
  'no-fetch-in-component',
  {
    files: ['**/components/**/*.tsx', '**/components/**/*.jsx', '**/pages/**/*.tsx', '**/pages/**/*.jsx', '**/features/*/*.tsx', '**/features/**/components/**', '**/app/**/*.tsx'],
    exclude: EXCLUDE_TESTS,
    allow: [],
  },
  (context, opts) => {
    const clients = opts.apiClients ?? frontend(context).apiClients ?? ['axios', 'ky', 'ofetch'];
    const message = (what) => `화면과 부품 파일에서 ${what}. 불러오기는 api 층 함수와 state 층 쿼리 훅으로 옮기고 화면은 그 훅만 쓴다(rules/architecture.md A3).`;
    const isFetch = (callee) => (callee.type === 'Identifier' && callee.name === 'fetch') || (callee.type === 'MemberExpression' && !callee.computed && callee.property.name === 'fetch' && ['window', 'globalThis', 'self'].includes(callee.object.name));
    const clientNames = new Set(); // import axios from 'axios'로 받은 이름
    const rootName = (callee) => {
      let c = callee;
      while (c?.type === 'MemberExpression') c = c.object;
      return c?.type === 'Identifier' ? c.name : '';
    };
    const isApiCall = (n) => n.type === 'CallExpression' && (isFetch(n.callee) || clientNames.has(rootName(n.callee)));
    let server = false;
    let setters = new Set();
    return {
      Program(node) {
        server = isServerComponent(context, node);
        setters = collectSetters(node);
      },
      CallExpression(node) {
        if (server) return;
        if (isFetch(node.callee)) return context.report({ node, message: message('fetch를 부르지 않는다') });
        if (!isUseEffect(node)) return;
        const cb = node.arguments[0];
        if (cb && FN_TYPES.has(cb.type) && effectLoads(cb, isApiCall, setters)) context.report({ node, message: message('useEffect 안에서 자료를 불러오지 않는다') });
      },
      ImportDeclaration(node) {
        if (server || typeOnly(node) || !clients.includes(packageName(node.source.value))) return;
        for (const sp of node.specifiers ?? []) if (sp.importKind !== 'type') clientNames.add(sp.local.name);
        context.report({ node, message: message(`API 클라이언트(${node.source.value})를 직접 가져오지 않는다`) });
      },
    };
  },
);

// 효과 본문이 자료를 불러오는가. 본문 바로 안(중첩 함수 제외)과, 본문에서 정의해 바로 부르는 함수(async IIFE 포함) 안만 본다.
// 잡는 것: fetch와 API 클라이언트 호출, 또는 호출 결과를 기다려(await, .then) 상태에 넣는 꼴(setX).
// 이벤트 처리기로 넘기는 함수 안, await import(), await document.fonts.ready 같은 것은 잡지 않는다.
const TIMER_FNS = new Set(['setTimeout', 'setInterval', 'setImmediate']);
const isSetterName = (name, setters) => (setters?.size ? setters.has(name) : /^set[A-Z]/.test(name) && !TIMER_FNS.has(name));
function walkShallow(node, visit) {
  if (!node || typeof node.type !== 'string') return;
  visit(node);
  for (const key of Object.keys(node)) {
    if (key === 'parent' || key === 'loc' || key === 'range') continue;
    const v = node[key];
    for (const c of Array.isArray(v) ? v : [v]) if (c && typeof c.type === 'string' && !FN_TYPES.has(c.type)) walkShallow(c, visit);
  }
}
function effectLoads(cb, isApiCall, setters) {
  const scopes = [cb];
  const local = new Map(); // 본문에서 정의한 함수 이름과 함수
  walkShallow(cb.body, (n) => {
    if (n.type === 'FunctionDeclaration' && n.id) local.set(n.id.name, n);
    if (n.type === 'VariableDeclarator' && n.id.type === 'Identifier' && n.init && FN_TYPES.has(n.init.type)) local.set(n.id.name, n.init);
  });
  // 함수 선언은 walkShallow가 들어가지 않으므로 본문 문장에서 따로 찾는다
  for (const st of cb.body.type === 'BlockStatement' ? cb.body.body : []) if (st.type === 'FunctionDeclaration' && st.id) local.set(st.id.name, st);
  for (let i = 0; i < scopes.length; i++) {
    walkShallow(scopes[i].body, (n) => {
      if (n.type !== 'CallExpression') return;
      if (FN_TYPES.has(n.callee.type) && !scopes.includes(n.callee)) scopes.push(n.callee); // (async () => {})()
      if (n.callee.type === 'Identifier' && local.has(n.callee.name) && !scopes.includes(local.get(n.callee.name))) scopes.push(local.get(n.callee.name));
    });
  }
  const isSetCallNode = (m) => m.type === 'CallExpression' && m.callee.type === 'Identifier' && isSetterName(m.callee.name, setters);
  const isThen = (n) => n.type === 'CallExpression' && n.callee.type === 'MemberExpression' && !n.callee.computed && n.callee.property.name === 'then' && n.callee.object.type === 'CallExpression';
  let api = false;
  let waits = false;
  let sets = false;
  for (const sc of scopes) {
    walkShallow(sc.body, (n) => {
      if (isApiCall(n)) api = true;
      if (n.type === 'AwaitExpression' && n.argument?.type === 'CallExpression') waits = true;
      if (isThen(n)) {
        waits = true;
        // .then((rows) => setRows(rows))와 .then(setRows)처럼 넘긴 콜백 안의 setState도 센다
        if (n.arguments.some((arg) => (arg.type === 'Identifier' && isSetterName(arg.name, setters)) || some(arg, isSetCallNode))) sets = true;
      }
      if (isSetCallNode(n)) sets = true;
    });
  }
  return api || (waits && sets);
}

// A5, A6 파생 값을 useEffect로 상태에 맞추지 않는다
// setState 판정: 이 파일에서 useState, useReducer 구조 분해로 받은 이름. 못 찾으면 set으로 시작하는 이름(타이머 함수는 뺀다)
const isSetCall = (stmt, setters) => stmt?.type === 'ExpressionStatement' && stmt.expression.type === 'CallExpression' && stmt.expression.callee.type === 'Identifier' && isSetterName(stmt.expression.callee.name, setters);
function onlySetCalls(stmt, setters) {
  if (!stmt) return true;
  if (stmt.type === 'BlockStatement') return stmt.body.length > 0 && stmt.body.every((x) => onlySetCalls(x, setters));
  if (stmt.type === 'IfStatement') return onlySetCalls(stmt.consequent, setters) && onlySetCalls(stmt.alternate, setters);
  return isSetCall(stmt, setters);
}
function collectSetters(program) {
  const setters = new Set();
  some(program, (n) => {
    if (n.type === 'VariableDeclarator' && n.id.type === 'ArrayPattern' && n.init?.type === 'CallExpression' && ['useState', 'useReducer'].includes(calleeName(n.init.callee))) {
      const second = n.id.elements[1];
      if (second?.type === 'Identifier') setters.add(second.name);
    }
    return false;
  });
  return setters;
}
const noEffectDerivedState = rule(
  'no-effect-derived-state',
  { files: CODE_FILES, exclude: EXCLUDE_TESTS, allow: [] },
  (context) => {
    const message = 'useEffect가 setState만 한다. 파생 값은 상태로 두지 말고 렌더 중에 순수 함수로 계산하고, 사용자 동작에 따른 값은 이벤트 처리기에서 바꾼다(rules/architecture.md A5, A6).';
    let setters = new Set();
    return {
      Program(node) {
        setters = collectSetters(node);
      },
      CallExpression(node) {
        if (!isUseEffect(node) || !node.arguments[1]) return;
        const cb = node.arguments[0];
        if (!cb || !FN_TYPES.has(cb.type)) return;
        const body = cb.body;
        const hit = body.type === 'BlockStatement' ? onlySetCalls(body, setters) : body.type === 'CallExpression' && body.callee.type === 'Identifier' && isSetterName(body.callee.name, setters);
        if (hit) context.report({ node, message });
      },
    };
  },
);

// A5 서버 상태를 복사하지 않는다
const noServerStateCopy = rule(
  'no-server-state-copy',
  { files: CODE_FILES, exclude: EXCLUDE_TESTS, allow: [], hooks: '^use\\w*Query$|^useSWR\\w*$' },
  (context, opts) => {
    const hookRe = new RegExp(opts.hooks);
    const queryVars = new Set(); // const q = useXQuery()
    const dataVars = new Set(); // const { data } = useXQuery(), const { data: books } = ...
    const message = '서버 상태(쿼리 결과)를 useState나 setState로 복사하지 않는다. 쿼리 결과를 그대로 쓰고, 고르거나 바꾼 값은 select나 렌더 중 계산으로 만든다(rules/architecture.md A5).';
    const isPropertyName = (n) => n.parent?.type === 'MemberExpression' && n.parent.property === n && !n.parent.computed;
    const refersData = (node) => some(node, (n) => (n.type === 'Identifier' && dataVars.has(n.name) && !isPropertyName(n)) || (n.type === 'MemberExpression' && !n.computed && n.object.type === 'Identifier' && queryVars.has(n.object.name) && n.property.name === 'data'));
    return {
      VariableDeclarator(node) {
        const init = node.init?.type === 'AwaitExpression' ? node.init.argument : node.init;
        if (init?.type !== 'CallExpression' || !hookRe.test(calleeName(init.callee))) return;
        if (node.id.type === 'Identifier') queryVars.add(node.id.name);
        else if (node.id.type === 'ObjectPattern') {
          for (const p of node.id.properties) if (p.type === 'Property' && propKey(p) === 'data') dataVars.add(p.value.type === 'AssignmentPattern' ? p.value.left.name : p.value.name);
        }
      },
      CallExpression(node) {
        const name = calleeName(node.callee);
        if (name === 'useState' && node.arguments[0] && refersData(node.arguments[0])) return context.report({ node, message });
        if (node.callee.type === 'Identifier' && isSetterName(name) && node.arguments[0] && insideUseEffect(node) && refersData(node.arguments[0])) context.report({ node, message });
      },
    };
  },
);

// A4 컴포넌트 안의 상수 표
// 키가 모두 CSS 속성 이름인 객체는 스타일 객체다(상수 표가 아니다)
const CSS_PROPS = new Set(['display', 'position', 'top', 'right', 'bottom', 'left', 'inset', 'width', 'height', 'minWidth', 'minHeight', 'maxWidth', 'maxHeight', 'margin', 'marginTop', 'marginRight', 'marginBottom', 'marginLeft', 'padding', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft', 'gap', 'rowGap', 'columnGap', 'flex', 'flexDirection', 'flexWrap', 'flexGrow', 'flexShrink', 'flexBasis', 'alignItems', 'alignContent', 'alignSelf', 'justifyContent', 'justifyItems', 'justifySelf', 'placeItems', 'placeContent', 'gridTemplateColumns', 'gridTemplateRows', 'gridColumn', 'gridRow', 'gridArea', 'overflow', 'overflowX', 'overflowY', 'color', 'background', 'backgroundColor', 'backgroundImage', 'border', 'borderColor', 'borderWidth', 'borderStyle', 'borderRadius', 'boxShadow', 'opacity', 'font', 'fontSize', 'fontWeight', 'fontFamily', 'lineHeight', 'letterSpacing', 'textAlign', 'textDecoration', 'textTransform', 'whiteSpace', 'wordBreak', 'textOverflow', 'cursor', 'pointerEvents', 'zIndex', 'transform', 'transition', 'visibility', 'boxSizing', 'outline', 'verticalAlign', 'objectFit', 'aspectRatio', 'userSelect', 'content']);
const cssObject = (obj) => obj.properties.length > 0 && obj.properties.every((p) => p.type === 'Property' && CSS_PROPS.has(propKey(p)));
const allStringValues = (obj) => obj.properties.length >= 3 && obj.properties.every((p) => p.type === 'Property' && ((p.value.type === 'Literal' && typeof p.value.value === 'string') || (p.value.type === 'TemplateLiteral' && p.value.expressions.length === 0)));
const optionArray = (arr) => arr.elements.length >= 2 && arr.elements.every((e) => e?.type === 'ObjectExpression' && ['value', 'label'].every((k) => e.properties.some((p) => p.type === 'Property' && propKey(p) === k)));
const RENDER_CONFIG_NAMES = ['columns', 'options', 'colDefs', 'columnDefs'];
const noInlineConstantMap = rule(
  'no-inline-constant-map',
  { files: SCREEN_FILES, exclude: EXCLUDE_TESTS, allow: [], skipNames: RENDER_CONFIG_NAMES },
  (context, opts) => {
    const message = (name) => `컴포넌트 안에 상수 표(${name})를 두지 않는다. 라벨 표, 톤 표, 선택지는 constants/나 features/<기능>/constants.ts로 옮겨 한 곳에서 정의한다(rules/architecture.md A4).`;
    return {
      VariableDeclarator(node) {
        if (node.id.type !== 'Identifier' || opts.skipNames.includes(node.id.name) || !node.init || !inComponent(node)) return;
        const v = node.init.type === 'TSAsExpression' || node.init.type === 'TSSatisfiesExpression' ? node.init.expression : node.init;
        if (/style/i.test(node.id.name)) return;
        if ((v.type === 'ObjectExpression' && allStringValues(v) && !cssObject(v)) || (v.type === 'ArrayExpression' && optionArray(v))) context.report({ node, message: message(node.id.name) });
      },
    };
  },
);

// F2 렌더마다 새로 만드는 설정(열 정의, 선택지)
const noRenderRecreatedConfig = rule(
  'no-render-recreated-config',
  { files: SCREEN_FILES, exclude: EXCLUDE_TESTS, allow: [], names: RENDER_CONFIG_NAMES },
  (context, opts) => {
    const fix = compilerOn(context) ? '렌더와 무관한 값이면 컴포넌트 밖 상수로 올린다' : '렌더와 무관한 값이면 컴포넌트 밖 상수로 올리고, props나 상태를 읽으면 useMemo로 감싼다';
    return {
      VariableDeclarator(node) {
        if (node.id.type !== 'Identifier' || !opts.names.includes(node.id.name) || !node.init || !inComponent(node)) return;
        const v = node.init.type === 'TSAsExpression' || node.init.type === 'TSSatisfiesExpression' ? node.init.expression : node.init;
        if (v.type === 'ArrayExpression' || v.type === 'ObjectExpression') context.report({ node, message: `${node.id.name}를 렌더마다 새로 만들지 않는다. ${fix}(rules/performance.md F2, rules/component-contract.md C7).` });
      },
    };
  },
);

// F2 Compiler가 켜져 있으면 수동 메모를 쓰지 않는다
const noManualMemo = rule(
  'no-manual-memo',
  { files: CODE_FILES, exclude: EXCLUDE_TESTS, allow: [], functions: ['useMemo', 'useCallback', 'memo'], marker: 'memo:' },
  (context, opts) => {
    if (!compilerOn(context)) return {};
    const text = sourceText(context);
    const markerRe = new RegExp(`//\\s*${escapeRe(opts.marker)}|/\\*\\s*${escapeRe(opts.marker)}`);
    const STATEMENT = /Statement$|Declaration$/;
    // 호출이 든 문장의 바로 위 줄들(빈 줄은 건너뜀)과 같은 줄 앞부분에 표시 주석이 있는가
    const marked = (node) => {
      let s = node;
      while (s.parent && !STATEMENT.test(s.type)) s = s.parent;
      if (s.parent?.type === 'ExportNamedDeclaration' || s.parent?.type === 'ExportDefaultDeclaration') s = s.parent;
      const before = text.slice(0, startOf(s));
      const lines = before.split('\n');
      const sameLine = text.slice(before.length - lines[lines.length - 1].length, startOf(node));
      if (markerRe.test(sameLine)) return true;
      for (let i = lines.length - 2; i >= 0; i--) {
        const line = lines[i].trim();
        if (!line) continue;
        if (markerRe.test(line)) return true;
        if (!line.startsWith('//') && !line.startsWith('*') && !line.startsWith('/*')) return false;
      }
      return false;
    };
    return {
      CallExpression(node) {
        const name = calleeName(node.callee);
        if (!opts.functions.includes(name) || marked(node)) return;
        context.report({ node, message: `React Compiler가 켜져 있으면 수동 메모(${name})를 쓰지 않는다. 측정으로 Compiler가 처리하지 못한 곳을 찾았을 때만 쓰고 바로 위에 "// memo: <측정한 것>" 주석을 단다(rules/performance.md F2).` });
      },
    };
  },
);

// A7 Next.js의 서버와 클라이언트 경계
const clientBoundary = rule(
  'client-boundary',
  { files: CODE_FILES, exclude: EXCLUDE_TESTS, allow: [], serverOnlyGlobs: ['**/server/**', '**/*.server.ts', '**/*.server.tsx'], entryFiles: ['app/**/page.tsx', 'app/**/layout.tsx', 'app/**/page.jsx', 'app/**/layout.jsx', 'src/app/**/page.tsx', 'src/app/**/layout.tsx', 'src/app/**/page.jsx', 'src/app/**/layout.jsx'], aliases: { '@/': 'src/', '~/': 'src/' } },
  (context, opts) => {
    if (frontend(context).framework !== 'next' && opts.framework !== 'next') return {};
    let client = false;
    return {
      Program(node) {
        client = hasDirective(node, 'use client');
        if (client && matchAny(relPath(context), opts.entryFiles)) context.report({ node: node.body[0] ?? node, message: "page.tsx와 layout.tsx에 'use client'를 붙이지 않는다. 서버 컴포넌트로 두고 상호작용이 필요한 잎 컴포넌트만 'use client' 파일로 뺀다(rules/architecture.md A7)." });
      },
      ImportDeclaration(node) {
        if (!client || node.importKind === 'type') return;
        const source = node.source.value;
        const cands = importCandidates(context, source, opts.aliases) ?? [];
        if (source === 'server-only' || cands.some((c) => matchAny(c, opts.serverOnlyGlobs))) context.report({ node, message: `'use client' 파일이 서버 전용 모듈(${source})을 가져오지 않는다. 서버에서 불러온 값을 props로 넘기거나 서버 동작(server action)으로 부른다(rules/architecture.md A7).` });
      },
    };
  },
);

// ---------- 디자인 안티패턴 (rules/anti-patterns.md) ----------
const PALETTE = /^(slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-(50|[1-9]00|950)$/;
const COLOR_PREFIX = /^(bg|text|border(?:-[trblxyse])?|ring-offset|ring|fill|stroke|from|via|to|outline|divide|shadow|decoration|accent|caret|placeholder|inset-ring|inset-shadow)-(.+)$/;
const ALWAYS_OK_COLOR = new Set(['transparent', 'current', 'inherit', 'initial']);
// 색이 아닌 같은 접두 유틸리티(크기, 정렬, 폭, 모양)
const NON_COLOR = {
  text: /^(xs|sm|base|lg|[2-9]?xl|left|center|right|justify|start|end|wrap|nowrap|balance|pretty|ellipsis|clip|shadow|shadow-(2xs|xs|sm|md|lg|none))$/,
  bg: /^(fixed|local|scroll|clip-.+|origin-.+|no-repeat|repeat.*|cover|contain|auto|center|top|bottom|left|right|(left|right)-(top|bottom)|none|gradient-to-.+|linear-.+|radial.*|conic.*|blend-.+|size-.+|position-.+)$/,
  border: /^(\d+|x|y|t|r|b|l|s|e|solid|dashed|dotted|double|hidden|none|collapse|separate|spacing.*)$/,
  ring: /^(\d+|inset)$/,
  'ring-offset': /^\d+$/,
  outline: /^(\d+|none|hidden|solid|dashed|dotted|double|offset-.+)$/,
  shadow: /^(none|2xs|xs|sm|md|lg|xl|2xl|inner)$/,
  decoration: /^(\d+|solid|double|dotted|dashed|wavy|auto|from-font|slice|clone)$/,
  fill: /^none$/,
  stroke: /^(\d+|none)$/,
  divide: /^(x|y|x-\d+|y-\d+|x-reverse|y-reverse|solid|dashed|dotted|double|none)$/,
  from: /^\d+%$/,
  via: /^\d+%$/,
  to: /^\d+%$/,
  accent: /^auto$/,
  'inset-ring': /^\d+$/,
  'inset-shadow': /^(none|2xs|xs|sm)$/,
};
const RADIUS_STEPS = ['none', 'xs', 'sm', '', 'md', 'lg', 'xl', '2xl', '3xl', '4xl'];
const tokenCache = new Map();
// 토큰 파일의 @theme 이름을 이름공간별로 읽는다(--color-primary → color: primary)
function themeNames(context) {
  const cwd = context.cwd ?? process.cwd();
  const conf = harnessConfig(context)?.tokens?.file;
  const list = (Array.isArray(conf) ? conf : conf ? [conf] : []).map((f) => (isAbsolute(f) ? f : join(cwd, f)));
  const key = list.join('|');
  if (!tokenCache.has(key)) {
    const names = {};
    for (const f of list) {
      if (!existsSync(f)) continue;
      for (const m of readFileSync(f, 'utf8').matchAll(/--(color|text|spacing|radius|shadow|font|inset-shadow|drop-shadow)-([\w-]+)\s*:/g)) (names[m[1]] ??= new Set()).add(m[2]);
    }
    tokenCache.set(key, list.length && Object.keys(names).length ? names : null);
  }
  return tokenCache.get(key);
}

// S10, X4, X10 토큰 밖 색, 큰 모서리, 그림자, 단계 밖 간격
const noOffTokenClass = rule(
  'no-off-token-class',
  { ...CLASS_DEFAULTS, files: SCREEN_FILES, exclude: EXCLUDE_TESTS, allow: [], allowBlackWhite: true, maxRadius: 'lg', allowFull: true, allowShadowFiles: [], spacingScale: null },
  (context, opts) => {
    const theme = themeNames(context);
    const colors = theme?.color ?? new Set();
    // 랜딩 파일은 모서리와 그림자(X4)를 taste-skill에 맡긴다. 기본 팔레트와 토큰 밖 색(X10)은 그대로 잡는다
    const landing = isLandingFile(context);
    const shadowOk = landing || matchAny(relPath(context), opts.allowShadowFiles);
    const maxRadius = RADIUS_STEPS.indexOf(opts.maxRadius === 'DEFAULT' ? '' : opts.maxRadius);
    const problem = (t) => {
      const { utility } = splitClass(t);
      const u = utility.replace(/^-/, '');
      // 모서리
      const r = u.match(/^rounded(?:-(?:[trblse]|tl|tr|br|bl|ss|se|es|ee|s|e))?(?:-(.+))?$/);
      if (r) {
        const step = r[1] ?? '';
        if (landing) return null;
        if (step === 'full') return opts.allowFull ? null : `${t}: 둥근 모서리 full(X4)`;
        if (theme?.radius?.has(step) || step.startsWith('[')) return null;
        const i = RADIUS_STEPS.indexOf(step);
        return i > maxRadius && maxRadius >= 0 ? `${t}: ${opts.maxRadius}보다 큰 모서리(X4)` : null;
      }
      // 간격 단계
      if (opts.spacingScale) {
        const s = u.match(/^(?:p[xytrblse]?|m[xytrblse]?|gap(?:-[xy])?|space-[xy])-(\d+(?:\.\d+)?)$/);
        if (s && !opts.spacingScale.map(String).includes(s[1])) return `${t}: 간격 단계(${opts.spacingScale.join(', ')}) 밖(X10)`;
      }
      const m = u.match(COLOR_PREFIX);
      if (!m) return null;
      const prefix = m[1].startsWith('border') ? 'border' : m[1];
      const rest = m[2].replace(/\/[\w.[\]]+$/, '');
      if (rest.startsWith('[') || rest.startsWith('(')) return null; // 임의 값은 no-hardcoded-style이 본다
      if (prefix === 'shadow' && /^(md|lg|xl|2xl)$/.test(rest)) return shadowOk ? null : `${t}: 큰 그림자는 떠 있는 창과 덮는 창에만(X4)`;
      if (NON_COLOR[prefix]?.test(rest)) return null;
      if (ALWAYS_OK_COLOR.has(rest)) return null;
      if (rest === 'black' || rest === 'white') return opts.allowBlackWhite ? null : `${t}: 기본 색 ${rest}(X10)`;
      if (PALETTE.test(rest)) return `${t}: Tailwind 기본 팔레트(X10)`;
      if (!theme) return null;
      const ns = { text: 'text', shadow: 'shadow', 'inset-shadow': 'inset-shadow' }[prefix];
      if (colors.has(rest) || (ns && theme[ns]?.has(rest))) return null;
      if (/^\d+$/.test(rest)) return null;
      return `${t}: 토큰 파일에 없는 이름(X10). 색이면 토큰 이름을 쓰고, 색이 아니면 Tailwind에 있는 클래스인지 본다`;
    };
    return classVisitor(opts, (parts) => {
      for (const p of parts) {
        for (const t of tokens(p.value)) {
          const hit = problem(t);
          if (hit) context.report({ node: p.node, message: `토큰 밖 클래스를 쓰지 않는다(${hit}). 토큰 이름(색, 모서리, 그림자, 간격)만 쓴다(rules/appearance.md S10, rules/anti-patterns.md X4, X10).` });
        }
      }
    });
  },
);

// S11, X1, X2, X5, X7, X8, X9 AI가 만든 티가 나는 클래스와 이모지
// 그림으로 보이는 이모지만 잡는다: 기본이 그림 표현(Emoji_Presentation)이거나 변형 선택자(U+FE0F)가 붙은 것.
// ▶ ⚙ ✔ ✓ ★ 같은 글자 기호(기본이 글자 표현)는 잡지 않는다
const EMOJI = /\p{Emoji_Presentation}|\p{Extended_Pictographic}\uFE0F/u;
const NOT_EMOJI = /[©®™←-⇿]/gu;
const hasEmoji = (s) => typeof s === 'string' && EMOJI.test(s.replace(NOT_EMOJI, ''));
const SLOP_CLASS = {
  gradient: { test: (u) => /^(bg-gradient-|bg-linear-|bg-radial|bg-conic|from-|via-|to-)/.test(u), message: '그라데이션 대신 토큰의 단색을 쓰고, 강조는 굵기와 크기, 주색 하나로 한다(rules/anti-patterns.md X1)' },
  clipText: { test: (u) => u === 'bg-clip-text', message: '그라데이션 글자를 쓰지 않는다. 제목은 토큰의 글자색 하나다(rules/anti-patterns.md X1)' },
  backdrop: { test: (u) => /^backdrop-/.test(u), message: '유리 효과(backdrop) 대신 불투명한 면 토큰을 쓴다(rules/anti-patterns.md X2)' },
  hoverTransform: { test: (u, v) => v.some((x) => /(^|-)hover$/.test(x)) && /^-?(scale|translate|rotate)(-|$)/.test(u), message: 'hover에 크기나 위치를 움직이지 않는다. 상태 변화는 색과 투명도로 짧게 보인다(rules/anti-patterns.md X9)' },
  transitionAll: { test: (u) => u === 'transition-all', message: 'transition-all 대신 바뀌는 속성만(transition-colors 등) 짧게 쓴다(rules/anti-patterns.md X9)' },
  pulse: { test: (u) => /^animate-(pulse|bounce|ping)$/.test(u), message: '장식 움직임(pulse, bounce, ping)을 쓰지 않는다. 불러오는 중 표시는 공용 부품 하나가 맡는다(rules/anti-patterns.md X9)' },
};
const noSlopPattern = rule(
  'no-slop-pattern',
  { ...CLASS_DEFAULTS, files: SCREEN_FILES, exclude: EXCLUDE_TESTS, allow: [], patterns: {}, accentBorderMinPx: 3, landingRelax: ['gradient', 'backdrop', 'hoverTransform', 'transitionAll'] },
  (context, opts) => {
    // 랜딩 파일은 바탕 그라데이션, 유리 효과, hover 들림, transition-all을 taste-skill에 맡긴다. 그라데이션 글자와 이모지, 대문자 머리말은 그대로 잡는다
    const landing = isLandingFile(context) ? new Set(opts.landingRelax) : new Set();
    const on = (k) => opts.patterns?.[k] !== false && !landing.has(k);
    const accent = (u) => {
      const m = u.match(/^border-[lrse]-(\d+)$/) ?? u.match(/^border-[lrse]-\[(\d+(?:\.\d+)?)px\]$/);
      return m && Number(m[1]) >= opts.accentBorderMinPx;
    };
    const handlers = classVisitor(opts, (parts, container) => {
      const all = parts.flatMap((p) => tokens(p.value)).map(splitClass);
      const found = [];
      for (const [k, c] of Object.entries(SLOP_CLASS)) if (on(k) && all.some(({ utility, variants }) => c.test(utility, variants))) found.push(c.message);
      if (on('accentBorder') && all.some(({ utility }) => accent(utility))) found.push('왼쪽 굵은 색 막대를 쓰지 않는다. 상태는 배지 글자와 색, 알림은 공용 알림 부품으로 보인다(rules/anti-patterns.md X5)');
      if (on('uppercaseLabel') && all.some(({ utility }) => utility === 'uppercase') && all.some(({ utility }) => /^tracking-(?!normal$|tight$|tighter$)/.test(utility))) found.push('작은 대문자 머리말(uppercase와 자간)을 쓰지 않는다. 한국어 제목 하나로 묶는다(rules/anti-patterns.md X8)');
      for (const message of found) context.report({ node: container, message });
    });
    const emojiMessage = '화면 글에 이모지를 쓰지 않는다. 뜻이 필요하면 아이콘 체계의 아이콘을, 아니면 글자만 쓴다(rules/anti-patterns.md X7).';
    const inJsx = (node) => {
      for (let p = node.parent; p; p = p.parent) {
        if (p.type === 'JSXAttribute' || p.type === 'JSXExpressionContainer') return true;
        if (p.type === 'Program' || FN_TYPES.has(p.type)) return false;
      }
      return false;
    };
    return {
      ...handlers,
      JSXText(node) {
        if (on('emoji') && hasEmoji(node.value)) context.report({ node, message: emojiMessage });
      },
      Literal(node) {
        if (on('emoji') && hasEmoji(node.value) && inJsx(node)) context.report({ node, message: emojiMessage });
      },
      TemplateElement(node) {
        if (on('emoji') && hasEmoji(node.value?.cooked) && inJsx(node)) context.report({ node, message: emojiMessage });
      },
      JSXAttribute(node) {
        handlers.JSXAttribute(node);
        if (attrName(node) !== 'style' || !node.value) return;
        for (const p of styleProperties(node.value)) {
          const key = propKey(p);
          const v = p.value?.type === 'Literal' && typeof p.value.value === 'string' ? p.value.value : '';
          if (on('gradient') && /^(background|backgroundImage)$/.test(key) && /gradient\(/.test(v)) context.report({ node: p, message: SLOP_CLASS.gradient.message });
          else if (on('backdrop') && /^(backdropFilter|WebkitBackdropFilter)$/.test(key)) context.report({ node: p, message: SLOP_CLASS.backdrop.message });
          else if (on('clipText') && /^(backgroundClip|WebkitBackgroundClip)$/.test(key) && v === 'text') context.report({ node: p, message: SLOP_CLASS.clipText.message });
        }
      },
    };
  },
);

// W3, X12~X14 slop 문구
const COPY_ATTRS = ['title', 'placeholder', 'aria-label', 'alt', 'label', 'description', 'message', 'emptyText', 'helperText'];
const NOTIFY_CALLS = /^(toast|alert|notify|confirm|showToast|addToast|enqueueSnackbar|message|notification)$/;
const noSlopCopy = rule(
  'no-slop-copy',
  { files: SCREEN_FILES, exclude: EXCLUDE_TESTS, allow: [], words: ['성공적으로', 'Oops', '앗!', '이런!', 'Lorem', 'lorem ipsum', '환영합니다', 'Welcome', '홍길동', 'user@example.com', 'John Doe', '아직 데이터가 없', '해 보세요', '오셨군요', '반가워요'], allowExclamation: false },
  (context, opts) => {
    const words = opts.words.map((w) => ({ w, re: new RegExp(escapeRe(w), /[a-z]/i.test(w) ? 'i' : '') }));
    const check = (value, node) => {
      if (typeof value !== 'string' || !value.trim()) return;
      const hit = words.find(({ re }) => re.test(value));
      if (hit) return context.report({ node, message: `틀에 박힌 문구("${hit.w}")를 쓰지 않는다. 무엇이 됐는지나 무엇이 비었는지와 다음 동작을 담담하게 쓴다(rules/wording.md W3, rules/anti-patterns.md X14).` });
      if (!opts.allowExclamation && /[가-힣][^!]*!\s*$/.test(value.trim())) context.report({ node, message: '화면 문구를 느낌표로 끝내지 않는다. 마침표나 끝맺음 없이 담담하게 쓴다(rules/wording.md W3, rules/anti-patterns.md X14).' });
    };
    const copyContext = (node) => {
      for (let p = node.parent; p; p = p.parent) {
        if (p.type === 'JSXAttribute') return COPY_ATTRS.includes(attrName(p));
        if (p.type === 'JSXExpressionContainer') return p.parent?.type === 'JSXElement' || p.parent?.type === 'JSXFragment';
        if (p.type === 'CallExpression') {
          const c = p.callee.type === 'MemberExpression' ? p.callee.object : p.callee;
          return NOTIFY_CALLS.test(c.type === 'Identifier' ? c.name : '');
        }
        if (p.type === 'Program' || p.type === 'ImportDeclaration' || FN_TYPES.has(p.type)) return false;
      }
      return false;
    };
    return {
      JSXText(node) {
        check(node.value, node);
      },
      Literal(node) {
        if (copyContext(node)) check(node.value, node);
      },
      TemplateElement(node) {
        if (copyContext(node)) check(node.value?.cooked, node);
      },
    };
  },
);

// X12 빈 플레이스홀더 이미지
const noPlaceholderAsset = rule(
  'no-placeholder-asset',
  { files: CODE_FILES, exclude: EXCLUDE_TESTS, allow: [], hosts: ['via.placeholder.com', 'placehold.co', 'placekitten.com', 'picsum.photos', 'pravatar.cc', 'source.unsplash.com', 'randomuser.me', 'dummyimage.com'] },
  (context, opts) => {
    const message = (h) => `무작위 플레이스홀더 이미지(${h})를 쓰지 않는다. 프로젝트 목 자료나 머리글자 원을 쓴다(rules/anti-patterns.md X12).`;
    const check = (value, node) => {
      if (typeof value !== 'string') return;
      const h = opts.hosts.find((x) => value.includes(x));
      if (h) context.report({ node, message: message(h) });
    };
    return {
      Literal(node) {
        check(node.value, node);
      },
      TemplateElement(node) {
        check(node.value?.cooked, node);
      },
    };
  },
);

export default {
  meta: { name: 'design' },
  rules: {
    'no-fixed-content-width': noFixedContentWidth,
    'no-dashed-border': noDashedBorder,
    'no-heavy-focus-style': noHeavyFocusStyle,
    'no-dot-before-badge': noDotBeforeBadge,
    'no-direct-document-listener': noDirectDocumentListener,
    'no-raw-aria-modal': noRawAriaModal,
    'no-relative-date': noRelativeDate,
    'no-hardcoded-style': noHardcodedStyle,
    'no-bulk-label': noBulkLabel,
    'no-class-combination': noClassCombination,
    'no-date-field-in-popover': noDateFieldInPopover,
    'no-raw-viewport-check': noRawViewportCheck,
    'layer-imports': layerImports,
    'no-fetch-in-component': noFetchInComponent,
    'no-effect-derived-state': noEffectDerivedState,
    'no-server-state-copy': noServerStateCopy,
    'no-inline-constant-map': noInlineConstantMap,
    'no-render-recreated-config': noRenderRecreatedConfig,
    'no-manual-memo': noManualMemo,
    'client-boundary': clientBoundary,
    'no-off-token-class': noOffTokenClass,
    'no-slop-pattern': noSlopPattern,
    'no-slop-copy': noSlopCopy,
    'no-placeholder-asset': noPlaceholderAsset,
  },
};
