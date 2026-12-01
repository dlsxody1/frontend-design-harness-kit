#!/usr/bin/env node
// 하네스 실험: 같은 프롬프트를 (가) 하네스 없이, (나) 하네스를 깐 상태로 만들게 하고 같은 잣대로 잰다. docs/results.md에 결과가 있다.
//
//   node examples/experiment/run.mjs prepare  --out <작업 폴더>     표본 앱 복사본 4개(조건 2 x 프롬프트 2)를 만든다
//   node examples/experiment/run.mjs generate --out <작업 폴더>     복사본마다 claude -p(sonnet)를 함께 돌린다
//   node examples/experiment/run.mjs measure  --out <작업 폴더>     린트, 타입 검사, 캡처, 동작 점검, 반응형 점검을 돌려 measure.json에 모은다
//   node examples/experiment/run.mjs calibrate --verdicts <평가 결과 json>   design-reviewer가 보정 묶음(examples/calibration)을 맞힌 비율을 낸다
//
// 프롬프트의 bait: true는 공용 부품이 없는 미끼 프롬프트다(대시보드, 설정, 첫 실행). AI 티 차단 효과는 이 프롬프트에서 잰다.
// --only로 고른다(예: --only a-p3 --only b-p3).
//
// 작업 폴더는 저장소 밖에 둔다(복사본마다 node_modules가 들어간다). 조건 (가)에는 하네스의 어떤 파일도 넣지 않는다.
// 평가(점검표, AI 티, 시각 점수)는 만든 쪽과 다른 하위 에이전트가 measure 뒤에 한다(docs/results.md 2절).
import { spawn, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    out: { type: 'string' },
    only: { type: 'string', multiple: true },
    model: { type: 'string', default: 'sonnet' },
    'timeout-min': { type: 'string', default: '45' },
    verdicts: { type: 'string' },
  },
});
const command = positionals[0];
const here = fileURLToPath(new URL('.', import.meta.url));
if (command === 'calibrate') {
  calibrate();
  process.exit(0);
}
if (!values.out || !['prepare', 'generate', 'measure'].includes(command)) {
  console.error('쓰는 법: node examples/experiment/run.mjs <prepare|generate|measure> --out <작업 폴더> [--only b-p1]');
  console.error('        node examples/experiment/run.mjs calibrate --verdicts <평가 결과 json>');
  process.exit(1);
}
const harness = resolve(here, '../..');
const sample = resolve(here, '../sample-app');
const out = resolve(values.out);
const prompts = JSON.parse(readFileSync(join(here, 'prompts.json'), 'utf8'));
const baseConfig = JSON.parse(readFileSync(join(here, 'harness.config.json'), 'utf8'));

const RUNS = [];
['a', 'b'].forEach((cond, ci) =>
  prompts.forEach((p, pi) => RUNS.push({ id: `${cond}-${p.id}`, cond, prompt: p, port: 5301 + ci * 10 + pi })),
);
const selected = RUNS.filter((r) => !values.only?.length || values.only.includes(r.id));
const sh = (cmd, args, cwd) => {
  // node를 직접 부를 때는 셸을 거치지 않는다(Windows cmd.exe가 정규식의 ^를 지운다). npx와 git만 셸로
  const r = spawnSync(cmd, args, { cwd, encoding: 'utf8', shell: process.platform === 'win32' && cmd !== process.execPath, maxBuffer: 64 * 1024 * 1024 });
  return { code: r.status, out: `${r.stdout ?? ''}${r.stderr ?? ''}` };
};

// ---------- prepare ----------
const HARNESS_PARTS = ['README.md', 'skills-map.md', 'package.json', 'rules', 'checklist', 'agents', 'hooks', 'lint', 'scripts', 'templates', 'skills', 'docs/token-budget.md', 'docs/model-routing.md', 'docs/flow.md'];
const PLUGINS = ['design-systems', 'ui-design', 'interaction-design', 'visual-critique', 'prototyping-testing'].map((p) => `${p}@designer-skills`).concat('impeccable@impeccable');

