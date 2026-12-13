/**
 * 겨울 난방·전기요금 계산기 — 화면 로직
 * ------------------------------------------------------------------
 * 구조
 *   rates.js   단가표 로드(내장 기본값 → ./rates.json → GitHub raw 최신)
 *   calc.js    순수 계산 함수 (전기 누진제 / 도시가스 / 전열기 비교)
 *   ads.js     앱인토스 전면형·보상형 광고 어댑터
 *   storage.js localStorage 안전 래퍼
 *
 * 단가가 바뀌면 public/rates.json 만 수정하면 되고, 화면 문구·입력칸·지역 목록도
 * 모두 rates.json 에서 만들어지므로 코드를 고칠 필요가 없습니다.
 */
import { DEFAULT_RATES, findNewerRates } from './rates.js';
import { calcElec, calcGas, compareAppliance, buildSavingScenarios } from './calc.js';
import { store } from './storage.js';
import { createAdManager } from './ads.js';

let rates = DEFAULT_RATES;
let ratesSource = { id: 'bundled', label: '내장 기본값' };

const $ = (id) => document.getElementById(id);
const fmt = (n) => `${Math.round(n).toLocaleString('ko-KR')}원`;
const rateText = (n) => `${Number(n).toLocaleString('ko-KR', { maximumFractionDigits: 4 })}`;

const K = {
  volt: 'eb_volt',
  season: 'eb_season',
  kwh: 'eb_kwh',
  gasRegion: 'eb_gas_region',
  gasM3: 'eb_gas_m3',
  gasUnit: 'eb_gas_unit',
  gasBase: 'eb_gas_base',
  appW: 'eb_app_w',
  appH: 'eb_app_h',
  scenario: 'eb_scenario_date',
};

const defaultRegionKey = rates.gas.defaultRegion;
const defaultRegion = rates.gas.regions[defaultRegionKey];

const state = {
  volt: store.get(K.volt, 'low'),
  season: store.get(K.season, 'winter'),
  kwh: Number(store.get(K.kwh, 350)),
  gasRegion: store.get(K.gasRegion, defaultRegionKey),
  gasM3: Number(store.get(K.gasM3, 80)),
  gasUnit: Number(store.get(K.gasUnit, defaultRegion.heatRate)),
  gasBase: Number(store.get(K.gasBase, defaultRegion.baseFee)),
  appW: Number(store.get(K.appW, rates.applianceComparison.presets[0].watt)),
  appH: Number(store.get(K.appH, rates.applianceComparison.presets[0].hoursPerDay)),
};

const save = (key, value) => store.set(K[key], value);

/* ------------------------------------------------------------------ */
/* 화면 구성 (rates.json 기반으로 버튼 목록을 만듭니다)                */
/* ------------------------------------------------------------------ */

function buildVoltSeg() {
  const box = $('seg-volt');
  const items = [
    { value: 'low', label: rates.electricity.lowVoltage.label || '주택용 저압' },
    { value: 'high', label: rates.electricity.highVoltage.label || '주택용 고압' },
  ];
  box.innerHTML = items
    .map((item) => `<button type="button" data-v="${item.value}">${item.label}</button>`)
    .join('');
  bindSeg(box, 'volt', 'v');
}

const SEASON_ORDER = ['winter', 'other', 'summer'];

function buildSeasonSeg() {
  const box = $('seg-season');
  const keys = SEASON_ORDER.filter((key) => rates.electricity.tiers[key]).concat(
    Object.keys(rates.electricity.tiers).filter((key) => !SEASON_ORDER.includes(key)),
  );
  box.innerHTML = keys
    .map((key) => `<button type="button" data-s="${key}">${rates.electricity.tiers[key].label || key}</button>`)
    .join('');
  bindSeg(box, 'season', 's');
}

