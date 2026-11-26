import type { ComponentType } from 'react';
import { BooksPage } from './pages/BooksPage';
import { HomePage } from './pages/HomePage';

// 화면 경로 목록. 새 화면은 여기에 더한다(menu가 있으면 왼쪽 메뉴에 나온다).
export interface RouteDef {
  path: string;
  menu?: string;
  component: ComponentType;
}

export const ROUTES: RouteDef[] = [
  { path: '/', menu: '처음', component: HomePage },
  { path: '/books', menu: '도서', component: BooksPage },
];
