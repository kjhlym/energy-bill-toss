/**
 * ⚠️ 자동 생성 파일입니다. 직접 고치지 마세요.
 * 원본: public/rates.json  →  npm run rates:sync 로 다시 만듭니다.
 * 기준: 2026년 12월 (updatedAt 2026-12-01)
 */
export const BUNDLED_RATES = {
  "schemaVersion": 1,
  "period": "2026년 12월",
  "updatedAt": "2026-12-01",
  "sourceNote": "한국전력 주택용(저압·고압) 및 도시가스 주택용 소매단가 고지 기준. 복지할인·TV수신료·관리비 공용요금은 제외.",
  "electricity": {
    "note": "주택용 전력(갑/을) 누진제",
    "climateChangeRate": 9,
    "fuelAdjustmentRate": 5,
    "vatRate": 0.1,
    "powerIndustryFundRate": 0.027,
    "fundRoundingUnit": 10,
    "resultRoundingUnit": 10,
    "minimumCharge": {
      "lowVoltage": 1000,
      "highVoltage": 0
    },
    "lowVoltage": {
      "label": "주택용 저압 (빌라·단독)",
      "baseRates": [
        910,
        1600,
        7300
      ],
      "unitRates": [
        120,
        214.6,
        307.3
      ],
      "superUserRate": 736.2
    },
    "highVoltage": {
      "label": "주택용 고압 (아파트)",
      "baseRates": [
        730,
        1260,
        6060
      ],
      "unitRates": [
        105,
        174,
        242.3
      ],
      "superUserRate": 593.3
    },
    "tiers": {
      "winter": {
        "label": "동계 (12~2월)",
        "tier1Max": 200,
        "tier2Max": 400
      },
      "other": {
        "label": "봄·가을",
        "tier1Max": 200,
        "tier2Max": 400
      },
      "summer": {
        "label": "하계 (7~8월)",
        "tier1Max": 300,
        "tier2Max": 450
      }
    },
    "superUser": {
      "thresholdKwh": 1000,
      "appliesIn": [
        "summer",
        "winter"
      ]
    }
  },
  "gas": {
    "note": "도시가스 주택용 소매요금 (부가세 별도)",
    "heatContentMjPerM3": 42.681,
    "cookLimitMj": 516,
    "vatRate": 0.1,
    "resultRoundingUnit": 10,
    "defaultRegion": "seoul",
    "fallbackRegion": "custom",
    "regions": {
      "seoul": {
        "name": "서울",
        "cookRate": 22.5268,
        "heatRate": 22.5268,
        "baseFee": 1250
      },
      "gyeonggi": {
        "name": "경기",
        "cookRate": 22.6226,
        "heatRate": 22.6226,
        "baseFee": 1250
      },
      "incheon": {
        "name": "인천",
        "cookRate": 22.5084,
        "heatRate": 22.5084,
        "baseFee": 1000
      },
      "busan": {
        "name": "부산",
        "cookRate": 23.2186,
        "heatRate": 23.2186,
        "baseFee": 900
      },
      "daegu": {
        "name": "대구",
        "cookRate": 23.7742,
        "heatRate": 23.7742,
        "baseFee": 900
      },
      "daejeon": {
        "name": "대전",
        "cookRate": 23.2332,
        "heatRate": 24.074,
        "baseFee": 850
      },
      "gwangju": {
        "name": "광주",
        "cookRate": 22.0252,
        "heatRate": 23.297,
        "baseFee": 750
      },
      "ulsan": {
        "name": "울산",
        "cookRate": 22.877,
        "heatRate": 22.877,
        "baseFee": 778
      },
      "custom": {
        "name": "직접 입력",
        "cookRate": 22.5268,
        "heatRate": 22.5268,
        "baseFee": 1250
      }
    }
  },
  "applianceComparison": {
    "kwhToMj": 3.6,
    "boilerEfficiency": 0.85,
    "daysPerMonth": 30,
    "presets": [
      {
        "watt": 2000,
        "hoursPerDay": 4,
        "label": "전기히터 (2,000W)",
        "detail": "하루 4시간"
      },
      {
        "watt": 1500,
        "hoursPerDay": 6,
        "label": "라디에이터 (1,500W)",
        "detail": "하루 6시간"
      },
      {
        "watt": 800,
        "hoursPerDay": 8,
        "label": "온풍기·발난로 (800W)",
        "detail": "하루 8시간"
      },
      {
        "watt": 200,
        "hoursPerDay": 8,
        "label": "전기장판 (200W)",
        "detail": "하루 8시간"
      }
    ]
  }
};

export default BUNDLED_RATES;
