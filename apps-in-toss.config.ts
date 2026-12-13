import { defineConfig } from '@apps-in-toss/web-framework/config';

/**
 * 앱인토스(SDK 3.x) 프로젝트 설정
 * - appName 은 앱인토스 콘솔에 등록한 이름과 정확히 같아야 업로드됩니다.
 * - intoss://energy-bill-toss (테스트: intoss-private://energy-bill-toss) 로 실행됩니다.
 * - 개발 서버·빌드 명령은 package.json 의 dev / build 스크립트를 씁니다(SDK 3.x 방식).
 */
export default defineConfig({
  appName: 'energy-bill-toss',
  webView: {},
  // 권한이 필요 없는 계산기입니다. (카메라·위치·연락처 등 접근하지 않음)
  permissions: [],
  webBundleDir: 'dist',
});
