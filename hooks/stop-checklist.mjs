#!/usr/bin/env node
// Stop 훅: 이 세션에 화면 파일을 고쳤는데 끝내는 글에 점검표 대조 결과가 없으면 막는다.
// 점검표 줄(checklistMarker로 시작하는 줄)이 있으면 적어 둔 목록을 비운다.
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { block, currentTurn, loadHookConfig, readInput, readTranscript } from './lib.mjs';

const input = await readInput();
if (input.stop_hook_active) process.exit(0);
const path = join(tmpdir(), `design-harness-${input.session_id || 'default'}.json`);
if (!existsSync(path)) process.exit(0);
const state = JSON.parse(readFileSync(path, 'utf8'));
if (!state.files?.length) process.exit(0);
const { config, hooks } = loadHookConfig(input.cwd);
const { texts } = currentTurn(readTranscript(input.transcript_path));
const marker = hooks.checklistMarker;
if (texts.some((t) => t.split('\n').some((l) => l.trim().startsWith(marker)))) {
  rmSync(path, { force: true });
  process.exit(0);
}
const checklist = config.project?.checklist ?? 'design-harness/checklist/ui-checklist.md';
block(`이 세션에 화면 파일(${state.files.slice(0, 5).join(', ')}${state.files.length > 5 ? ' 외' : ''})을 고쳤다. ${checklist}의 항목마다 바꾼 화면을 대조하고 결과를 "${marker} M1 통과(확인 방법) / L1 못 봄(이유) ..." 꼴의 한 줄로 적는다.`);
