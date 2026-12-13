/**
 * 요금 단가표 로더
 * ------------------------------------------------------------------
 * 앱은 항상 `src/rates.default.json`(빌드 시 public/rates.json을 복사한 사본)으로
 * 즉시 계산을 시작하고, 네트워크가 되면 아래 순서로 최신 단가를 찾아 덮어씁니다.
 *
 *   1) 같은 번들에 들어 있는 `./rates.json`  (public/rates.json → dist/rates.json)
 *   2) GitHub raw 최신본 `RATES_SOURCES`의 remote 항목
 *      → 번들을 다시 올리지 않아도 rates.json만 고치면 최신 단가가 반영됩니다.
 *
 * 두 경로 모두 실패하면(오프라인·CORS·파일 없음) 내장 기본값으로 계속 동작합니다.
 * 즉, 이 파일의 어떤 실패도 계산을 막지 않습니다.
 */
import { BUNDLED_RATES as bundledRates } from './rates.default.js';

const GITHUB_REPO = 'kjhlym/energy-bill-toss';
const GITHUB_BRANCH = 'main';
const RATES_PATH = 'public/rates.json';

/** 시도 순서. 앞에서 성공해도 더 새로운 기준일이 있으면 뒤 소스를 한 번 더 확인합니다. */
export const RATES_SOURCES = [
  { id: 'local', label: '번들 rates.json', url: './rates.json' },
  {
    id: 'remote',
    label: 'GitHub 최신 rates.json',
    url: `https://raw.githubusercontent.com/${GITHUB_REPO}/${GITHUB_BRANCH}/${RATES_PATH}`,
  },
];

const FETCH_TIMEOUT_MS = 3500;

const num = (value, fallback) => (Number.isFinite(Number(value)) ? Number(value) : fallback);
const arr3 = (value, fallback) =>
  Array.isArray(value) && value.length >= 3 ? [0, 1, 2].map((i) => num(value[i], fallback[i])) : fallback;

/** 외부 JSON을 받아 계산에 필요한 모양으로 정리합니다.
 * 일부 값이 빠지거나 숫자가 아니면 내장 기본값으로 채우므로 계산이 깨지지 않습니다.
 */
