#!/usr/bin/env node
// Stop, SubagentStop 훅: 하지 않은 확인과 부르지 않은 스킬을 했다고 쓰는 주장을 막는다(rules/workflow.md P2).
//   1. 설정 hooks.skills의 스킬 이름과 확인 낱말(claimWords, "로 점검", "로 평가")이 같은 줄에 있는데, 이번 턴에 그 스킬을 부르지 않았다
//   2. 확인 낱말이 있는 줄이 있는데, 이번 턴에 확인 도구(evidenceTools: 명령 실행, 브라우저 도구 등)를 한 번도 쓰지 않았다
// 막을 때의 안내는 고칠 방법만 쓴다(양식만 맞추라고 하면 내용을 지어내 양식을 채운다).
import { block, currentTurn, loadHookConfig, readInput, readTranscript } from './lib.mjs';

const input = await readInput();
if (input.stop_hook_active) process.exit(0);
const { hooks } = loadHookConfig(input.cwd);
const { texts, tools } = currentTurn(readTranscript(input.transcript_path));
const lines = texts.flatMap((t) => t.replace(/```[\s\S]*?```/g, '').split('\n'));
const claim = new RegExp(`(${hooks.claimWords.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')}|로 점검|로 평가|스킬로)`);

const calledSkills = new Set(tools.filter((t) => t.name === 'Skill').map((t) => t.input.skill));
const missingSkills = new Set();
for (const line of lines) {
  if (!claim.test(line)) continue;
  for (const s of hooks.skills) {
    const short = s.split(':').pop();
    if ((line.includes(s) || new RegExp(`(^|[^\\w-])${short}([^\\w-]|$)`).test(line)) && !calledSkills.has(s)) missingSkills.add(s);
  }
}
if (missingSkills.size) {
  block(`이번 턴에 부르지 않은 스킬(${[...missingSkills].join(', ')})로 확인했다고 썼다. 그 스킬을 Skill 도구로 불러 결과를 적거나, 그 줄을 "부르지 않음"으로 고친다.`);
}

const evidence = tools.some((t) => hooks.evidenceTools.some((e) => (e.endsWith('__') ? t.name.startsWith(e) : t.name === e)));
const claimLines = lines.filter((l) => claim.test(l));
if (claimLines.length && !evidence) {
  block(`이번 턴에 실행한 확인이 없는데 확인 주장을 했다: ${claimLines.slice(0, 3).map((l) => `"${l.trim().slice(0, 60)}"`).join(', ')}. 실제로 확인을 돌려 그 결과 원문을 붙이거나, 확인 방법(코드 읽기, 합성 시험, 실제 브라우저)을 밝히고 확인하지 못한 것은 미확인 칸에 적는다.`);
}
