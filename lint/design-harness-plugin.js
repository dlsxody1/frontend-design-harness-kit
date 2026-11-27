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
import { isAbsolute, join, relative } from 'node:path';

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
  },
};