export function normalizeRates(raw) {
  const base = bundledRates && bundledRates.electricity ? bundledRates : null;
  const src = raw && typeof raw === 'object' ? raw : {};
  const e = src.electricity && typeof src.electricity === 'object' ? src.electricity : {};
  const g = src.gas && typeof src.gas === 'object' ? src.gas : {};
  const a = src.applianceComparison && typeof src.applianceComparison === 'object' ? src.applianceComparison : {};

  const br = (base && base.electricity) || {};
  const brg = (base && base.gas) || {};
  const bra = (base && base.applianceComparison) || {};

  const plan = (rawPlan, basePlan) => ({
    label: rawPlan?.label || basePlan?.label || '',
    baseRates: arr3(rawPlan?.baseRates, basePlan?.baseRates || [0, 0, 0]),
    unitRates: arr3(rawPlan?.unitRates, basePlan?.unitRates || [0, 0, 0]),
    superUserRate: num(rawPlan?.superUserRate, basePlan?.superUserRate ?? 0),
  });

  const tiers = {};
  for (const key of Object.keys(br.tiers || {})) {
    const rt = e.tiers?.[key] || {};
    const bt = br.tiers[key];
    const tier1Max = num(rt.tier1Max, bt.tier1Max);
    tiers[key] = {
      label: rt.label || bt.label,
      tier1Max,
      tier2Max: Math.max(tier1Max, num(rt.tier2Max, bt.tier2Max)),
    };
  }

  const regions = {};
  const rawRegions = g.regions && typeof g.regions === 'object' ? g.regions : null;
  const baseRegions = brg.regions || {};
  const regionKeys = rawRegions ? Object.keys(rawRegions) : Object.keys(baseRegions);
  for (const key of regionKeys) {
    const rr = (rawRegions && rawRegions[key]) || {};
    const rbr = baseRegions[key] || {};
    const heatRate = num(rr.heatRate, num(rbr.heatRate, 0));
    regions[key] = {
      name: rr.name || rbr.name || key,
      cookRate: num(rr.cookRate, heatRate),
      heatRate,
      baseFee: num(rr.baseFee, num(rbr.baseFee, 0)),
    };
  }
  if (!Object.keys(regions).length) {
    for (const [key, value] of Object.entries(baseRegions)) regions[key] = { ...value };
  }

  const fallbackRegion = regions[g.fallbackRegion] ? g.fallbackRegion : Object.keys(regions)[0];
  const defaultRegion = regions[g.defaultRegion] ? g.defaultRegion : fallbackRegion;

  const presets =
    Array.isArray(a.presets) && a.presets.length
      ? a.presets
          .filter((p) => Number.isFinite(Number(p?.watt)))
          .map((p) => ({
            watt: num(p.watt, 1000),
            hoursPerDay: num(p.hoursPerDay, 4),
            label: p.label || `${num(p.watt, 1000)}W`,
            detail: p.detail || '',
          }))
      : (bra.presets || []).map((p) => ({ ...p }));

  return {
    schemaVersion: num(src.schemaVersion, num(base?.schemaVersion, 1)),
    period: src.period || base?.period || '',
    updatedAt: src.updatedAt || base?.updatedAt || '',
    sourceNote: src.sourceNote || base?.sourceNote || '',
    electricity: {
      note: e.note || br.note || '',
      climateChangeRate: num(e.climateChangeRate, br.climateChangeRate ?? 0),
      fuelAdjustmentRate: num(e.fuelAdjustmentRate, br.fuelAdjustmentRate ?? 0),
      vatRate: num(e.vatRate, br.vatRate ?? 0.1),
      powerIndustryFundRate: num(e.powerIndustryFundRate, br.powerIndustryFundRate ?? 0.027),
      fundRoundingUnit: num(e.fundRoundingUnit, br.fundRoundingUnit ?? 10),
      resultRoundingUnit: num(e.resultRoundingUnit, br.resultRoundingUnit ?? 10),
      minimumCharge: {
        lowVoltage: num(e.minimumCharge?.lowVoltage, br.minimumCharge?.lowVoltage ?? 0),
        highVoltage: num(e.minimumCharge?.highVoltage, br.minimumCharge?.highVoltage ?? 0),
      },
      lowVoltage: plan(e.lowVoltage, br.lowVoltage),
      highVoltage: plan(e.highVoltage, br.highVoltage),
      tiers: Object.keys(tiers).length ? tiers : { ...(br.tiers || {}) },
      superUser: {
        thresholdKwh: Math.max(0, num(e.superUser?.thresholdKwh, br.superUser?.thresholdKwh ?? 1000)),
        appliesIn: Array.isArray(e.superUser?.appliesIn)
          ? e.superUser.appliesIn.filter((s) => typeof s === 'string')
          : [...(br.superUser?.appliesIn || [])],
      },
    },
    gas: {
      note: g.note || brg.note || '',
      heatContentMjPerM3: num(g.heatContentMjPerM3, brg.heatContentMjPerM3 ?? 42.681),
      cookLimitMj: num(g.cookLimitMj, brg.cookLimitMj ?? 516),
      vatRate: num(g.vatRate, brg.vatRate ?? 0.1),
      resultRoundingUnit: num(g.resultRoundingUnit, brg.resultRoundingUnit ?? 10),
      defaultRegion,
      fallbackRegion,
      regions,
    },
    applianceComparison: {
      kwhToMj: num(a.kwhToMj, bra.kwhToMj ?? 3.6),
      boilerEfficiency: Math.min(1, Math.max(0.1, num(a.boilerEfficiency, bra.boilerEfficiency ?? 0.85))),
      daysPerMonth: Math.max(1, num(a.daysPerMonth, bra.daysPerMonth ?? 30)),
      presets,
    },
  };
}

/** 최소한의 형식 검증: 전기 단가 3구간과 가스 지역이 있어야 외부 값을 신뢰합니다. */
export function isUsableRates(raw) {
  const okPlan = (plan) =>
    Array.isArray(plan?.unitRates) &&
    plan.unitRates.length >= 3 &&
    plan.unitRates.every((v) => Number.isFinite(Number(v)) && Number(v) > 0);
  const g = raw?.gas?.regions;
  return Boolean(okPlan(raw?.electricity?.lowVoltage) && g && typeof g === 'object' && Object.keys(g).length);
}

/** YYYY-MM-DD 문자열 비교. 기준일이 같으면 기존 값을 유지합니다. */
export function isNewer(next, current) {
  const a = String(next?.updatedAt || '');
  const b = String(current?.updatedAt || '');
  if (a && b) return a > b;
  if (a && !b) return true;
  return false;
}

/** 내장 기본값 (항상 유효). 첫 렌더는 이 값으로 즉시 끝납니다. */
export const DEFAULT_RATES = normalizeRates(bundledRates);

async function fetchJson(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, { cache: 'no-store', signal: controller.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

/**
 * 최신 단가를 찾습니다. 반환값이 null이면 "내장 기본값 그대로 쓰면 됨"을 뜻합니다.
 * @param {object} current 현재 화면에 적용된 rates
 */
export async function findNewerRates(current) {
  let best = { rates: current, sourceId: 'bundled', label: '내장 기본값' };

  for (const source of RATES_SOURCES) {
    try {
      const raw = await fetchJson(source.url);
      if (!isUsableRates(raw)) continue;
      const candidate = normalizeRates(raw);
      if (isNewer(candidate, best.rates)) {
        best = { rates: candidate, sourceId: source.id, label: source.label };
      }
    } catch {
      // 네트워크·CORS·404 등은 모두 무시하고 다음 소스로 넘어갑니다.
    }
  }

  return best.rates === current ? null : best;
}
