import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { setScenario } from '../mocks/scenario';
import { createRenderCounter } from '../test/renderCount';
import { renderWithProviders } from '../test/renderWithProviders';
import { BooksPage } from './BooksPage';

// 화면 시험(T1): 사용자가 하는 일로 움직이고 사용자가 보는 것(역할과 이름)으로 찾는다. 목 서버는 src/mocks/handlers.ts 한 벌.
const bodyRows = () => within(screen.getAllByRole('rowgroup')[1]!).queryAllByRole('row');
const total = () => screen.getByText(/^총 \d+건$/).textContent;

async function renderLoaded() {
  const user = userEvent.setup();
  renderWithProviders(<BooksPage />);
  await screen.findByText('바다의 기억');
  return user;
}

describe('BooksPage', () => {
  it('불러오는 동안 불러오는 중을 보이고, 다 오면 12권을 보인다', async () => {
    renderWithProviders(<BooksPage />);
    expect(screen.getByText('불러오는 중')).toBeInTheDocument();
    // 불러오는 동안에는 건수를 모른다. "총 0건"이나 빈 문구를 보이지 않는다(T4)
    expect(screen.queryByText(/^총 \d+건$/)).toBeNull();
    expect(screen.queryByText('조건에 맞는 항목이 없습니다.')).toBeNull();
    await screen.findByText('바다의 기억');
    expect(total()).toBe('총 12건');
  });

  it('상태 칩으로 거르면 표와 건수가 바뀌고 주소에 조건이 남는다', async () => {
    const user = await renderLoaded();
    await user.click(screen.getByRole('button', { name: /^상태/ }));
    await user.click(screen.getByRole('button', { name: '수선 중' }));
    expect(total()).toBe('총 3건');
    expect(bodyRows().every((r) => within(r).queryByText('수선 중'))).toBe(true);
    expect(new URLSearchParams(window.location.search).get('status')).toBe('repair');
  });

  it('검색어로 거르고, 초기화하면 모든 조건이 처음으로 돌아간다', async () => {
    const user = await renderLoaded();
    const reset = screen.getByRole('button', { name: '초기화' });
    expect(reset).toBeDisabled();
    await user.type(screen.getByRole('searchbox', { name: '제목이나 지은이 검색' }), '정원');
    expect(total()).toBe('총 1건');
    expect(reset).toBeEnabled();
    await user.click(reset);
    expect(total()).toBe('총 12건');
    expect(screen.getByRole('searchbox', { name: '제목이나 지은이 검색' })).toHaveValue('');
    expect(reset).toBeDisabled();
  });

  it('맞는 항목이 없으면 빈 상태 문구를 보인다', async () => {
    const user = await renderLoaded();
    await user.type(screen.getByRole('searchbox', { name: '제목이나 지은이 검색' }), '없는 책 제목');
    expect(screen.getByText('조건에 맞는 항목이 없습니다.')).toBeInTheDocument();
    expect(total()).toBe('총 0건');
  });

  it('서버가 0건을 주면 빈 상태 문구를 보인다(시나리오 empty)', async () => {
    setScenario('empty');
    renderWithProviders(<BooksPage />);
    expect(await screen.findByText('조건에 맞는 항목이 없습니다.')).toBeInTheDocument();
  });

  it('서버 오류면 알림과 다시 불러오기를 보이고, 다시 불러오면 목록이 나온다(시나리오 error)', async () => {
    setScenario('error');
    const user = userEvent.setup();
    renderWithProviders(<BooksPage />);
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('도서 목록을 불러오지 못했습니다.');
    // 오류는 0건이 아니다. 빈 문구 대신 오류용 문구를 보인다(T4)
    expect(screen.queryByText('조건에 맞는 항목이 없습니다.')).toBeNull();
    expect(screen.getByText('목록을 표시할 수 없습니다.')).toBeInTheDocument();
    expect(screen.queryByText(/^총 \d+건$/)).toBeNull();
    setScenario(null);
    await user.click(within(alert).getByRole('button', { name: '다시 불러오기' }));
    await screen.findByText('바다의 기억');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('주소에 조건이 있으면 거른 상태로 연다(새로 고침, 공유한 주소)', async () => {
    window.history.replaceState(null, '', '/books?status=loaned');
    renderWithProviders(<BooksPage />);
    await waitFor(() => expect(total()).toBe('총 3건'));
  });

  // T6: 칩 하나를 바꿀 때 화면이 한 번만 커밋된다. 거른 목록을 useEffect로 상태에 맞추면(A5 위반) 두 번이 된다.
  it('조건을 바꾸면 한 번만 다시 그린다', async () => {
    const counter = createRenderCounter();
    const user = userEvent.setup();
    renderWithProviders(
      <counter.Counted id="books">
        <BooksPage />
      </counter.Counted>,
    );
    await screen.findByText('바다의 기억');
    await user.click(screen.getByRole('button', { name: /^상태/ }));
    counter.reset();
    await user.click(screen.getByRole('button', { name: '수선 중' }));
    expect(total()).toBe('총 3건');
    expect(counter.count('books')).toBe(1);
  });
});
