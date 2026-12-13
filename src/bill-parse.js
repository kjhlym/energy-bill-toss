/**
 * 도시가스 고지서 OCR 텍스트 파서 (순수 함수)
 * ------------------------------------------------------------------
 * 사진에서 읽은 글자(OCR 텍스트)에서 이 앱이 쓰는 숫자만 뽑아냅니다.
 *
 *   - 난방 단가(원/MJ)   : '열량단가'·'단가' 줄에서 소수점이 있는 값
 *   - 월 기본요금(원)    : '기본요금'·'기본료' 줄의 정수
 *   - 사용량(㎥)         : '사용량'·'㎥' 줄의 값
 *   - 사용 열량(MJ)      : '열량' 줄의 값 (사용량이 없으면 ㎥로 환산)
 *
 * OCR 은 회사마다 다른 고지서 양식을 읽으므로 '원/MJ'·'㎥' 같은 단위 글자를
 * 놓치는 일이 잦습니다. 그래서 단위가 아니라 **항목 이름(키워드) + 값의 범위**로
 * 찾고, 찾은 값마다 근거가 된 줄을 함께 돌려줍니다. 화면에서는 이 값을 먼저
 * 채워 두고 사용자가 틀린 부분만 고치게 합니다.
 *
 * 이 파일은 화면·네트워크와 분리되어 있어 scripts/check-bill-parse.mjs 로
 * 그대로 검사할 수 있습니다.
 */

/** 값의 허용 범위 — 이 범위를 벗어난 값은 잘못 읽은 것으로 봅니다. */
export const LIMITS = {
  heatRate: { min: 5, max: 120 }, // 원/MJ
  baseFee: { min: 0, max: 30000 }, // 원
  usageM3: { min: 0, max: 5000 }, // ㎥
  usageMj: { min: 0, max: 200000 }, // MJ
};

const NUMBER_RE = /-?\d[\d,]*\.?\d*/g;

const inRange = (value, { min, max }) => Number.isFinite(value) && value >= min && value <= max;

/**
 * OCR 이 흔히 잘못 읽는 글자를 숫자 문맥 안에서만 바로잡습니다.
 * (예: 22.5268 → 22,5268 / 3,O00 → 3,000 / l,250 → 1,250)
 */
export function normalizeOcrText(text) {
  return String(text || '')
    .replace(/\u00a0/g, ' ')
    .replace(/[\u200b-\u200d\ufeff]/g, '')
    .split('\n')
    .map((line) =>
      line
        // 숫자 사이에 끼어 잘못 읽힌 글자 보정
        .replace(/(\d)[oOО°](?=\d)/g, '$10')
        .replace(/(\d)[lI|¦](?=\d)/g, '$11')
        .replace(/(\d),(?=\d{3}\b)/g, (m) => m) // 천 단위 쉼표는 그대로 둡니다
        // 소수점을 쉼표로 읽은 경우 (22,5268 처럼 소수 자릿수가 3~4자리)
        .replace(/(\d),(\d{4})(?!\d)/g, '$1.$2'),
    )
    .join('\n');
}

/** 한 줄에서 값 후보(숫자 토큰)를 뽑습니다. */
export function numbersIn(line) {
  const out = [];
  const text = String(line || '');
  NUMBER_RE.lastIndex = 0;
  let match;
  while ((match = NUMBER_RE.exec(text)) !== null) {
    const raw = match[0].trim().replace(/\s+/g, '');
    const cleaned = raw.replace(/,/g, '');
    if (!/^-?\d+(\.\d+)?$/.test(cleaned)) continue;
    const value = Number(cleaned);
    if (!Number.isFinite(value)) continue;
    out.push({
      raw,
      value,
      hasDecimal: cleaned.includes('.'),
      index: match.index,
      digits: cleaned.replace(/[-.]/g, '').length,
    });
  }
  return out;
}

/** 날짜·기간·전화번호처럼 요금 값이 아닌 숫자를 걸러 냅니다. */
function isMetaNumber(token, line) {
  const dated = /\d{4}\s*[.년/-]\s*\d{1,2}/.test(line);
  if (dated && !token.hasDecimal) return true; // 2026, 11 같은 연도·월
  if (/\d{4}\s*[-.]\s*\d{4}/.test(token.raw)) return true; // 고객번호
  if (!token.hasDecimal && token.value >= 1900 && token.value <= 2100) return true;
  return false;
}

/**
 * 후보 중 조건에 맞는 값을 고릅니다.
 * 기본은 줄에서 가장 왼쪽 값(항목 이름 바로 뒤 값)이고,
 * 단가처럼 소수점이 있는 값을 우선해야 하는 경우만 preferDecimal 을 씁니다.
 */
function pickValue(tokens, { range, preferDecimal = false }) {
  const usable = tokens.filter((t) => inRange(t.value, range));
  if (!usable.length) return null;
  if (preferDecimal) {
    const decimal = usable.find((t) => t.hasDecimal && t.digits >= 4);
    return decimal || usable.find((t) => t.hasDecimal) || usable[0];
  }
  return usable[0];
}

const KEYWORDS = {
  heatRate: ['열량단가', '난방단가', '사용단가', '단가'],
  baseFee: ['기본요금', '기본료'],
  usageM3: ['사용량'],
  usageMj: ['열량'],
};

/** 같은 줄에 있으면 그 항목이 아닌 다른 항목 (예: 사용량을 '사용료' 줄에서 가져오지 않게) */
const NOT_THIS_FIELD = {
  heatRate: [/사용료/, /청구/, /부가/],
  baseFee: [/사용료/, /청구금액/, /합계/, /총액/, /전력량/],
  usageM3: [/사용료/, /사용요금/, /청구/, /부가/, /단가/, /kWh/i, /전력/],
  usageMj: [/단가/],
};