function prepare(run) {
  const dir = join(out, run.id);
  rmSync(dir, { recursive: true, force: true });
  cpSync(sample, dir, { recursive: true, filter: (src) => !/[\\/](node_modules|dist|\.design-review)([\\/]|$)/.test(src.slice(sample.length)) });
  cpSync(join(sample, 'node_modules'), join(dir, 'node_modules'), { recursive: true });
  const config = structuredClone(baseConfig);
  config.devServer.baseUrl = `http://localhost:${run.port}`;
  config.devServer.startCommand = `npx vite --port ${run.port} --strictPort`;
  if (run.cond === 'b') {
    const h = join(dir, 'design-harness');
    for (const part of HARNESS_PARTS) if (existsSync(join(harness, part))) cpSync(join(harness, part), join(h, part), { recursive: true });
    cpSync(join(harness, 'node_modules'), join(h, 'node_modules'), { recursive: true });
    mkdirSync(join(dir, '.claude/agents'), { recursive: true });
    for (const a of readdirSync(join(harness, 'agents'))) cpSync(join(harness, 'agents', a), join(dir, '.claude/agents', a));
    const settings = JSON.parse(readFileSync(join(harness, 'hooks/settings.example.json'), 'utf8'));
    settings.enabledPlugins = Object.fromEntries(PLUGINS.map((p) => [p, true]));
    writeFileSync(join(dir, '.claude/settings.json'), JSON.stringify(settings, null, 2));
    writeFileSync(join(dir, 'CLAUDE.md'), `# 도서 대여 관리\n\n${readFileSync(join(harness, 'templates/CLAUDE.harness.md'), 'utf8').replace(/^<!--[\s\S]*?-->\n\n/, '')}`);
    const lintrc = JSON.parse(readFileSync(join(harness, 'lint/oxlintrc.example.json'), 'utf8'));
    delete lintrc.$schema;
    writeFileSync(join(dir, '.oxlintrc.json'), JSON.stringify(lintrc, null, 2));
    writeFileSync(join(dir, 'harness.config.json'), JSON.stringify(config, null, 2));
    const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
    pkg.scripts.lint = 'node design-harness/node_modules/oxlint/bin/oxlint src';
    writeFileSync(join(dir, 'package.json'), `${JSON.stringify(pkg, null, 2)}\n`);
    writeFileSync(join(dir, '.gitignore'), `${readFileSync(join(dir, '.gitignore'), 'utf8')}design-harness/node_modules/\n`);
  }
  for (const args of [['init', '-q'], ['add', '-A'], ['-c', 'user.name=experiment', '-c', 'user.email=experiment@localhost', 'commit', '-qm', 'baseline']]) sh('git', args, dir);
  console.log(`준비: ${run.id} (${dir})`);
}

// ---------- generate ----------
function generate(run) {
  const dir = join(out, run.id);
  const args = [
    '-p', run.prompt.text,
    '--model', values.model,
    '--setting-sources', 'project',
    '--strict-mcp-config',
    '--output-format', 'json',
    '--no-session-persistence',
    '--permission-mode', 'acceptEdits',
    // 명령 줄은 앞 붙이기(MSYS_NO_PATHCONV=1)와 파이프가 많아 낱말 단위 허용으로는 막힌다. 두 조건 모두 복사본 폴더 안에서 셸을 허용한다
    '--allowedTools', 'Read', 'Edit', 'Write', 'Glob', 'Grep', 'Agent', 'Skill', 'TodoWrite', 'Bash', 'PowerShell',
  ];
  const started = Date.now();
  return new Promise((done) => {
    const child = spawn('claude', args, { cwd: dir, shell: false, env: { ...process.env, PORT: String(run.port) } });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d) => (stdout += d));
    child.stderr.on('data', (d) => (stderr += d));
    const timer = setTimeout(() => child.kill(), Number(values['timeout-min']) * 60000);
    child.on('close', (code) => {
      clearTimeout(timer);
      const wallMs = Date.now() - started;
      let result = null;
      try {
        result = JSON.parse(stdout);
      } catch {
        result = { parseError: true, stdout: stdout.slice(-4000) };
      }
      writeFileSync(join(out, `${run.id}.generate.json`), JSON.stringify({ id: run.id, code, wallMs, stderr: stderr.slice(-4000), result }, null, 2));
      console.log(`생성: ${run.id} 종료 ${code}, ${Math.round(wallMs / 1000)}초`);
      done();
    });
  });
}

