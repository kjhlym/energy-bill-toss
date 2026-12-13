/**
 * 고지서 OCR 텍스트 파서 회귀 테스트
 * ------------------------------------------------------------------
 * 실제 OCR 이 자주 내놓는 모양(단위 글자가 깨지고, 항목 이름과 값이 위아래로
 * 떨어지고, 취사·난방 단가가 따로 적히는 경우)을 고정해 두고 파서가
 * 단가·기본요금·사용량을 제대로 찾아내는지 확인합니다.
 *
 * 사용법: npm test (scripts/check-calc.mjs 다음에 실행)
 */
import { parseBillText, summarizeFields, normalizeOcrText } from '../src/bill-parse.js';

let failures = 0;
let checks = 0;

function eq(label, actual, expected) {
  checks += 1;
  const a = JSON.stringify(actual);
  const b = JSON.stringify(expected);
  if (a !== b) {
    failures += 1;
    console.error(`✗ ${label}\n   기대값: ${b}\n   실제값: ${a}`);
  }
}

const values = (text) => {
  const { fields } = parseBillText(text);
  return {
    heatRate: fields.heatRate?.value ?? null,
    baseFee: fields.baseFee?.value ?? null,
    usageM3: fields.usageM3?.value ?? null,
  };
};

/* 1) 실제 OCR 결과 (샘플 고지서 사진, 단위 글자 깨짐) */
const realOcr = `서울도시가스
2026년 11월분 도시가스 요금 청구서
고객번호 1234-5678 사용기간 2026.10.15ㅜ 2026.11.14
사용량                               80.000
열량                                     3,414.480 1/」)
열량단가                                22.5268 원/14」)
기본요금                                1,250 원
사용료                                   76,906 원
부가가치세                             7,816 원
성구음액                                85,970 원
※ 문의 1544-0000`;
eq('실제 OCR 텍스트', values(realOcr), { heatRate: 22.5268, baseFee: 1250, usageM3: 80 });
eq('청구금액을 기본요금으로 오인하지 않음', parseBillText(realOcr).fields.baseFee.value, 1250);

/* 2) 항목 이름과 값이 위아래로 떨어진 표 형태 */
const stacked = `도시가스 요금 청구서
사 용 량
80 ㎥
열 량 단 가
22.5268 원/MJ
기 본 요 금
1,250 원`;
eq('이름·값이 다른 줄', values(stacked), { heatRate: 22.5268, baseFee: 1250, usageM3: 80 });

/* 3) 취사용·난방용 단가가 따로 적힌 고지서 → 난방 단가를 씁니다 */
const twoRates = `취사용 단가 22.5268 원/MJ
난방용 단가 24.0740 원/MJ
기본요금 850 원
사용량 60 ㎥`;
eq('취사·난방 단가 분리', values(twoRates), { heatRate: 24.074, baseFee: 850, usageM3: 60 });

/* 4) 사용량 없이 열량만 있는 고지서 → 열량에서 ㎥ 환산 */
const mjOnly = `열량 3,414.480 MJ
열량단가 22.5268
기본요금 1,250
청구금액 85,970`;
eq('열량만 있는 고지서', values(mjOnly), { heatRate: 22.5268, baseFee: 1250, usageM3: 80 });
eq('환산값 표시', parseBillText(mjOnly).fields.usageM3.source, 'derived');

/* 5) 소수점을 쉼표로 읽은 경우 */
eq('소수점 쉼표 보정', values('열량단가 22,5268 원/MJ\n기본요금 1,250'), {
  heatRate: 22.5268,
  baseFee: 1250,
  usageM3: null,
});

/* 6) 숫자가 거의 없는 사진 → 아무 값도 채우지 않음(수기 입력 유지) */
const blank = parseBillText('사진이 흐릿해 글자를 찾지 못했습니다');
eq('인식 실패 시 빈 결과', Object.keys(blank.fields).length, 0);

/* 7) 범위를 벗어난 값은 버림 (예: 전화번호를 단가로 오인) */
eq('범위 밖 값 무시', values('단가 1544-0000\n기본요금 1,250'), {
  heatRate: null,
  baseFee: 1250,
  usageM3: null,
});

/* 8) 표시 문자열 */
eq(
  '요약 문자열',
  summarizeFields(parseBillText(realOcr).fields).map((f) => `${f.label} ${f.text}`),
  ['난방 단가 22.5268원/MJ', '월 기본요금 1,250원', '사용량 80㎥'],
);

/* 9) 정규화: 줄바꿈은 유지하고 눈에 보이지 않는 문자만 제거 */
eq('정규화 줄 수', normalizeOcrText('가\n나\u200b\n다').split('\n').length, 3);

/* 10) 전기 고지서를 잘못 올린 경우 → 가스 항목으로 채우지 않음 */
const elecBill = `한국전력 전기요금 청구서
사용량 350 kWh
기본요금 1,600 원
전력량요금 56,190 원`;
eq('전기 고지서는 단가를 채우지 않음', parseBillText(elecBill).fields.heatRate ?? null, null);

/* 11) 한 글자 잘못 읽힌 항목 이름 (실제 브라우저 OCR: '기본요금' → '기본요급') */
const misread = `서울도시가스
고객번호 1234-5678 사용기간 2026.10.15 ~2026.11.14
사용량                                80.000
열량                                     3,414.480 1/4」)
열량단가                                22.5268 원/14」)
기본요급                                1,250 원
사용료                                   76,906 원
부가가치세                             7,816 원
청구금액                                85,970 원`;
eq('한 글자 잘못 읽힌 기본요금', values(misread), { heatRate: 22.5268, baseFee: 1250, usageM3: 80 });

/* 12) '사용료' 줄을 사용량으로 착각하지 않음 */
const feeLine = `열량단가 22.5268 원/MJ
기본요금 1,250 원
사용료 4,200 원
청구금액 6,020 원`;
eq('사용료를 사용량으로 쓰지 않음', values(feeLine).usageM3, null);

if (failures) {
  console.error(`\n${failures}/${checks}건 실패`);
  process.exit(1);
}
console.log(`✓ 고지서 파서 검증 ${checks}건 모두 통과`);
