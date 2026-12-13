import { defineConfig } from 'vite';

export default defineConfig({
  // 앱인토스 WebView 는 하위 경로에서 번들을 로드하므로 자산 경로를 상대 경로로 둡니다.
  // (public/rates.json 도 dist/rates.json 으로 그대로 복사되어 ./rates.json 으로 읽힙니다)
  base: './',
  build: {
    target: 'es2020',
    outDir: 'dist',
    assetsDir: 'assets',
    sourcemap: false,
    // 앱 번들 크기 확인용: 500kB 넘는 청크는 경고만 남깁니다.
    chunkSizeWarningLimit: 700,
  },
  server: {
    host: true,
    port: 5173,
  },
});
