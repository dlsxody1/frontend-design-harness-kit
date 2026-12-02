import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// 훅을 가짜 대화 기록으로 돌려 막을 때 막고, 막지 않을 때 지나가는지 본다.
const hooksDir = fileURLToPath(new URL('..', import.meta.url));
let dir;
let n = 0;

before(() => {
  dir = mkdtempSync(join(tmpdir(), 'design-hooks-'));
  mkdirSync(join(dir, 'src/pages'), { recursive: true });
  writeFileSync(join(dir, 'harness.config.json'), JSON.stringify({ project: { screenGlobs: ['src/pages/**/*.tsx'] }, hooks: { skills: ['visual-critique:critique-screen'] } }));
});
after(() => rmSync(dir, { recursive: true, force: true }));

const user = (text) => ({ type: 'user', message: { role: 'user', content: text } });
const said = (text) => ({ type: 'assistant', message: { role: 'assistant', content: [{ type: 'text', text }] } });
const used = (name, input = {}) => ({ type: 'assistant', message: { role: 'assistant', content: [{ type: 'tool_use', id: `t${n}`, name, input }] } });
const result = () => ({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: `t${n}`, content: 'ok' }] } });

function run(script, entries, extra = {}) {
  const transcript = join(dir, `t${++n}.jsonl`);
  writeFileSync(transcript, entries.map((e) => JSON.stringify(e)).join('\n'));
  const r = spawnSync(process.execPath, [join(hooksDir, script)], { input: JSON.stringify({ session_id: `s${n}`, transcript_path: transcript, cwd: dir, ...extra }), encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout ? JSON.parse(r.stdout) : null;
}

test('언어: 이번 턴의 영어 중간 답을 막고, 한국어 답과 코드는 지나간다', () => {
  const english = 'I checked the overflow on the employee list and everything looks fine now, moving on to the next screen.';
  assert.equal(run('stop-language.mjs', [user('고쳐 줘'), said(english), said('다 고쳤다.')])?.decision, 'block');
  assert.equal(run('stop-language.mjs', [user('고쳐 줘'), said('넘침을 고쳤다. 아래 명령으로 확인했다.\n```\nnpm run build && npm run lint -- --format json src/pages/List.tsx\n```')]), null);
  // 앞 턴의 영어는 보지 않는다
  assert.equal(run('stop-language.mjs', [user('a'), said(english), user('다음'), said('한국어로 답한다. 넘침은 없다고 결과 파일에 적혀 있다.')]), null);
  // 다시 막지 않는다
  assert.equal(run('stop-language.mjs', [user('고쳐 줘'), said(english)], { stop_hook_active: true }), null);
});

test('언어(앞): 매 턴과 하위 에이전트 시작에 설정 언어 안내를 넣는다', () => {
  const turn = run('prompt-language.mjs', [], { hook_event_name: 'UserPromptSubmit', prompt: 'fix it' });
  assert.equal(turn.hookSpecificOutput.hookEventName, 'UserPromptSubmit');
  assert.match(turn.hookSpecificOutput.additionalContext, /한국어/);
  assert.match(turn.hookSpecificOutput.additionalContext, /하위 에이전트/);
  const sub = run('prompt-language.mjs', [], { hook_event_name: 'SubagentStart', agent_type: 'researcher' });
  assert.equal(sub.hookSpecificOutput.hookEventName, 'SubagentStart');
  assert.match(sub.hookSpecificOutput.additionalContext, /보고/);
  // 언어를 바꾸면 그 언어로 쓴 안내가 나가고, 모르는 언어면 아무것도 넣지 않는다
  const other = mkdtempSync(join(tmpdir(), 'design-hooks-lang-'));
  try {
    writeFileSync(join(other, 'harness.config.json'), JSON.stringify({ hooks: { language: 'en' } }));
    const en = run('prompt-language.mjs', [], { hook_event_name: 'UserPromptSubmit', cwd: other });
    assert.match(en.hookSpecificOutput.additionalContext, /^Write everything/);
    writeFileSync(join(other, 'harness.config.json'), JSON.stringify({ project: { language: 'xx' }, hooks: { language: 'xx' } }));
    assert.equal(run('prompt-language.mjs', [], { hook_event_name: 'UserPromptSubmit', cwd: other }), null);
  } finally {
    rmSync(other, { recursive: true, force: true });
  }
});

test('주장: 부르지 않은 스킬로 확인했다는 줄을 막는다', () => {
  assert.equal(run('stop-claims.mjs', [user('평가해 줘'), used('Bash'), result(), said('critique-screen으로 점검했다. 위계 4점.')])?.decision, 'block');
  assert.equal(run('stop-claims.mjs', [user('평가해 줘'), used('Skill', { skill: 'visual-critique:critique-screen' }), result(), used('Bash'), result(), said('critique-screen으로 점검했다. 위계 4점.')]), null);
});

test('주장: 확인 도구를 하나도 쓰지 않은 턴의 확인 주장을 막는다', () => {
  assert.equal(run('stop-claims.mjs', [user('됐어?'), said('화면에서 확인함. 모두 통과.')])?.decision, 'block');
  assert.equal(run('stop-claims.mjs', [user('됐어?'), used('Bash'), result(), said('빌드와 시험을 돌렸고 모두 통과.')]), null);
  assert.equal(run('stop-claims.mjs', [user('뭐 했어?'), said('목록 화면의 열 폭을 바꿨다. 아직 띄워 보지 못했다.')]), null);
});

test('점검표: 화면 파일을 고친 세션은 점검표 줄 없이 끝나지 못한다', () => {
  const session = `screen-1-${process.pid}`;
  const edit = run('post-edit-screen.mjs', [], { session_id: session, tool_name: 'Edit', tool_input: { file_path: join(dir, 'src/pages/List.tsx') } });
  assert.match(edit.hookSpecificOutput.additionalContext, /점검표:/);
  const stop = (text) => run('stop-checklist.mjs', [user('고쳐 줘'), said(text)], { session_id: session });
  assert.equal(stop('열 폭을 고쳤다.')?.decision, 'block');
  // 화면 점검 스크립트를 한 번도 돌리지 않았으면 점검표 줄이 있어도 한 번 막는다
  assert.match(stop('열 폭을 고쳤다.\n점검표: L1 못 봄 / M5 못 봄')?.reason ?? '', /화면 점검 스크립트/);
  // 스크립트를 읽기만 한 명령은 돌린 것으로 치지 않는다(앞의 막음은 한 번뿐이라 새 세션으로 본다)
  const s2 = `screen-1b-${process.pid}`;
  run('post-edit-screen.mjs', [], { session_id: s2, tool_name: 'Edit', tool_input: { file_path: join(dir, 'src/pages/List.tsx') } });
  assert.equal(run('stop-checklist.mjs', [user('고쳐 줘'), used('Bash', { command: 'cat design-harness/scripts/design-shots.mjs' }), result(), said('점검표: L1 통과')], { session_id: s2 })?.decision, 'block');
  // 한 번 막은 뒤에는 이유를 적은 점검표 줄로 끝낼 수 있다
  assert.equal(stop('열 폭을 고쳤다.\n점검표: L1 못 봄(개발 서버를 띄울 수 없음) / M5 못 봄(같은 이유)'), null);
  // 점검표 줄을 적은 뒤에는 목록이 비워져 다시 막지 않는다
  assert.equal(stop('다른 이야기.'), null);
});

test('점검표: 화면 점검 스크립트를 돌린 세션은 점검표 줄로 끝낸다', () => {
  const session = `screen-4-${process.pid}`;
  run('post-edit-screen.mjs', [], { session_id: session, tool_name: 'Edit', tool_input: { file_path: join(dir, 'src/pages/List.tsx') } });
  const entries = [user('고쳐 줘'), used('Bash', { command: 'node design-harness/scripts/design-shots.mjs --route /list' }), result(), said('점검표: L1 통과(넘침 json 비어 있음)')];
  assert.equal(run('stop-checklist.mjs', entries, { session_id: session }), null);
});

test('점검표: 항목이 많으면 한 번 막고 파일로 보내게 하고, 파일을 가리키는 줄은 파일이 있어야 끝난다', () => {
  const session = `screen-5-${process.pid}`;
  run('post-edit-screen.mjs', [], { session_id: session, tool_name: 'Edit', tool_input: { file_path: join(dir, 'src/pages/List.tsx') } });
  const ran = [user('고쳐 줘'), used('Bash', { command: 'node design-harness/scripts/slop-audit.mjs' }), result()];
  const stop = (text) => run('stop-checklist.mjs', [...ran, said(text)], { session_id: session });
  const long = '점검표: M1 통과(a) / M2 통과(b) / L1 통과(c) / L2 통과(d) / S1 고침(e) / M9 못 봄(f)';
  assert.match(stop(long)?.reason ?? '', /\.design-review\/checklist\.md에 적고/);
  // 파일을 가리키는데 파일이 없으면 막는다
  const short = '점검표: .design-review/checklist.md (통과 4, 고침 1, 못 봄 1: M9)';
  assert.match(stop(short)?.reason ?? '', /파일이 없다/);
  mkdirSync(join(dir, '.design-review'), { recursive: true });
  writeFileSync(join(dir, '.design-review/checklist.md'), '- M1 통과(a)\n');
  try {
    assert.equal(stop(short), null);
  } finally {
    rmSync(join(dir, '.design-review'), { recursive: true, force: true });
  }
  // 네 개 이하는 답에 바로 적어도 된다
  const s2 = `screen-6-${process.pid}`;
  run('post-edit-screen.mjs', [], { session_id: s2, tool_name: 'Edit', tool_input: { file_path: join(dir, 'src/pages/List.tsx') } });
  assert.equal(run('stop-checklist.mjs', [...ran, said('점검표: M1 통과(a) / L1 통과(b) / S1 고침(c) / M9 못 봄(d)')], { session_id: s2 }), null);
});

test('점검표: 화면 밖 파일과 시험 파일은 적지 않는다', () => {
  const session = `screen-2-${process.pid}`;
  assert.equal(run('post-edit-screen.mjs', [], { session_id: session, tool_input: { file_path: join(dir, 'README.md') } }), null);
  assert.equal(run('post-edit-screen.mjs', [], { session_id: session, tool_input: { file_path: join(dir, 'src/pages/List.test.tsx') } }), null);
  assert.equal(run('stop-checklist.mjs', [user('a'), said('끝.')], { session_id: session }), null);
});

test('점검표: 깊은 폴더의 화면 파일도 적는다', () => {
  const session = `screen-3-${process.pid}`;
  const edit = run('post-edit-screen.mjs', [], { session_id: session, tool_input: { file_path: join(dir, 'src/pages/a/b/Deep.tsx') } });
  assert.match(edit.hookSpecificOutput.additionalContext, /src\/pages\/a\/b\/Deep\.tsx/);
  assert.equal(run('stop-checklist.mjs', [user('a'), used('Bash', { command: 'node design-harness/scripts/slop-audit.mjs' }), result(), said('점검표: L1 통과(측정 json)')], { session_id: session }), null);
});