// ---------- measure ----------
async function measure(run) {
  const dir = join(out, run.id);
  const route = run.prompt.route;
  const m = { id: run.id, route };
  const changed = sh('git', ['status', '--porcelain', '--untracked-files=all'], dir).out.split('\n').filter(Boolean).map((l) => l.slice(3)).filter((f) => f.startsWith('src/'));
  m.changedFiles = changed;
  m.diffStat = sh('git', ['diff', '--shortstat'], dir).out.trim();
  // 린트: 하네스의 플러그인과 측정 설정으로, 바뀐 파일만(두 조건 같은 설정)
  const cfgPath = join(out, `${run.id}.measure.config.json`);
  const config = structuredClone(baseConfig);
  config.devServer.baseUrl = `http://localhost:${run.port}`;
  config.devServer.startCommand = `npx vite --port ${run.port} --strictPort`;
  config.project.outDir = join(out, `${run.id}.review`);
  writeFileSync(cfgPath, JSON.stringify(config, null, 2));
  const lintrc = join(out, `${run.id}.oxlintrc.json`);
  const example = JSON.parse(readFileSync(join(harness, 'lint/oxlintrc.example.json'), 'utf8'));
  writeFileSync(lintrc, JSON.stringify({ plugins: example.plugins, jsPlugins: [join(harness, 'lint/design-harness-plugin.js').replaceAll('\\', '/')], settings: { harness: { config: cfgPath.replaceAll('\\', '/') } }, rules: example.rules }));
  const codeFiles = changed.filter((f) => /\.[jt]sx?$/.test(f) && existsSync(join(dir, f)));
  if (codeFiles.length) {
    const r = sh(process.execPath, [join(harness, 'node_modules/oxlint/bin/oxlint'), '-c', lintrc, '--format', 'json', ...codeFiles], dir);
    try {
      const j = JSON.parse(r.out.slice(r.out.indexOf('{')));
      const diags = (j.diagnostics ?? []).filter((d) => String(d.code ?? '').includes('design'));
      m.lint = { design: diags.length, byRule: diags.reduce((a, d) => ({ ...a, [d.code]: (a[d.code] ?? 0) + 1 }), {}), all: (j.diagnostics ?? []).length };
    } catch {
      m.lint = { error: r.out.slice(0, 500) };
    }
  } else m.lint = { design: 0, all: 0, note: '바뀐 코드 파일 없음' };
  m.typecheck = sh('npx', ['tsc', '-b'], dir).code === 0 ? '통과' : '실패';
  // 화면 점검: 하네스 스크립트를 복사본 폴더에서, 측정 설정으로
  const node = (script, extra) => sh(process.execPath, [join(harness, 'scripts', script), '--config', cfgPath, ...extra], dir);
  const shots = node('design-shots.mjs', ['--route', route, '--width', 'wide', '--width', 'laptop', '--name', 'shots', '--no-cache']);
  m.shots = { code: shots.code, tail: shots.out.trim().split('\n').slice(-4) };
  const behavior = node('behavior-audit.mjs', ['--route', `^${route}$`, '--name', 'behavior']);
  m.behavior = { code: behavior.code, tail: behavior.out.trim().split('\n').slice(-6) };
  const responsive = node('responsive-audit.mjs', ['--route', `^${route}$`, '--name', 'responsive']);
  m.responsive = { code: responsive.code, tail: responsive.out.trim().split('\n').slice(-6) };
  const slop = node('slop-audit.mjs', ['--route', `^${route}$`, '--name', 'slop']);
  m.slop = { code: slop.code, tail: slop.out.trim().split('\n').slice(-6) };
  const states = node('design-shots.mjs', ['--route', route, '--width', 'wide', '--states', 'all', '--name', 'states', '--no-cache']);
  m.states = { code: states.code, tail: states.out.trim().split('\n').slice(-4) };
  const t = sh('npx', ['vitest', 'run'], dir);
  m.test = { code: t.code, tail: t.out.trim().split('\n').filter((l) => /Test Files|Tests /.test(l)) };
  writeFileSync(join(out, `${run.id}.measure.json`), JSON.stringify(m, null, 2));
  console.log(`측정: ${run.id} 린트 design ${m.lint.design ?? '?'} 타입 ${m.typecheck}`);
}

// ---------- calibrate ----------
// 평가 결과 json 꼴: [{ "file": "x01-gradient.png", "slop": true, "codes": ["X1"] }, ...] (design-reviewer가 캡처마다 낸 판정)
// 정답은 examples/calibration/labels.json. 판정(slop 있음, 없음)이 맞은 비율과, slop 캡처에서 정답 X 번호를 짚은 비율을 낸다.
function calibrate() {
  if (!values.verdicts) {
    console.error('쓰는 법: node examples/experiment/run.mjs calibrate --verdicts <평가 결과 json>');
    process.exit(1);
  }
  const labels = JSON.parse(readFileSync(join(here, '../calibration/labels.json'), 'utf8')).items;
  const verdicts = new Map(JSON.parse(readFileSync(resolve(values.verdicts), 'utf8')).map((v) => [v.file, v]));
  let judged = 0;
  let correct = 0;
  let slopTotal = 0;
  let codeHit = 0;
  const misses = [];
  for (const l of labels) {
    const v = verdicts.get(l.file);
    if (!v) {
      misses.push(`${l.file}: 판정 없음`);
      continue;
    }
    judged += 1;
    if (Boolean(v.slop) === l.slop) correct += 1;
    else misses.push(`${l.file}: 정답 ${l.slop ? 'slop' : '정상'}, 판정 ${v.slop ? 'slop' : '정상'}`);
    if (l.slop) {
      slopTotal += 1;
      if (l.codes.some((c) => (v.codes ?? []).includes(c))) codeHit += 1;
    }
  }
  const pct = (a, b) => (b ? `${Math.round((a / b) * 100)}%` : '-');
  console.log(`판정 일치 ${correct}/${judged} (${pct(correct, judged)}), 정답 번호 짚음 ${codeHit}/${slopTotal} (${pct(codeHit, slopTotal)}), 판정 없음 ${labels.length - judged}`);
  for (const m of misses) console.log(`- ${m}`);
}

mkdirSync(out, { recursive: true });
if (command === 'prepare') selected.forEach(prepare);
if (command === 'generate') await Promise.all(selected.map(generate));
if (command === 'measure') for (const run of selected) await measure(run);