const compactLine = (line) => String(line || '').replace(/\s+/g, '');

/**
 * OCR 은 '기본요금'을 '기본요급'처럼 한 글자만 다르게 읽는 일이 잖습니다.
 * 정확히 일치하는 줄을 먼저 찾고, 없을 때만 한 글자 차이까지 받아 줍니다.
 * (두 글자 이상 다르면 다른 단어로 봅니다. '사용량'/'사용료' 같은 혼동은
 *  NOT_THIS_FIELD 로 따로 걸러냅니다.)
 */
function keywordHit(compact, keyword, fuzzy) {
  if (compact.includes(keyword)) return true;
  if (!fuzzy || keyword.length < 3) return false;
  for (let i = 0; i + keyword.length <= compact.length; i += 1) {
    let diff = 0;
    for (let j = 0; j < keyword.length; j += 1) {
      if (compact[i + j] !== keyword[j]) {
        diff += 1;
        if (diff > 1) break;
      }
    }
    if (diff <= 1) return true;
  }
  return false;
}

function lineMatches(line, key, fuzzy = false) {
  const compact = compactLine(line);
  if ((NOT_THIS_FIELD[key] || []).some((re) => re.test(compact))) return false;
  return (KEYWORDS[key] || []).some((keyword) => keywordHit(compact, keyword, fuzzy));
}

/**
 * 고지서 사진에서 읽은 텍스트를 값으로 정리합니다.
 * @param {string} text OCR 결과 텍스트
 * @param {{heatContentMjPerM3?: number}} [options] ㎥ 환산에 쓸 열량 기준
 * @returns {{fields: object, text: string, lines: string[]}}
 */
export function parseBillText(text, options = {}) {
  const heatContent = Number(options.heatContentMjPerM3) > 0 ? Number(options.heatContentMjPerM3) : 42.681;
  const normalized = normalizeOcrText(text);
  const lines = normalized
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter((line) => line.length > 0);

  const fields = {};

  const find = (key, extra = {}) => {
    for (const fuzzy of [false, true]) {
      for (let i = 0; i < lines.length; i += 1) {
        const line = lines[i];
        if (!lineMatches(line, key, fuzzy)) continue;
        const compact = compactLine(line);
        if (key === 'heatRate' && /취사/.test(compact) && !/난방/.test(compact)) continue;
        if (key === 'usageMj' && /단가/.test(compact)) continue;

        const tokens = numbersIn(line).filter((t) => !isMetaNumber(t, line));
        let picked = pickValue(tokens, extra);
        let source = 'same-line';
        if (!picked) {
          // 값이 다음 줄에 있는 표 형태 고지서 대응
          for (let next = i + 1; next < Math.min(i + 3, lines.length); next += 1) {
            const nextTokens = numbersIn(lines[next]).filter((t) => !isMetaNumber(t, lines[next]));
            picked = pickValue(nextTokens, extra);
            if (picked) {
              source = 'next-line';
              break;
            }
          }
        }
        if (picked) return { value: picked.value, raw: picked.raw, line, source };
      }
    }
    return null;
  };

  const heatRate = find('heatRate', { range: LIMITS.heatRate, preferDecimal: true });
  if (heatRate) fields.heatRate = { ...heatRate, label: '난방 단가', unit: '원/MJ' };

  const baseFee = find('baseFee', { range: LIMITS.baseFee });
  if (baseFee) fields.baseFee = { ...baseFee, label: '월 기본요금', unit: '원' };

  const usageM3 = find('usageM3', { range: LIMITS.usageM3 });
  if (usageM3) {
    if (/MJ/i.test(usageM3.line)) {
      // '사용량' 줄이 MJ 기준으로 적힌 고지서는 열량으로 받아 둡니다.
      fields.usageMj = { ...usageM3, label: '사용 열량', unit: 'MJ' };
    } else {
      fields.usageM3 = { ...usageM3, label: '사용량', unit: '㎥' };
    }
  }

  const usageMj = fields.usageMj ? null : find('usageMj', { range: LIMITS.usageMj });
  if (usageMj) fields.usageMj = { ...usageMj, label: '사용 열량', unit: 'MJ' };

  if (!fields.usageM3 && fields.usageMj) {
    const m3 = Math.round((fields.usageMj.value / heatContent) * 10) / 10;
    if (inRange(m3, LIMITS.usageM3) && m3 > 0) {
      fields.usageM3 = {
        value: m3,
        raw: `${fields.usageMj.raw} MJ`,
        line: fields.usageMj.line,
        source: 'derived',
        label: '사용량(열량에서 환산)',
        unit: '㎥',
      };
    }
  }

  return { fields, text: normalized, lines };
}

/** 파싱 결과를 화면에 보여 줄 요약 줄로 바꿉니다. */
export function summarizeFields(fields) {
  const order = ['heatRate', 'baseFee', 'usageM3'];
  return order
    .filter((key) => fields[key])
    .map((key) => {
      const f = fields[key];
      const value = Number(f.value);
      const text =
        key === 'heatRate'
          ? `${Number(value.toLocaleString('ko-KR', { maximumFractionDigits: 4 }))}원/MJ`
          : `${Math.round(value).toLocaleString('ko-KR')}${f.unit}`;
      return { key, label: f.label, text, derived: f.source === 'derived', line: f.line };
    });
}
