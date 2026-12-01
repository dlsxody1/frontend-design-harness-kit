import { API_PATH } from '../constants/api';
import type { Member } from '../domain/library';
import { getJson } from './client';

export function fetchMembers(signal?: AbortSignal): Promise<Member[]> {
  return getJson<Member[]>(API_PATH.members, { signal });
}
