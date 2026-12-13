/**
 * 요금 계산 코어 (순수 함수)
 * ------------------------------------------------------------------
 * 화면·네트워크와 분리되어 있어 그대로 테스트할 수 있습니다.
 * 모든 단가는 인자로 받은 rates(단가표)에서 읽으므로,
 * rates.json만 갱신하면 계산 결과도 함께 최신 기준이 됩니다.
 */

const floorTo = (value, unit) => (unit > 0 ? Math.floor(value / unit) * unit : Math.floor(value));

/**
 * 주택용 전력요금 (누진제 + 기후환경요금 + 연료비조정 + 부가세 + 전력산업기반기금)
 * @param {number} kwh 월 사용량
 * @param {'low'|'high'} volt 계약 종별
 * @param {string} season 'summer' | 'winter' | 'other'
 * @param {object} rates 단가표
 */
export function calcElec(kwh, volt, season, rates) {
  const e = rates.electricity;
  const plan = volt === 'high' ? e.highVoltage : e.lowVoltage;
  const tierSet = e.tiers[season] || e.tiers.other;
  const t1Max = tierSet.tier1Max;
  const t2Max = tierSet.tier2Max;

  const superThreshold = e.superUser.thresholdKwh;
  const isSuperSeason = (e.superUser.appliesIn || []).includes(season);

  let tier = 1;
  if (kwh > t2Max) tier = 3;
  else if (kwh > t1Max) tier = 2;

  const base = plan.baseRates[tier - 1] ?? plan.baseRates[plan.baseRates.length - 1];
  const u1 = Math.min(kwh, t1Max);
  const u2 = Math.max(0, Math.min(kwh, t2Max) - t1Max);
  const normalU3 = isSuperSeason
    ? Math.max(0, Math.min(kwh, superThreshold) - t2Max)
    : Math.max(0, kwh - t2Max);
  const superU = isSuperSeason ? Math.max(0, kwh - superThreshold) : 0;

  let energy = Math.floor(
    u1 * plan.unitRates[0] + u2 * plan.unitRates[1] + normalU3 * plan.unitRates[2] + superU * plan.superUserRate,
  );

  const minCharge = volt === 'high' ? e.minimumCharge.highVoltage : e.minimumCharge.lowVoltage;
  if (minCharge > 0 && base + energy < minCharge) {
    energy = Math.max(0, minCharge - base);
  }

  const climate = Math.floor(kwh * e.climateChangeRate);
  const fuel = Math.floor(kwh * e.fuelAdjustmentRate);
  const subtotal = base + energy + climate + fuel;
  const vat = Math.round(subtotal * e.vatRate);
  const fund = floorTo(subtotal * e.powerIndustryFundRate, e.fundRoundingUnit);
  const total = floorTo(subtotal + vat + fund, e.resultRoundingUnit);

  return {
    tier,
    t1Max,
    t2Max,
    superThreshold,
    u1,
    u2,
    u3: normalU3 + superU,
    base,
    energy,
    climate,
    fuel,
    subtotal,
    vat,
    fund,
    total,
  };
}

/**
 * 도시가스 요금. 취사/난방 단가가 다른 지역은 cookLimitMj 기준으로 나눠 계산합니다.
 */
export function calcGas({ m3, rates, regionKey, heatRate, baseFee }) {
  const g = rates.gas;
  const region = g.regions[regionKey] || g.regions[g.fallbackRegion] || g.regions[Object.keys(g.regions)[0]];
  const mj = Math.round(m3 * g.heatContentMjPerM3);
  const useSplit = regionKey !== g.fallbackRegion && region.cookRate !== heatRate;

  let usage;
  if (useSplit) {
    const cookMj = Math.min(mj, g.cookLimitMj);
    const heatingMj = Math.max(0, mj - g.cookLimitMj);
    usage = Math.floor(cookMj * region.cookRate + heatingMj * heatRate);
  } else {
    usage = Math.floor(mj * heatRate);
  }

  const base = baseFee;
  const subtotal = usage + base;
  const vat = Math.round(subtotal * g.vatRate);
  const total = floorTo(subtotal + vat, g.resultRoundingUnit);

  return { m3, mj, usage, base, subtotal, vat, total, regionName: region.name };
}

