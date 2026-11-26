// 하네스의 스크립트, 훅, 린트 플러그인을 node --check로 문법 검사한다. 실행하지는 않는다.
import { spawnSync } from 'node:child_process';
import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const files = [];
const walk = (dir) => {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name.startsWith('.')) continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p);
    else if (/\.(m?js|cjs)$/.test(name)) files.push(p);
  }
};
for (const d of ['scripts', 'hooks', 'lint', 'examples/experiment']) walk(join(root, d));
let failed = 0;
for (const f of files) {
  const r = spawnSync(process.execPath, ['--check', f], { encoding: 'utf8' });
  const rel = f.slice(root.length).replaceAll('\\', '/');
  if (r.status === 0) console.log(`통과 ${rel}`);
  else {
    failed++;
    console.log(`실패 ${rel}\n${r.stderr}`);
  }
}
console.log(`${files.length}개 중 실패 ${failed}`);
process.exit(failed ? 1 : 0);
