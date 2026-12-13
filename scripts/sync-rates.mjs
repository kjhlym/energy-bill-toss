/**
 * public/rates.json → src/rates.default.js 동기화
 * ------------------------------------------------------------------
 * 앱이 네트워크 없이도 즉시 계산하려면 단가표 사본이 번들에 들어 있어야 합니다.
 * 사람이 고치는 파일은 항상 public/rates.json 하나이고, 이 스크립트가 그 내용을
 * ESM 모듈로 옮겨 줍니다. (npm run build / npm test 실행 시 자동으로 먼저 돕니다)
 *
 * 사용법: npm run rates:sync
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const SOURCE = join(root, 'public', 'rates.json');
const TARGET = join(root, 'src', 'rates.default.js');

function fail(message) {
  console.error(`✗ rates.json 확인 필요: ${message}`);
  process.exit(1);
}

let parsed;
try {
  parsed = JSON.parse(readFileSync(SOURCE, 'utf8'));
} catch (error) {
  fail(`JSON 파싱 실패 (${error.message})`);
}

// 최소 검증: 계산이 성립하지 않는 단가표는 번들에 넣지 않습니다.
const elec = parsed.electricity;
if (!elec) fail('electricity 섹션이 없습니다');
for (const key of ['lowVoltage', 'highVoltage']) {
  const plan = elec[key];
  if (!plan) fail(`electricity.${key} 가 없습니다`);
  if (!Array.isArray(plan.unitRates) || plan.unitRates.length !== 3) fail(`electricity.${key}.unitRates 는 3개 숫자여야 합니다`);
  if (!Array.isArray(plan.baseRates) || plan.baseRates.length !== 3) fail(`electricity.${key}.baseRates 는 3개 숫자여야 합니다`);
}
if (!elec.tiers || !elec.tiers.summer || !elec.tiers.winter) fail('electricity.tiers.summer / winter 가 필요합니다');
if (!parsed.gas?.regions || !Object.keys(parsed.gas.regions).length) fail('gas.regions 가 비어 있습니다');
if (!/^\d{4}-\d{2}-\d{2}$/.test(String(parsed.updatedAt || ''))) fail('updatedAt 은 YYYY-MM-DD 형식이어야 합니다');

const header = `/**
 * ⚠️ 자동 생성 파일입니다. 직접 고치지 마세요.
 * 원본: public/rates.json  →  npm run rates:sync 로 다시 만듭니다.
 * 기준: ${parsed.period} (updatedAt ${parsed.updatedAt})
 */
`;

writeFileSync(TARGET, `${header}export const BUNDLED_RATES = ${JSON.stringify(parsed, null, 2)};\n\nexport default BUNDLED_RATES;\n`);
console.log(`✓ src/rates.default.js 갱신 (${parsed.period}, ${Object.keys(parsed.gas.regions).length}개 지역)`);