function buildGasRegions() {
  const box = $('gas-regions');
  const entries = Object.entries(rates.gas.regions);
  box.innerHTML = entries
    .map(([key, region]) => {
      const sub = key === rates.gas.fallbackRegion ? '고지서 단가' : `${rateText(region.heatRate)}원`;
      return `<button type="button" class="preset-btn" data-r="${key}">${region.name}<small>${sub}</small></button>`;
    })
    .join('');

  box.querySelectorAll('.preset-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.r === state.gasRegion);
    btn.addEventListener('click', () => {
      box.querySelectorAll('.preset-btn').forEach((x) => x.classList.remove('active'));
      btn.classList.add('active');
      state.gasRegion = btn.dataset.r;
      save('gasRegion', state.gasRegion);

      if (state.gasRegion !== rates.gas.fallbackRegion) {
        const region = rates.gas.regions[state.gasRegion];
        state.gasUnit = region.heatRate;
        state.gasBase = region.baseFee;
        $('gas-unit').value = region.heatRate;
        $('gas-base').value = region.baseFee;
        save('gasUnit', state.gasUnit);
        save('gasBase', state.gasBase);
      }
      render();
    });
  });
}

function buildPresets() {
  const box = $('preset-grid');
  box.innerHTML = rates.applianceComparison.presets
    .map((preset) => {
      const kwh = Math.round((preset.watt / 1000) * preset.hoursPerDay * rates.applianceComparison.daysPerMonth);
      return `<button type="button" class="preset-btn" data-w="${preset.watt}" data-h="${preset.hoursPerDay}">
        ${preset.label}<small>${preset.detail || `하루 ${preset.hoursPerDay}시간`} · 월 ${kwh}kWh 추가</small>
      </button>`;
    })
    .join('');

  box.querySelectorAll('.preset-btn').forEach((btn) => {
    btn.classList.toggle('active', Number(btn.dataset.w) === state.appW);
    btn.addEventListener('click', () => {
      box.querySelectorAll('.preset-btn').forEach((x) => x.classList.remove('active'));
      btn.classList.add('active');
      state.appW = Number(btn.dataset.w);
      state.appH = Number(btn.dataset.h);
      $('app-hours').value = state.appH;
      save('appW', state.appW);
      save('appH', state.appH);
      render();
    });
  });
}

function bindSeg(box, key, attr) {
  box.querySelectorAll('button').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset[attr] === state[key]);
    btn.addEventListener('click', () => {
      box.querySelectorAll('button').forEach((x) => x.classList.remove('active'));
      btn.classList.add('active');
      state[key] = btn.dataset[attr];
      save(key, state[key]);
      render();
    });
  });
}

/* ------------------------------------------------------------------ */
/* 계산 결과 그리기                                                    */
/* ------------------------------------------------------------------ */

