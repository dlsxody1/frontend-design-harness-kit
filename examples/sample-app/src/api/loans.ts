import { API_PATH } from '../constants/api';
import type { Loan } from '../domain/library';
import { getJson } from './client';

export function fetchLoans(signal?: AbortSignal): Promise<Loan[]> {
  return getJson<Loan[]>(API_PATH.loans, { signal });
}
