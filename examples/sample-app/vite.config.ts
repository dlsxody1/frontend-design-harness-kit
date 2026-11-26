import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// 포트는 PORT 환경 변수로 바꾼다(실험에서 여러 복사본을 함께 띄울 때)
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: { port: Number(process.env.PORT ?? 5173), strictPort: true },
});
