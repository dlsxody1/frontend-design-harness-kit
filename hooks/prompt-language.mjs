#!/usr/bin/env node
// UserPromptSubmit, SubagentStart 훅: 답을 쓰기 전에 사용자의 언어를 짧게 넣는다(rules/workflow.md P1).
// stop-language.mjs는 다 쓴 뒤에 잡는다. 이 훅은 매 턴 처음과 하위 에이전트가 시작할 때 한 줄을 넣어 처음부터 그 언어로 쓰게 한다.
// 언어는 harness.config.json의 hooks.language(없으면 project.language)다. 모르는 언어 코드면 아무것도 넣지 않는다.
import { addContext, loadHookConfig, readInput } from './lib.mjs';

// 언어마다 그 언어로 쓴 안내. 안내문 자체가 그 언어여야 모델이 따라 쓴다.
const LINES = {
  ko: {
    main: '이 사용자에게 쓰는 글은 모두 한국어로 쓴다: 답 본문, 중간 보고, 요약, 다음 단계 안내, 하위 에이전트에게 보내는 지시, 하위 에이전트 보고를 옮긴 글. 코드, 명령, 파일 경로, 도구 결과 원문은 그대로 둔다.',
    sub: '너의 보고를 읽는 사용자는 한국어를 쓴다. 보고와 중간 글을 모두 한국어로 쓴다. 코드, 명령, 파일 경로, 도구 결과 원문은 그대로 둔다.',
  },
  en: {
    main: 'Write everything addressed to this user in English: answers, progress notes, summaries, next-step notes, instructions sent to subagents, and relayed subagent reports. Keep code, commands, paths and raw tool output as they are.',
    sub: 'The user reading your report uses English. Write your report and progress notes in English. Keep code, commands, paths and raw tool output as they are.',
  },
  ja: {
    main: 'このユーザーに向けて書く文章はすべて日本語で書く。回答、途中報告、要約、次の手順、サブエージェントへの指示、サブエージェント報告の転記も含む。コード、コマンド、パス、ツール結果の原文はそのままにする。',
    sub: '報告を読むユーザーは日本語を使う。報告と途中の文章はすべて日本語で書く。コード、コマンド、パス、ツール結果の原文はそのままにする。',
  },
};

const input = await readInput();
const { config, hooks } = loadHookConfig(input.cwd);
const language = config.hooks?.language ?? config.project?.language ?? hooks.language;
const lines = LINES[language];
if (!lines) process.exit(0);
const event = input.hook_event_name === 'SubagentStart' ? 'SubagentStart' : 'UserPromptSubmit';
addContext(event, event === 'SubagentStart' ? lines.sub : lines.main);
