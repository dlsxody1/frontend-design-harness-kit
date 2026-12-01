import { type ComponentType, lazy } from 'react';

// 화면 경로 목록. 새 화면은 여기에 더한다(menu가 있으면 왼쪽 메뉴에 나온다).
// 화면은 경로마다 따로 불러온다(F4: 경로 단위 코드 나누기).
export interface RouteDef {
  path: string;
  menu?: string;
  component: ComponentType;
}

export const ROUTES: RouteDef[] = [
  { path: '/', menu: '처음', component: lazy(() => import('./pages/HomePage').then((m) => ({ default: m.HomePage }))) },
  { path: '/books', menu: '도서', component: lazy(() => import('./pages/BooksPage').then((m) => ({ default: m.BooksPage }))) },
];
