/**
 * 계산 코어 회귀 테스트
 * ------------------------------------------------------------------
 * 원본 프로토타입(mini-apps/energy-bill-calc/index.html)의 계산 결과를 기준값으로 고정해 두고,
 * rates.json 을 분리한 뒤에도 같은 숫자가 나오는지 확인합니다.
 * 네트워크·화면 없이 계산만 검사합니다.
 *
 * 사용법: npm test
 */
import { calcElec, calcGas, compareAppliance } from '../src/calc.js';
import { DEFAULT_RATES, isUsableRates, isNewer, normalizeRates } from '../src/rates.js';

const rates = DEFAULT_RATES;
let failures = 0;
let checks = 0;

function eq(label, actual, expected) {
  checks += 1;
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    failures += 1;
    console.error(`✗ ${label}\n   기대값: ${JSON.stringify(expected)}\n   실제값: ${JSON.stringify(actual)}`);
  }
}

function pick(result, keys) {
  return keys.reduce((acc, key) => ({ ...acc, [key]: result[key] }), {});
}

const ELEC_KEYS = ['tier', 'base', 'energy', 'climate', 'fuel', 'subtotal', 'vat', 'fund', 'total'];

// 원본 계산식으로 뽑은 기준값
eq('저압·동계 350kWh', pick(calcElec(350, 'low', 'winter', rates), ELEC_KEYS), {
  tier: 2,
  base: 1600,
  energy: 56190,
  climate: 3150,
  fuel: 1750,
  subtotal: 62690,
  vat: 6269,
  fund: 1690,
  total: 70640,
});
eq('고압·동계 350kWh', pick(calcElec(350, 'high', 'winter', rates), ELEC_KEYS), {
  tier: 2,
  base: 1260,
  energy: 47100,
  climate: 3150,
  fuel: 1750,
  subtotal: 53260,
  vat: 5326,
  fund: 1430,
  total: 60010,
});
eq('저압·하계 480kWh', pick(calcElec(480, 'low', 'summer', rates), ELEC_KEYS), {
  tier: 3,
  base: 7300,
  energy: 77409,
  climate: 4320,
  fuel: 2400,
  subtotal: 91429,
  vat: 9143,
  fund: 2460,
  total: 103030,
});
eq('저압·동계 1100kWh (슈퍼유저)', pick(calcElec(1100, 'low', 'winter', rates), ELEC_KEYS), {
  tier: 3,
  base: 7300,
  energy: 324920,
  climate: 9900,
  fuel: 5500,
  subtotal: 347620,
  vat: 34762,
  fund: 9380,
  total: 391760,
});
eq('저압·봄가을 120kWh', pick(calcElec(120, 'low', 'other', rates), ELEC_KEYS), {
  tier: 1,
  base: 910,
  energy: 14400,
  climate: 1080,
  fuel: 600,
  subtotal: 16990,
  vat: 1699,
  fund: 450,
  total: 19130,
});
eq('저압·동계 150kWh', pick(calcElec(150, 'low', 'winter', rates), ELEC_KEYS), {
  tier: 1,
  base: 910,
  energy: 18000,
  climate: 1350,
  fuel: 750,
  subtotal: 21010,
  vat: 2101,
  fund: 560,
  total: 23670,
});

eq(
  '서울 80㎥ 가스',
  pick(calcGas({ m3: 80, rates, regionKey: 'seoul', heatRate: 22.5268, baseFee: 1250 }), ['mj', 'usage', 'base', 'subtotal', 'vat', 'total']),
  { mj: 3414, usage: 76906, base: 1250, subtotal: 78156, vat: 7816, total: 85970 },
);
eq(
  '대전 60㎥ 가스 (취사/난방 단가 분리)',
  pick(calcGas({ m3: 60, rates, regionKey: 'daejeon', heatRate: 24.074, baseFee: 850 }), ['mj', 'usage', 'base', 'subtotal', 'vat', 'total']),
  { mj: 2561, usage: 61219, base: 850, subtotal: 62069, vat: 6207, total: 68270 },
);
eq(
  '직접입력 50㎥ 가스',
  pick(calcGas({ m3: 50, rates, regionKey: 'custom', heatRate: 22.5268, baseFee: 1250 }), ['mj', 'usage', 'base', 'subtotal', 'vat', 'total']),
  { mj: 2134, usage: 48072, base: 1250, subtotal: 49322, vat: 4932, total: 54250 },
);

const cmp2000 = compareAppliance({ baseKwh: 350, watt: 2000, hoursPerDay: 4, volt: 'low', season: 'winter', rates, gasHeatRate: 22.5268 });
eq('전기히터 2kW 4시간 비교', pick(cmp2000, ['addKwh', 'addedElecCost', 'eqGasCost']), {
  addKwh: 240,
  addedElecCost: 88110,
  eqGasCost: 25188,
});
const cmp800 = compareAppliance({ baseKwh: 350, watt: 800, hoursPerDay: 8, volt: 'low', season: 'winter', rates, gasHeatRate: 22.5268 });
eq('온풍기 800W 8시간 비교', pick(cmp800, ['addKwh', 'addedElecCost', 'eqGasCost']), {
  addKwh: 192,
  addedElecCost: 70720,
  eqGasCost: 20150,
});

// 단가표 방어 로직
checks += 1;
if (!isUsableRates(JSON.parse(JSON.stringify(rates))) ) {
  failures += 1;
  console.error('✗ 내장 단가표가 isUsableRates 를 통과하지 못했습니다');
}
checks += 1;
if (isUsableRates({ electricity: {}, gas: {} })) {
  failures += 1;
  console.error('✗ 빈 단가표를 유효하다고 판정했습니다');
}
eq('빈 JSON은 내장 기본값으로 채워짐', normalizeRates({}).electricity.lowVoltage.unitRates, rates.electricity.lowVoltage.unitRates);
eq('기준일 비교(최신)', isNewer({ updatedAt: '2027-01-01' }, { updatedAt: '2026-12-01' }), true);
eq('기준일 비교(동일)', isNewer({ updatedAt: '2026-12-01' }, { updatedAt: '2026-12-01' }), false);
eq('기준일 비교(과거)', isNewer({ updatedAt: '2026-11-01' }, { updatedAt: '2026-12-01' }), false);

if (failures) {
  console.error(`\n${failures}/${checks}건 실패`);
  process.exit(1);
}
console.log(`✓ 계산 검증 ${checks}건 모두 통과 (단가 기준: ${rates.period}, 기준일 ${rates.updatedAt})`);
