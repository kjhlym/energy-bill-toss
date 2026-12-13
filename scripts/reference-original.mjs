// 원본 mini-apps/energy-bill-calc/index.html 의 계산식을 그대로 옮겨,
// 리팩터링된 src/calc.js 결과와 비교할 기준값을 뽑기 위한 스크립트.
const GAS_REGIONS = {
  seoul: { name: '서울', cook: 22.5268, heat: 22.5268, base: 1250, cookLimit: 516 },
  gyeonggi: { name: '경기', cook: 22.6226, heat: 22.6226, base: 1250, cookLimit: 516 },
  incheon: { name: '인천', cook: 22.5084, heat: 22.5084, base: 1000, cookLimit: 516 },
  busan: { name: '부산', cook: 23.2186, heat: 23.2186, base: 900, cookLimit: 516 },
  daegu: { name: '대구', cook: 23.7742, heat: 23.7742, base: 900, cookLimit: 516 },
  daejeon: { name: '대전', cook: 23.2332, heat: 24.074, base: 850, cookLimit: 516 },
  gwangju: { name: '광주', cook: 22.0252, heat: 23.297, base: 750, cookLimit: 516 },
  ulsan: { name: '울산', cook: 22.877, heat: 22.877, base: 778, cookLimit: 516 },
  custom: { name: '직접 입력', cook: 22.5268, heat: 22.5268, base: 1250, cookLimit: 516 },
};

function calcElec(kwh, volt, season) {
  const isLow = volt === 'low';
  const isSummer = season === 'summer';
  const isSuperSeason = season === 'summer' || season === 'winter';
  const t1Max = isSummer ? 300 : 200;
  const t2Max = isSummer ? 450 : 400;
  const baseRates = isLow ? [910, 1600, 7300] : [730, 1260, 6060];
  const unitRates = isLow ? [120.0, 214.6, 307.3] : [105.0, 174.0, 242.3];
  const superRate = isLow ? 736.2 : 593.3;

  let tier = 1;
  if (kwh > t2Max) tier = 3;
  else if (kwh > t1Max) tier = 2;

  const base = baseRates[tier - 1];
  const u1 = Math.min(kwh, t1Max);
  const u2 = Math.max(0, Math.min(kwh, t2Max) - t1Max);
  const normalU3 = isSuperSeason ? Math.max(0, Math.min(kwh, 1000) - t2Max) : Math.max(0, kwh - t2Max);
  const superU = isSuperSeason ? Math.max(0, kwh - 1000) : 0;

  let energy = Math.floor(u1 * unitRates[0] + u2 * unitRates[1] + normalU3 * unitRates[2] + superU * superRate);
  if (isLow && base + energy < 1000) energy = Math.max(0, 1000 - base);

  const climate = Math.floor(kwh * 9.0);
  const fuel = Math.floor(kwh * 5.0);
  const subtotal = base + energy + climate + fuel;
  const vat = Math.round(subtotal * 0.1);
  const fund = Math.floor((subtotal * 0.027) / 10) * 10;
  const total = Math.floor((subtotal + vat + fund) / 10) * 10;
  return { tier, base, energy, climate, fuel, subtotal, vat, fund, total };
}

function calcGas(m3, heatUnit, baseFee, regionKey) {
  const reg = GAS_REGIONS[regionKey] || GAS_REGIONS.custom;
  const mj = Math.round(m3 * 42.681);
  let usage = 0;
  if (regionKey !== 'custom' && reg.cook !== reg.heat) {
    const cookMj = Math.min(mj, reg.cookLimit);
    const heatMj = Math.max(0, mj - reg.cookLimit);
    usage = Math.floor(cookMj * reg.cook + heatMj * heatUnit);
  } else {
    usage = Math.floor(mj * heatUnit);
  }
  const subtotal = usage + baseFee;
  const vat = Math.round(subtotal * 0.1);
  const total = Math.floor((subtotal + vat) / 10) * 10;
  return { mj, usage, base: baseFee, subtotal, vat, total };
}

function compare(baseKwh, watt, hours, volt, season, gasUnit) {
  const addKwh = Math.round((watt / 1000) * hours * 30);
  const before = calcElec(baseKwh, volt, season);
  const after = calcElec(baseKwh + addKwh, volt, season);
  const eqMj = (addKwh * 3.6) / 0.85;
  return {
    addKwh,
    addedElecCost: after.total - before.total,
    eqGasCost: Math.round(eqMj * gasUnit * 1.1),
  };
}

const cases = {
  elecLowWinter350: calcElec(350, 'low', 'winter'),
  elecHighWinter350: calcElec(350, 'high', 'winter'),
  elecLowSummer480: calcElec(480, 'low', 'summer'),
  elecLowWinter1100: calcElec(1100, 'low', 'winter'),
  elecLowOther120: calcElec(120, 'low', 'other'),
  elecLowWinter150: calcElec(150, 'low', 'winter'),
  gasSeoul80: calcGas(80, 22.5268, 1250, 'seoul'),
  gasDaejeon60: calcGas(60, 24.074, 850, 'daejeon'),
  gasCustom50: calcGas(50, 22.5268, 1250, 'custom'),
  compare2000x4: compare(350, 2000, 4, 'low', 'winter', 22.5268),
  compare800x8: compare(350, 800, 8, 'low', 'winter', 22.5268),
};

console.log(JSON.stringify(cases, null, 2));
