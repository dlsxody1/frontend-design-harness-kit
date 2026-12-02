#!/usr/bin/env node
// Stop 훅: 이 세션에 화면 파일을 고쳤는데 끝내는 글에 점검표 대조 결과가 없으면 막는다.
// 점검표 줄(checklistMarker로 시작하는 줄)이 있으면 적어 둔 목록을 비운다.
// 점검표 줄이 있어도 이 세션에 화면 점검 스크립트(설정 hooks.screenCheckCommands)를 한 번도 돌리지 않았으면 한 번 막는다.
// 실험에서 하네스를 깐 작업자가 캡처와 점검을 건너뛰고 "못 봄"만 적고 끝낸 일이 있었다.
// 항목이 많으면(hooks.checklistInlineMax 초과) 답이 점검표로 덮인다. 항목별 대조는 점검표 파일에 적고 답에는
// "점검표: .design-review/checklist.md (통과 9, 고침 2, 못 봄 1: M9)" 한 줄만 두게 한 번 막는다. 줄이 파일을 가리키면 파일이 있어야 한다.
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { isAbsolute, join, relative } from 'node:path';
import { block, currentTurn, loadHookConfig, readInput, readTranscript, sessionCommands } from './lib.mjs';

const input = await readInput();
if (input.stop_hook_active) process.exit(0);
const path = join(tmpdir(), `design-harness-${input.session_id || 'default'}.json`);
if (!existsSync(path)) process.exit(0);
const state = JSON.parse(readFileSync(path, 'utf8'));
if (!state.files?.length) process.exit(0);
const { config, hooks } = loadHookConfig(input.cwd);
const entries = readTranscript(input.transcript_path);
const { texts } = currentTurn(entries);
const marker = hooks.checklistMarker;
const checklistFile = join(config.project?.outDir ?? '.design-review', 'checklist.md').split('\\').join('/');
const markerLine = texts.flatMap((t) => t.split('\n')).map((l) => l.trim()).find((l) => l.startsWith(marker));
if (markerLine) {
  const cwd = input.cwd || process.cwd();
  const named = markerLine.match(/[\w./\\-]*checklist\.md/)?.[0];
  if (named) {
    const abs = isAbsolute(named) ? named : join(cwd, named);
    if (!existsSync(abs)) {
      block(`점검표 줄이 ${named}을 가리키는데 파일이 없다(${relative(cwd, abs) || abs}). 항목별 대조를 그 파일에 적고 끝낸다.`);
      process.exit(0);
    }
  } else {
    const items = markerLine.slice(marker.length).split(' / ').filter((x) => x.trim()).length;
    if (items > hooks.checklistInlineMax && !state.longChecklistAsked) {
      writeFileSync(path, JSON.stringify({ ...state, longChecklistAsked: true }));
      block(`점검표 항목이 ${items}개라 답이 점검표로 덮인다. 항목별 대조(판정과 확인 방법)는 ${checklistFile}에 적고, 답에는 "${marker} ${checklistFile} (통과 N, 고침 N, 못 봄 N: 못 본 항목 번호)" 한 줄만 남긴다.`);
      process.exit(0);
    }
  }
  // 스크립트를 node로 돌린 명령만 센다(cat scripts/design-shots.mjs처럼 읽기만 한 것은 아니다)
  const ran = sessionCommands(entries).some((c) => hooks.screenCheckCommands.some((name) => new RegExp(`\\bnode\\b[^|;&\\n]*${name}\\.mjs|npm run (shots|slop|behavior|responsive)\\b`).test(c)));
  if (!ran && !state.screenChecksAsked) {
    writeFileSync(path, JSON.stringify({ ...state, screenChecksAsked: true }));
    block(`화면 파일(${state.files.slice(0, 5).join(', ')}${state.files.length > 5 ? ' 외' : ''})을 고쳤는데 이 세션에 화면 점검 스크립트(${hooks.screenCheckCommands.join(', ')})를 한 번도 돌리지 않았다. node design-harness/scripts/plan-checks.mjs가 낸 점검(design-shots, slop-audit 등)을 돌리고 점검표 줄을 그 결과로 고친다. 개발 서버를 띄울 수 없는 것처럼 돌릴 수 없는 이유가 있으면 점검표 줄의 "못 봄" 칸마다 그 이유를 적는다.`);
  }
  rmSync(path, { force: true });
  process.exit(0);
}
const checklist = config.project?.checklist ?? 'design-harness/checklist/ui-checklist.md';
block(`이 세션에 화면 파일(${state.files.slice(0, 5).join(', ')}${state.files.length > 5 ? ' 외' : ''})을 고쳤다. ${checklist}의 항목마다 바꾼 화면을 대조한다. 항목이 ${hooks.checklistInlineMax}개 이하면 "${marker} M1 통과(확인 방법) / L1 못 봄(이유)" 꼴의 한 줄로, 더 많으면 대조는 ${checklistFile}에 적고 답에는 "${marker} ${checklistFile} (통과 N, 고침 N, 못 봄 N: 못 본 항목 번호)" 한 줄만 적는다.`);
