// 점검 스크립트 결과(behavior.json, responsive.json, design-shots의 manifest.json)를 짧은 숫자로 줄인다.
// 긴 결과를 모델에게 통째로 읽히지 않으려고 쓴다(docs/token-budget.md). final-report와 실험 측정이 함께 쓴다.

// 동작 점검: 항목마다 통과(true), 실패(false), 못 잼(null 등)을 센다. 'n/a'(그 부품에 없는 항목)는 세지 않는다.
export function summarizeBehavior(all) {
  const s = { pass: 0, fail: 0, unmeasured: 0, failures: [], screens: all?.screens?.length ?? 0 };
  const count = (where, label, tests) => {
    for (const [k, v] of Object.entries(tests ?? {})) {
      if (v === 'n/a') continue;
      if (v === true) s.pass++;
      else if (v === false) {
        s.fail++;
        s.failures.push(`${where} ${label} ${k}`);
      } else s.unmeasured++;
    }
  };
  for (const screen of all?.screens ?? []) {
    for (const t of screen.triggers ?? []) count(screen.path, `${t.kind} "${t.label}"`, t.tests);
    for (const d of screen.dialogs ?? []) count(screen.path, `덮는 창 "${d.opener}"`, d.tests);
    for (const x of screen.sameDay ?? []) count(screen.path, `기간 달력 "${x.label}"`, { sameDay: x.result });
    for (const x of screen.searches ?? []) count(screen.path, `검색 칸 "${x.label}"`, { escClears: x.result });
    s.unmeasured += (screen.unmeasured ?? []).length;
  }
  const measured = s.pass + s.fail;
  s.passRate = measured ? s.pass / measured : null;
  return s;
}

// 반응형 점검: 폭마다 실패로 보는 것(문서 넘침, 잘림, 스크롤 안 말줄임, 짧은 값 줄바꿈, 카드 어긋남)을 더한다. 작은 누를 자리는 따로 센다.
export function summarizeResponsive(all) {
  const s = { widths: 0, overflowIssues: 0, smallTargets: 0, errors: 0, byWidth: [] };
  for (const r of all?.results ?? []) {
    s.widths++;
    if (r.error) {
      s.errors++;
      s.byWidth.push({ path: r.path, width: r.width, error: r.error });
      continue;
    }
    const o = r.overflow;
    const issues = (o.page.overflows ? 1 : 0) + o.clipped.length + o.ellipsisInScroll.length + o.wrappedShort.length + (r.misaligned?.length ?? 0);
    s.overflowIssues += issues;
    s.smallTargets += r.smallTargets?.length ?? 0;
    s.byWidth.push({ path: r.path, width: r.width, issues, pageOverflow: o.page.overflows, smallTargets: r.smallTargets?.length ?? 0 });
  }
  return s;
}

// 화면 찍기: 폭마다 axe와 넘침
export function summarizeShots(manifest) {
  return (manifest?.shots ?? []).map((x) => ({
    id: x.id,
    width: x.width?.name ?? x.width,
    file: x.file,
    axeSerious: (x.axe?.serious ?? 0) + (x.axe?.critical ?? 0),
    overflow: (x.overflow?.page ? 1 : 0) + (x.overflow?.clipped ?? 0) + (x.overflow?.ellipsisInScroll ?? 0) + (x.overflow?.wrappedShort ?? 0),
    pageErrors: x.pageErrors?.length ?? 0,
    cached: Boolean(x.cached),
  }));
}
