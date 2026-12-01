// 목 서버 시나리오(rules/testing.md T4). 브라우저에서는 주소의 검색 파라미터 mockState로, 시험에서는 setScenario로 고른다.
// 하네스 설정 states.param과 같은 이름이다. design-shots --states가 이 값을 바꿔 가며 찍는다.
export const SCENARIOS = ['normal', 'loading', 'error', 'empty', 'many', 'long'] as const;
export type Scenario = (typeof SCENARIOS)[number];
export const SCENARIO_PARAM = 'mockState';

let override: Scenario | null = null;

export function setScenario(next: Scenario | null): void {
  override = next;
}

const isScenario = (v: string | null): v is Scenario => SCENARIOS.includes(v as Scenario);

export function getScenario(): Scenario {
  if (override) return override;
  if (typeof window === 'undefined') return 'normal';
  const fromUrl = new URLSearchParams(window.location.search).get(SCENARIO_PARAM);
  return isScenario(fromUrl) ? fromUrl : 'normal';
}
