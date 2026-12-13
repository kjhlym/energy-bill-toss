import { defineConfig } from '@apps-in-toss/web-framework/config';

/**
 * 앱인토스(SDK 3.x) 프로젝트 설정
 * - appName 은 앱인토스 콘솔에 등록한 이름과 정확히 같아야 업로드됩니다.
 * - intoss://energy-bill-kr (테스트: intoss-private://energy-bill-kr) 로 실행됩니다.
 * - 콘솔 규칙상 appName에 'Toss'를 넣을 수 없어(2026-12-14 등록 시 확인) `energy-bill-toss` 대신
 *   `energy-bill-kr`로 등록했다. GitHub 저장소 이름은 그대로 `kjhlym/energy-bill-toss`다.
 * - 개발 서버·빌드 명령은 package.json 의 dev / build 스크립트를 씁니다(SDK 3.x 방식).
 */
export default defineConfig({
  appName: 'energy-bill-kr',
  webView: {},
  // 권한이 필요 없는 계산기입니다. (카메라·위치·연락처 등 접근하지 않음)
  permissions: [],
  webBundleDir: 'dist',
});