function render() {
  const e = calcElec(state.kwh, state.volt, state.season, rates);
  const g = calcGas({
    m3: state.gasM3,
    rates,
    regionKey: state.gasRegion,
    heatRate: state.gasUnit,
    baseFee: state.gasBase,
  });

  $('sum-elec').textContent = fmt(e.total);
  $('sum-gas').textContent = fmt(g.total);
  $('sum-total').textContent = fmt(e.total + g.total);

  // 누진 게이지
  const maxBar = Math.max(e.t2Max + 200, state.kwh, 600);
  $('bar-t1').style.width = `${(e.u1 / maxBar) * 100}%`;
  $('bar-t2').style.width = `${(e.u2 / maxBar) * 100}%`;
  $('bar-t3').style.width = `${(e.u3 / maxBar) * 100}%`;

  $('tier-status').textContent = `현재 ${e.tier}단계 누진 구간`;
  if (state.kwh <= e.t1Max) {
    $('tier-next').textContent = `2단계까지 ${e.t1Max - state.kwh}kWh 남음`;
  } else if (state.kwh <= e.t2Max) {
    $('tier-next').textContent = `3단계 폭탄까지 ${e.t2Max - state.kwh}kWh 남음`;
  } else {
    $('tier-next').textContent = `3단계 초과 (+${state.kwh - e.t2Max}kWh)`;
  }

  const tipEl = $('elec-tip');
  if (e.tier === 3) {
    const diffIfTier2 = e.total - calcElec(e.t2Max, state.volt, state.season, rates).total;
    tipEl.innerHTML = `⚠️ <b>3단계 누진 구간</b>이에요! ${e.t2Max}kWh만 넘어도 기본요금이 껑충 뛰어서 지금 구간에선 <b>${fmt(
      diffIfTier2,
    )}</b>을 더 내고 있어요.`;
  } else if (e.tier === 2 && e.t2Max - state.kwh <= 50) {
    tipEl.innerHTML = `💡 <b>3단계 직전</b>이에요. ${e.t2Max - state.kwh}kWh만 더 쓰면 기본요금+단가가 한 번에 오르니 전열기 사용을 조심해 주세요.`;
  } else {
    tipEl.innerHTML = `✅ 비교적 여유 있는 <b>${e.tier}단계</b> 구간입니다.`;
  }

  $('elec-receipt').innerHTML = `
    <tr><td>기본요금 (${e.tier}단계)</td><td>${fmt(e.base)}</td></tr>
    <tr><td>전력량요금 (1·2·3단계 합산)</td><td>${fmt(e.energy)}</td></tr>
    <tr><td>기후환경요금 (${rateText(rates.electricity.climateChangeRate)}원/kWh)</td><td>${fmt(e.climate)}</td></tr>
    <tr><td>연료비조정요금 (+${rateText(rates.electricity.fuelAdjustmentRate)}원/kWh)</td><td>${fmt(e.fuel)}</td></tr>
    <tr><td>부가가치세 (${Math.round(rates.electricity.vatRate * 100)}%)</td><td>${fmt(e.vat)}</td></tr>
    <tr><td>전력산업기반기금 (${(rates.electricity.powerIndustryFundRate * 100).toFixed(1)}%)</td><td>${fmt(e.fund)}</td></tr>
    <tr class="total"><td>예상 전기요금</td><td>${fmt(e.total)}</td></tr>
  `;

  // 도시가스
  $('gas-tip').innerHTML = `🔥 <b>${g.regionName}</b> 기준 <b>${g.m3}㎥</b>는 약 <b>${g.mj.toLocaleString(
    'ko-KR',
  )} MJ</b>이며, 도시가스는 전기와 달리 누진제가 없습니다.`;
  $('gas-receipt').innerHTML = `
    <tr><td>환산 열량 (${rates.gas.heatContentMjPerM3} MJ/㎥ 기준)</td><td>${g.mj.toLocaleString('ko-KR')} MJ</td></tr>
    <tr><td>사용 요금 (${rateText(state.gasUnit)}원/MJ)</td><td>${fmt(g.usage)}</td></tr>
    <tr><td>주택용 기본요금 (${g.regionName})</td><td>${fmt(g.base)}</td></tr>
    <tr><td>부가가치세 (${Math.round(rates.gas.vatRate * 100)}%)</td><td>${fmt(g.vat)}</td></tr>
    <tr class="total"><td>예상 도시가스 요금</td><td>${fmt(g.total)}</td></tr>
  `;

  // 히터 vs 보일러
  const cmp = compareAppliance({
    baseKwh: state.kwh,
    watt: state.appW,
    hoursPerDay: state.appH,
    volt: state.volt,
    season: state.season,
    rates,
    gasHeatRate: state.gasUnit,
  });

  const verdict =
    cmp.cheaper > 0
      ? `가스 보일러가 월 ${fmt(cmp.cheaper)} 더 저렴`
      : cmp.cheaper < 0
        ? `전열기가 월 ${fmt(-cmp.cheaper)} 더 저렴`
        : '거의 차이 없음';

  $('vs-result').innerHTML = `
    <div class="vs-card">
      <div class="lbl">⚡ 전열기 추가 시 (+${cmp.addKwh}kWh)</div>
      <div class="amt" style="color:var(--elec)">+${fmt(cmp.addedElecCost)}</div>
      <div class="desc">기존 ${state.kwh}kWh → ${state.kwh + cmp.addKwh}kWh 누진 반영</div>
    </div>
    <div class="vs-card">
      <div class="lbl">🔥 같은 열량 도시가스 보일러</div>
      <div class="amt" style="color:var(--gas)">+${fmt(cmp.eqGasCost)}</div>
      <div class="desc">${verdict}</div>
    </div>
  `;

  renderScenarioIfUnlocked();
}