/** 전열기 월 추가 사용량(kWh) */
export function monthlyApplianceKwh({ watt, hoursPerDay, daysPerMonth }) {
  return Math.round((watt / 1000) * hoursPerDay * daysPerMonth);
}

/**
 * 전열기 vs 보일러 비교.
 * 같은 열량을 도시가스 보일러로 냈을 때의 비용(부가세 포함)과
 * 누진 구간이 올라가며 늘어나는 추가 전기요금을 비교합니다.
 */
export function compareAppliance({ baseKwh, watt, hoursPerDay, volt, season, rates, gasHeatRate }) {
  const c = rates.applianceComparison;
  const addKwh = monthlyApplianceKwh({ watt, hoursPerDay, daysPerMonth: c.daysPerMonth });
  const before = calcElec(baseKwh, volt, season, rates);
  const after = calcElec(baseKwh + addKwh, volt, season, rates);
  const addedElecCost = after.total - before.total;

  const eqMj = (addKwh * c.kwhToMj) / c.boilerEfficiency;
  const eqGasCost = Math.round(eqMj * gasHeatRate * (1 + rates.gas.vatRate));

  return {
    addKwh,
    beforeTotal: before.total,
    afterTotal: after.total,
    addedElecCost,
    eqMj,
    eqGasCost,
    cheaper: addedElecCost - eqGasCost,
  };
}

/**
 * 절감 시나리오 (보상형 광고를 본 사용자에게 보여주는 부가 계산)
 * 모두 기존 calcElec 결과의 차이만 계산하므로 단가표가 바뀌어도 자동으로 맞습니다.
 */
export function buildSavingScenarios({ kwh, volt, season, rates }) {
  const now = calcElec(kwh, volt, season, rates);
  const scenarios = [];

  const target = Math.round(kwh * 0.9);
  if (target > 0) {
    const cut = calcElec(target, volt, season, rates);
    scenarios.push({
      title: `사용량 10% 줄이기 (${kwh} → ${target}kWh)`,
      saving: now.total - cut.total,
      desc: '대기전력 차단·조명 LED 교체만으로도 닿는 구간',
    });
  }

  if (kwh > now.t2Max) {
    const cut = calcElec(now.t2Max, volt, season, rates);
    scenarios.push({
      title: `3단계 직전까지 줄이기 (${kwh} → ${now.t2Max}kWh)`,
      saving: now.total - cut.total,
      desc: `기본요금 ${now.base.toLocaleString('ko-KR')}원 → ${cut.base.toLocaleString('ko-KR')}원`,
    });
  } else if (kwh > now.t1Max) {
    const cut = calcElec(now.t1Max, volt, season, rates);
    scenarios.push({
      title: `2단계 직전까지 줄이기 (${kwh} → ${now.t1Max}kWh)`,
      saving: now.total - cut.total,
      desc: `기본요금 ${now.base.toLocaleString('ko-KR')}원 → ${cut.base.toLocaleString('ko-KR')}원`,
    });
  }

  const fourHours = compareAppliance({
    baseKwh: kwh,
    watt: 2000,
    hoursPerDay: 4,
    volt,
    season,
    rates,
    gasHeatRate: rates.gas.regions[rates.gas.defaultRegion].heatRate,
  });
  const threeHours = compareAppliance({
    baseKwh: kwh,
    watt: 2000,
    hoursPerDay: 3,
    volt,
    season,
    rates,
    gasHeatRate: rates.gas.regions[rates.gas.defaultRegion].heatRate,
  });
  scenarios.push({
    title: '전기히터 2kW 하루 4시간 → 3시간',
    saving: fourHours.addedElecCost - threeHours.addedElecCost,
    desc: `지금 습관(4시간)을 한 시간만 줄였을 때의 한 달 절감액`,
  });

  return scenarios.filter((s) => s.saving > 0).sort((a, b) => b.saving - a.saving);
}
