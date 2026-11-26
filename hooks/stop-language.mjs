#!/usr/bin/env node
// Stop, SubagentStop 훅: 이번 턴에 사용자에게 쓴 글(중간 답 포함)이 사용자의 언어인지 본다(rules/workflow.md P1).
// 글자 수가 minLetters 이상인 글 조각마다, 코드와 경로를 뺀 글자 가운데 사용자 언어 글자의 비율이 minLanguageRatio보다 낮으면 막는다.
// 지금은 ko(한글)만 잰다. 다른 언어면 아무것도 하지 않는다.
import { block, currentTurn, loadHookConfig, prose, readInput, readTranscript } from './lib.mjs';

const SCRIPTS = { ko: /[가-힣ㄱ-ㆎ]/gu };

const input = await readInput();
if (input.stop_hook_active) process.exit(0);
const { hooks } = loadHookConfig(input.cwd);
const own = SCRIPTS[hooks.language];
if (!own) process.exit(0);

const { texts } = currentTurn(readTranscript(input.transcript_path));
const bad = [];
for (const t of texts) {
  const p = prose(t);
  const ownCount = (p.match(own) ?? []).length;
  const latin = (p.match(/[A-Za-z]/g) ?? []).length;
  const letters = ownCount + latin;
  if (letters < hooks.minLetters) continue;
  if (ownCount / letters < hooks.minLanguageRatio) bad.push(t.trim().slice(0, 80));
}
if (bad.length) {
  block(`사용자에게 하는 말을 ${hooks.language === 'ko' ? '한국어' : hooks.language}로 다시 쓴다. 도구 결과와 코드가 영어여도 설명은 사용자의 언어로 쓴다. 다시 쓸 글: ${bad.map((b) => `"${b}"`).join(', ')}`);
}