/* ------------------------------------------------------------------ */
/* 보상형 광고: 절감 시나리오                                           */
/* ------------------------------------------------------------------ */

const ads = createAdManager();
let scenarioUnlocked = store.get(K.scenario, '') === todayKey();

function todayKey() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function renderScenarioIfUnlocked() {
  const list = $('scenario-list');
  if (!scenarioUnlocked) {
    list.hidden = true;
    return;
  }
  const items = buildSavingScenarios({
    kwh: state.kwh,
    volt: state.volt,
    season: state.season,
    rates,
  });
  list.innerHTML = items
    .map(
      (item) => `<div class="scenario-item">
        <div class="t">${item.title}</div>
        <div class="s">- ${fmt(item.saving)}</div>
        <div class="d">${item.desc}</div>
      </div>`,
    )
    .join('');
  list.hidden = items.length === 0;
}

async function initAds() {
  const card = $('reward-card');
  const btn = $('reward-btn');

  const supported = await ads.init();
  if (!supported) {
    // 브라우저 미리보기·광고 미지원 토스 앱 버전: 광고 카드를 숨기고 계산만 제공합니다.
    if (scenarioUnlocked) {
      card.hidden = false;
      btn.hidden = true; // 오늘 이미 연 경우에는 결과만 보여 줍니다.
    } else {
      card.hidden = true;
    }
    return;
  }

  card.hidden = false;
  if (scenarioUnlocked) btn.textContent = '오늘 다시 보기';
  ads.preload('interstitial');
  ads.preload('rewarded');

  btn.addEventListener('click', async () => {
    btn.disabled = true;
    btn.textContent = '광고 여는 중…';
    const rewarded = await ads.showRewarded();
    if (rewarded) {
      scenarioUnlocked = true;
      store.set(K.scenario, todayKey());
      renderScenarioIfUnlocked();
      btn.textContent = '오늘 다시 보기';
    } else {
      btn.textContent = '광고를 볼 수 없어요';
      setTimeout(() => {
        btn.textContent = scenarioUnlocked ? '오늘 다시 보기' : '광고 보고 열기';
      }, 1800);
    }
    btn.disabled = false;
  });
}

/* ------------------------------------------------------------------ */
/* 단가표 새로고침                                                     */
/* ------------------------------------------------------------------ */

function paintRatesMeta() {
  $('period-line').textContent = `${rates.period || '단가 기준'} 한전 누진제 · 도시가스 단가 기준`;
  $('gas-period').textContent = rates.period || '';
  $('source-note').textContent = `* ${rates.period || ''} 기준(${rates.sourceNote || ''}) 단가 기준일 ${rates.updatedAt}, 적용 단가 출처: ${ratesSource.label}. 복지할인·TV수신료·관리비 공용요금은 제외된 참고용 계산입니다.`;
}

function paintRatesStatus(status, isOffline) {
  const bar = $('rates-bar');
  const el = $('rates-status');
  bar.classList.toggle('is-offline', Boolean(isOffline));
  el.innerHTML = `<span class="dot"></span>${status}`;
}

/** 새 단가표를 반영합니다. 지역 프리셋을 쓰는 중이면 해당 지역 단가로 다시 맞춥니다. */
function applyRates(next, source, { rebuild = true } = {}) {
  rates = next;
  ratesSource = source;
  if (state.gasRegion !== rates.gas.fallbackRegion && rates.gas.regions[state.gasRegion]) {
    const region = rates.gas.regions[state.gasRegion];
    state.gasUnit = region.heatRate;
    state.gasBase = region.baseFee;
    $('gas-unit').value = region.heatRate;
    $('gas-base').value = region.baseFee;
    save('gasUnit', state.gasUnit);
    save('gasBase', state.gasBase);
  }
  if (rebuild) {
    buildVoltSeg();
    buildSeasonSeg();
    buildGasRegions();
    buildPresets();
  }
  paintRatesMeta();
  render();
}

