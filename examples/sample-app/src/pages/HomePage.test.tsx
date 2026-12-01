import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { setScenario } from '../mocks/scenario';
import { renderWithProviders } from '../test/renderWithProviders';
import { HomePage } from './HomePage';

const section = (name: string) => screen.getByRole('region', { name });
const bodyRows = (name: string) => within(section(name)).getAllByRole('row').slice(1);

describe('HomePage', () => {
  it('연체와 반납 예정 대여를 각각의 표로 보이고, 반납 예정일이 이른 순이다', async () => {
    renderWithProviders(<HomePage />);
    await waitFor(() => expect(within(section('연체')).getByText('총 6건')).toBeInTheDocument());
    expect(within(section('반납 예정')).getByText('총 16건')).toBeInTheDocument();
    const due = bodyRows('연체').map((r) => within(r).getAllByRole('cell')[4]?.textContent ?? '');
    expect(due).toEqual([...due].sort());
  });

  it('불러오는 동안에는 건수와 빈 문구를 보이지 않는다(T4)', () => {
    setScenario('loading');
    renderWithProviders(<HomePage />);
    expect(screen.getAllByText('불러오는 중')).toHaveLength(2);
    expect(screen.queryByText(/총 \d+건/)).toBeNull();
    expect(screen.queryByText('연체된 대여가 없습니다.')).toBeNull();
  });

  it('서버 오류면 알림을 보이고 "없습니다" 빈 문구를 보이지 않는다(T4)', async () => {
    setScenario('error');
    renderWithProviders(<HomePage />);
    expect(await screen.findByRole('alert')).toHaveTextContent('대여 목록을 불러오지 못했습니다.');
    expect(screen.getAllByText('목록을 표시할 수 없습니다.')).toHaveLength(2);
    expect(screen.queryByText('연체된 대여가 없습니다.')).toBeNull();
    expect(screen.queryByText(/총 \d+건/)).toBeNull();
  });

  it('대여가 없으면 무엇이 비었는지 보인다(X13)', async () => {
    setScenario('empty');
    renderWithProviders(<HomePage />);
    expect(await screen.findByText('연체된 대여가 없습니다.')).toBeInTheDocument();
    expect(screen.getByText('반납을 기다리는 대여가 없습니다.')).toBeInTheDocument();
  });
});
