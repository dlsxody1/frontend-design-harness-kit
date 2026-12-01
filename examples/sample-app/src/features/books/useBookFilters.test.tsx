import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { useBookFilters } from './useBookFilters';

describe('useBookFilters', () => {
  it('처음에는 빈 조건이고 바뀐 조건이 없다', () => {
    const { result } = renderHook(() => useBookFilters());
    expect(result.current.filters).toEqual({ category: 'all', status: 'all', query: '' });
    expect(result.current.changed).toBe(false);
  });

  it('조건을 바꾸면 주소에 담기고, 초기화하면 모두 지운다', () => {
    const { result } = renderHook(() => useBookFilters());
    act(() => result.current.setStatus('loaned'));
    act(() => result.current.setQuery('바다'));
    expect(new URLSearchParams(window.location.search).get('status')).toBe('loaned');
    expect(new URLSearchParams(window.location.search).get('q')).toBe('바다');
    expect(result.current.changed).toBe(true);
    act(() => result.current.reset());
    expect(window.location.search).toBe('');
    expect(result.current.filters).toEqual({ category: 'all', status: 'all', query: '' });
  });

  it('기본값으로 되돌리면 주소에서 그 조건을 지운다', () => {
    const { result } = renderHook(() => useBookFilters());
    act(() => result.current.setStatus('loaned'));
    act(() => result.current.setStatus('all'));
    expect(window.location.search).toBe('');
  });

  it('주소에 조건이 있으면 그 값으로 시작한다(새로 고침, 공유한 주소)', () => {
    window.history.replaceState(null, '', '/books?category=%EC%86%8C%EC%84%A4');
    const { result } = renderHook(() => useBookFilters());
    expect(result.current.filters.category).toBe('소설');
  });
});