async function refreshRates({ manual = false } = {}) {
  if (manual) paintRatesStatus('최신 단가 확인 중…', false);
  try {
    const found = await findNewerRates(rates);
    if (found) {
      applyRates(found.rates, { id: found.sourceId, label: found.label });
      paintRatesStatus(`최신 단가 적용 · ${rates.period} (기준일 ${rates.updatedAt})`, false);
    } else {
      paintRatesStatus(`최신 단가 사용 중 · ${rates.period} (기준일 ${rates.updatedAt})`, false);
    }
  } catch {
    paintRatesStatus(`내장 단가로 계산 중 · ${rates.period}`, true);
  }
}

/* ------------------------------------------------------------------ */
/* 이벤트 연결                                                         */
/* ------------------------------------------------------------------ */

let tabSwitchCount = 0;

document.querySelectorAll('.tab-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tab-btn').forEach((b) => {
      b.classList.remove('active');
      b.setAttribute('aria-selected', 'false');
    });
    document.querySelectorAll('.panel').forEach((p) => p.classList.remove('active'));
    btn.classList.add('active');
    btn.setAttribute('aria-selected', 'true');
    $('panel-' + btn.dataset.tab).classList.add('active');

    // [전면형 광고 위치] 사용자가 화면을 두 번 이상 옮겨 다닌 뒤부터, 3분 간격으로만 노출합니다.
    tabSwitchCount += 1;
    if (tabSwitchCount >= 2) ads.showInterstitialIfDue();
  });
});

const elecInput = $('elec-kwh');
const elecRange = $('elec-range');
elecInput.value = state.kwh;
elecRange.value = Math.min(1200, state.kwh);
elecInput.addEventListener('input', () => {
  state.kwh = Math.max(0, Number(elecInput.value) || 0);
  elecRange.value = Math.min(1200, state.kwh);
  save('kwh', state.kwh);
  render();
});
elecRange.addEventListener('input', () => {
  state.kwh = Number(elecRange.value);
  elecInput.value = state.kwh;
  save('kwh', state.kwh);
  render();
});

const gasInput = $('gas-m3');
const gasRange = $('gas-range');
const gasUnitInput = $('gas-unit');
const gasBaseInput = $('gas-base');
gasInput.value = state.gasM3;
gasRange.value = Math.min(300, state.gasM3);
gasUnitInput.value = state.gasUnit;
gasBaseInput.value = state.gasBase;

function markCustomRegion() {
  state.gasRegion = rates.gas.fallbackRegion;
  document.querySelectorAll('#gas-regions .preset-btn').forEach((x) => {
    x.classList.toggle('active', x.dataset.r === rates.gas.fallbackRegion);
  });
  save('gasRegion', state.gasRegion);
}

gasInput.addEventListener('input', () => {
  state.gasM3 = Math.max(0, Number(gasInput.value) || 0);
  gasRange.value = Math.min(300, state.gasM3);
  save('gasM3', state.gasM3);
  render();
});
gasRange.addEventListener('input', () => {
  state.gasM3 = Number(gasRange.value);
  gasInput.value = state.gasM3;
  save('gasM3', state.gasM3);
  render();
});
gasUnitInput.addEventListener('input', () => {
  state.gasUnit = Math.max(0, Number(gasUnitInput.value) || 0);
  markCustomRegion();
  save('gasUnit', state.gasUnit);
  render();
});
gasBaseInput.addEventListener('input', () => {
  state.gasBase = Math.max(0, Number(gasBaseInput.value) || 0);
  markCustomRegion();
  save('gasBase', state.gasBase);
  render();
});

const appHours = $('app-hours');
appHours.value = state.appH;
appHours.addEventListener('input', () => {
  state.appH = Math.max(0, Math.min(24, Number(appHours.value) || 0));
  save('appH', state.appH);
  render();
});

$('rates-refresh').addEventListener('click', () => refreshRates({ manual: true }));

/* ------------------------------------------------------------------ */
/* 시작                                                               */
/* ------------------------------------------------------------------ */

buildVoltSeg();
buildSeasonSeg();
buildGasRegions();
buildPresets();
paintRatesMeta();
paintRatesStatus(`내장 단가로 즉시 계산 · ${rates.period}`, false);
render();
initAds();
refreshRates();
