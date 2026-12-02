// Claude Code 훅이 함께 쓰는 것: 표준 입력 읽기, 설정 읽기, 대화 기록에서 이번 턴 꺼내기, 막기 출력.
// 훅은 표준 입력으로 JSON(session_id, transcript_path, cwd, hook_event_name, stop_hook_active, tool_name, tool_input 등)을 받는다.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export const DEFAULT_HOOKS = {
  language: 'ko',
  minLanguageRatio: 0.5,
  minLetters: 40,
  claimWords: ['확인함', '확인했다', '통과', '점검했다', '검증했다'],
  evidenceTools: ['Bash', 'PowerShell', 'mcp__'],
  checklistMarker: '점검표:',
  // 답에 바로 적는 점검표 항목 수의 상한. 넘으면 항목별 대조는 점검표 파일(project.outDir/checklist.md)에 적고 답에는 요약 한 줄만 둔다
  checklistInlineMax: 4,
  screenCheckCommands: ['design-shots', 'slop-audit', 'responsive-audit', 'behavior-audit'],
  skills: [],
};

export async function readInput() {
  let raw = '';
  for await (const chunk of process.stdin) raw += chunk;
  return raw.trim() ? JSON.parse(raw) : {};
}

export function loadHookConfig(cwd) {
  const file = join(cwd || process.cwd(), process.env.HARNESS_CONFIG || 'harness.config.json');
  let config = {};
  if (existsSync(file)) {
    try {
      config = JSON.parse(readFileSync(file, 'utf8'));
    } catch {
      config = {};
    }
  }
  return { config, hooks: { ...DEFAULT_HOOKS, ...(config.hooks ?? {}) } };
}

// 대화 기록(JSONL). 한 줄이 한 항목: { type: 'user' | 'assistant', message: { content: string | 블록[] } }
export function readTranscript(path) {
  if (!path || !existsSync(path)) return [];
  return readFileSync(path, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((line) => {
      try {
        return JSON.parse(line);
      } catch {
        return null;
      }
    })
    .filter(Boolean);
}

const blocks = (entry) => {
  const c = entry?.message?.content;
  if (typeof c === 'string') return [{ type: 'text', text: c }];
  return Array.isArray(c) ? c : [];
};

// 사람이 친 말인가(도구 결과만 담은 user 항목은 아니다)
const isPrompt = (entry) => entry.type === 'user' && !entry.isMeta && blocks(entry).some((b) => b.type === 'text');

// 이번 턴: 마지막 사람 말 뒤의 항목들
export function currentTurn(entries) {
  let start = 0;
  for (let i = entries.length - 1; i >= 0; i--) {
    if (isPrompt(entries[i])) {
      start = i + 1;
      break;
    }
  }
  const turn = entries.slice(start);
  const texts = [];
  const tools = [];
  for (const e of turn) {
    if (e.type !== 'assistant') continue;
    for (const b of blocks(e)) {
      if (b.type === 'text' && b.text?.trim()) texts.push(b.text);
      if (b.type === 'tool_use') tools.push({ name: b.name, input: b.input ?? {} });
    }
  }
  return { texts, tools };
}

// 세션 전체에서 셸 도구(Bash, PowerShell)로 돌린 명령 글
export function sessionCommands(entries) {
  const out = [];
  for (const e of entries) {
    if (e.type !== 'assistant') continue;
    for (const b of blocks(e)) if (b.type === 'tool_use' && /^(Bash|PowerShell)$/.test(b.name) && typeof b.input?.command === 'string') out.push(b.input.command);
  }
  return out;
}

// 코드 블록, 인라인 코드, 주소, 경로를 뺀 글
export function prose(text) {
  return text
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`[^`]*`/g, ' ')
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/(?:[A-Za-z]:)?[\\/][\w.\\/-]+/g, ' ');
}

// 막기. Stop과 SubagentStop 훅은 decision block이면 에이전트가 이유를 읽고 이어서 고친다
export function block(reason) {
  process.stdout.write(JSON.stringify({ decision: 'block', reason }));
  process.exit(0);
}

export function addContext(event, text) {
  process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: event, additionalContext: text } }));
  process.exit(0);
}
