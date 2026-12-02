#!/usr/bin/env node
// PostToolUse 훅(Edit, Write, MultiEdit): 화면 파일이나 공용 부품 파일을 고치면 이 세션에 적어 두고, 처음 한 번 점검표를 알린다.
// 적어 둔 목록은 stop-checklist.mjs가 읽는다.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { addContext, loadHookConfig, readInput } from './lib.mjs';

const input = await readInput();
const cwd = input.cwd || process.cwd();
const { config, hooks } = loadHookConfig(cwd);
const file = input.tool_input?.file_path ?? input.tool_input?.notebook_path;
if (!file) process.exit(0);
const rel = relative(cwd, file).replaceAll('\\', '/');
const globs = [...(config.project?.screenGlobs ?? ['src/**/*.tsx', 'src/**/*.jsx']), ...(config.project?.sharedComponentGlobs ?? [])];
// glob을 정규식으로: **/ 는 0개 이상의 폴더, ** 는 아무 글자, * 는 / 밖의 글자
const toRe = (g) =>
  new RegExp(
    `^${g
      .split(/(\*\*\/|\*\*|\*)/)
      .map((part) => (part === '**/' ? '(?:.*/)?' : part === '**' ? '.*' : part === '*' ? '[^/]*' : part.replace(/[.+?^${}()|[\]\\]/g, '\\$&')))
      .join('')}$`,
  );
if (!globs.some((g) => toRe(g).test(rel)) || /\.(test|spec|stories)\./.test(rel)) process.exit(0);

const stateFile = (session) => join(tmpdir(), `design-harness-${session || 'default'}.json`);
const path = stateFile(input.session_id);
const state = existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : { files: [], told: false };
if (!state.files.includes(rel)) state.files.push(rel);
const first = !state.told;
state.told = true;
writeFileSync(path, JSON.stringify(state));
if (first) {
  const checklist = config.project?.checklist ?? 'design-harness/checklist/ui-checklist.md';
  addContext('PostToolUse', `화면 파일(${rel})을 고쳤다. 끝내기 전에 ${checklist}를 읽고, 바꾼 화면을 띄워 항목마다 대조한 결과를 "${hooks.checklistMarker}" 줄로 적는다(항목이 ${hooks.checklistInlineMax}개를 넘으면 대조는 ${config.project?.outDir ?? '.design-review'}/checklist.md에 적고 답에는 요약 한 줄만). 띄워 보지 못한 항목은 "못 봄"으로 적는다. 같은 종류 부품의 전수 목록도 만든다(rules/workflow.md P4).`);
}
