# ⚡ 겨울 난방·전기요금 계산기 (앱인토스 미니앱)

한국전력 주택용 누진제와 도시가스 주택용 단가로 **이번 달 전기·가스 요금**을 계산하고,
**전열기와 보일러 비용을 비교**하는 앱인토스(Apps in Toss) WebView 미니앱입니다.

- 앱인토스 **SDK 3.x** (`@apps-in-toss/web-framework` 3.13.0) · Vite 기반 표준 WebView 프로젝트
- 요금 단가표를 **`public/rates.json` 한 파일로 분리** — 단가가 바뀌면 JSON만 고치면 됩니다
- 네트워크가 없거나 단가 파일을 못 읽어도 **내장 기본값으로 즉시 계산** (앱이 멈추지 않습니다)
- 전면형·보상형 **광고 연동 어댑터** 포함 (`src/ads.js`), 광고가 없어도 모든 계산 기능은 그대로 동작
- **도시가스 고지서 사진 자동 입력** — 사진에서 난방 단가·기본요금·사용량을 읽어 채우고, 틀린 값만 고치면 됩니다
  (Tesseract.js WASM OCR, 기기 안에서만 처리 · 외부 API 키 없음)
- 권한은 고지서 사진 기능에만 씁니다(카메라 · 앨범 읽기). 위치·연락처·클립보드는 쓰지 않고,
  계산 값과 입력값은 기기 안에서만 처리합니다

---

## 1. 빠른 시작

```bash
npm install
npm run dev        # 로컬 브라우저 개발 서버 (http://localhost:5173)
npm test           # 계산 회귀 17건 + 고지서 파서 14건 (네트워크 불필요)
npm run build      # 웹 번들(dist/) + 앱인토스 번들(energy-bill-kr.ait) 생성
```

- Node.js 20.19 이상이 필요합니다.
- `npm run dev` 는 일반 브라우저에서도 열립니다. 다만 **광고·토스 로그인 같은 SDK 기능은 토스 앱(또는 QR 테스트)에서만** 동작합니다.
- `npm run build` 결과물
  - `dist/` — 웹 번들 (Vite 산출물, `rates.json` 포함)
  - `energy-bill-kr.ait` — 앱인토스 콘솔에 업로드하는 번들 파일

## 2. 저장소 구조

```
energy-bill-toss/
├─ apps-in-toss.config.ts   앱인토스 설정 (appName, webView, permissions, webBundleDir)
├─ index.html               화면 골격 (탭 3개: 전기 누진세 · 도시가스 · 히터 vs 보일러)
├─ vite.config.ts           Vite 설정 (base './' — WebView 하위 경로 대응)
├─ package.json             dev / build / deploy / test 스크립트
├─ public/
│  └─ rates.json            ★ 요금 단가표 (사람이 고치는 유일한 단가 파일)
├─ src/
│  ├─ main.js               화면 상태·이벤트·렌더링, 광고 호출 지점
│  ├─ calc.js               계산 코어 (순수 함수: 전기 누진제 / 도시가스 / 기기 비교)
│  ├─ rates.js              단가표 로더 (내장 기본값 → ./rates.json → GitHub raw 최신)
│  ├─ rates.default.js      ⚠️ 자동 생성 (public/rates.json 사본, 직접 수정 금지)
│  ├─ ads.js                전면형·보상형 광고 어댑터
│  ├─ storage.js            localStorage 안전 래퍼 (차단 환경 대비)
│  ├─ ocr.js                고지서 사진 → 글자 인식 (Tesseract.js, SDK 카메라/앨범 + 파일 선택 대체)
│  ├─ bill-parse.js         OCR 텍스트 → 단가·기본요금·사용량 (순수 함수)
│  └─ styles.css            화면 스타일 (라이트/다크 모드)
├─ public/ocr/
│  ├─ kor.traineddata.gz    한글 인식 데이터 (저장소에 포함, 1.6MB)
│  ├─ worker.min.js         OCR 워커 (npm run ocr:sync 로 복사)
│  └─ core/                 WASM 엔진 SIMD·일반 (npm run ocr:sync 로 복사)
├─ scripts/
│  ├─ sync-rates.mjs        public/rates.json → src/rates.default.js 동기화 + 형식 검증
│  ├─ sync-ocr-assets.mjs   OCR 자원을 node_modules 에서 public/ocr 로 복사 + 용량 확인
│  ├─ check-calc.mjs        계산 회귀 테스트 (원본 프로토타입 결과와 대조)
│  ├─ check-bill-parse.mjs  고지서 파서 테스트 (실제 OCR 출력 형태 고정)
│  └─ reference-original.mjs 기준값을 뽑은 원본 계산식 (참고용)
├─ tools/
│  ├─ make-sample-bill.py   검증용 샘플 도시가스 고지서 이미지 생성
│  └─ check-browser.cjs     헤드리스 Chrome 으로 OCR·좁은 화면 레이아웃 확인
├─ .env.example             광고 그룹 ID 넣는 곳 (.env 는 커밋 금지)
└─ dist/, *.ait             빌드 산출물 (git 제외)
```

## 3. 요금 단가표(`rates.json`) 갱신 방법

### 3-1. 고치는 곳은 한 곳

`public/rates.json` 만 수정하면 됩니다. 화면에 나오는 **계절 버튼, 지역 목록, 기본 단가, 전열기 프리셋, 금액 계산**이
모두 이 파일에서 만들어지므로 코드를 고칠 필요가 없습니다.

```jsonc
{
  "schemaVersion": 1,
  "period": "2026년 12월",        // 화면 상단·각주에 표시되는 기준 연월
  "updatedAt": "2026-12-01",      // 반드시 YYYY-MM-DD — 최신 여부 비교에 사용
  "electricity": {
    "climateChangeRate": 9.0,     // 기후환경요금 원/kWh
    "fuelAdjustmentRate": 5.0,    // 연료비조정단가 원/kWh (+/- 가능)
    "vatRate": 0.1,
    "powerIndustryFundRate": 0.027,
    "minimumCharge": { "lowVoltage": 1000, "highVoltage": 0 },
    "lowVoltage":  { "baseRates": [910, 1600, 7300], "unitRates": [120.0, 214.6, 307.3], "superUserRate": 736.2 },
    "highVoltage": { "baseRates": [730, 1260, 6060], "unitRates": [105.0, 174.0, 242.3], "superUserRate": 593.3 },
    "tiers": {
      "winter": { "label": "동계 (12~2월)", "tier1Max": 200, "tier2Max": 400 },
      "other":  { "label": "봄·가을",       "tier1Max": 200, "tier2Max": 400 },
      "summer": { "label": "하계 (7~8월)", "tier1Max": 300, "tier2Max": 450 }
    },
    "superUser": { "thresholdKwh": 1000, "appliesIn": ["summer", "winter"] }
  },
  "gas": {
    "heatContentMjPerM3": 42.681, // 1㎥ 환산 열량
    "cookLimitMj": 516,           // 취사용 단가가 따로 있는 지역의 구간 경계
    "vatRate": 0.1,
    "defaultRegion": "seoul",
    "fallbackRegion": "custom",   // "직접 입력" 지역 키
    "regions": {
      "seoul": { "name": "서울", "cookRate": 22.5268, "heatRate": 22.5268, "baseFee": 1250 }
      // … 경기·인천·부산·대구·대전·광주·울산·직접 입력
    }
  },
  "applianceComparison": {
    "kwhToMj": 3.6,
    "boilerEfficiency": 0.85,     // 보일러 열효율 가정값
    "daysPerMonth": 30,
    "presets": [ { "watt": 2000, "hoursPerDay": 4, "label": "전기히터 (2,000W)", "detail": "하루 4시간" } ]
  }
}
```

- `baseRates` / `unitRates`는 **3개(1·2·3단계)** 여야 합니다. 개수가 다르면 `npm run rates:sync`가 거부합니다.
- `daejeon`·`gwangju`처럼 `cookRate`와 `heatRate`가 다른 지역은 `cookLimitMj`(516MJ)까지 취사 단가, 그 초과분에 난방 단가를 적용합니다.
- `updatedAt`이 **앱에 내장된 값보다 최신일 때만** 새 단가가 채택됩니다(같으면 기존 값 유지).

### 3-2. 갱신 3단계

```bash
# 1) public/rates.json 수정 (period, updatedAt, 단가)
# 2) 내장 사본 생성 + 계산 검증
npm test
# 3) 커밋 & 푸시
git add public/rates.json src/rates.default.js && git commit -m "rates: 2027년 1월 단가 반영" && git push
```

### 3-3. 왜 재심사 없이 반영되나

앱은 켜질 때 다음 순서로 단가표를 찾습니다 (`src/rates.js`).

1. **번들에 들어 있는 `./rates.json`** — 오프라인·즉시 계산용
2. **GitHub raw 최신본** — `https://raw.githubusercontent.com/kjhlym/energy-bill-toss/main/public/rates.json`
3. 둘 다 실패하면 **`src/rates.default.js` 내장 기본값**

1·2번의 `updatedAt`을 비교해 더 최신이면 화면을 다시 그립니다. 따라서 **저장소의 `public/rates.json`만 푸시해도
이미 설치된 앱이 다음 실행 때 최신 단가를 받아 갑니다**(번들 재업로드 불필요).
화면 상단의 `단가 새로고침` 버튼으로 즉시 확인할 수도 있습니다.

> 참고: 새 번들을 콘솔에 다시 올리는 경우에도 `npm test`가 단가표 형식을 먼저 검사하므로 잘못된 JSON이 배포되지 않습니다.

## 3-4. 고지서 사진 자동 입력 (OCR)

도시가스 탭의 **지역 선택 → '고지서 사진으로 자동 입력'** 에서 고지서를 찍거나 앨범에서 고르면,
기기 안에서 글자를 읽어 **난방 단가(원/MJ) · 월 기본요금 · 사용량(㎥)** 을 채웁니다.

- 인식: Tesseract.js 7 (WASM, `kor` 모델). 엔진·데이터가 번들에 들어 있어 **네트워크 없이** 동작하고,
  외부 API 키를 쓰지 않습니다. 사진은 서버로 보내지 않습니다.
- 흐름: 사진 → (회색조·대비 보정) → OCR → `src/bill-parse.js` 가 항목 이름과 값으로 정리 →
  입력칸에 채우고 **'사진에서 읽음' 표시** → 사용자가 틀린 값만 고치면 그대로 저장·재계산.
- 파서는 단위 글자가 깨지거나(`원/MJ` → `원/14」)`) 항목 이름을 한 글자 잘못 읽어도(`기본요금` → `기본요급`)
  값의 범위와 문맥으로 찾아냅니다. 사용량이 없고 열량(MJ)만 있으면 ㎥로 환산합니다.
- 실패·권한 거부·미지원 기기에서는 **안내 문구만 띄우고 수기 입력을 그대로** 씁니다(계산은 막지 않음).
- 로컬 검증: `python3 tools/make-sample-bill.py` 로 샘플 고지서를 만들고 `node tools/check-browser.cjs`
  (puppeteer 필요)로 실제 브라우저에서 인식·레이아웃을 확인합니다.
- 용량: OCR 자원 약 9MB. 처음 사진을 쓸 때만 지연 로딩하므로 계산기 첫 화면에는 영향이 없습니다
  (앱 번들 상한은 압축 해제 기준 100MB).

## 4. 앱인토스 콘솔 연동 · 배포

1. [앱인토스 개발자센터](https://developers-apps-in-toss.toss.im) → 콘솔에서 새 앱을 등록합니다.
   - appName을 **`apps-in-toss.config.ts`의 `appName`(`energy-bill-kr`)과 똑같이** 입력해야 업로드됩니다.
     콘솔은 appName에 `Toss`/`Apps-in-Toss`가 들어간 이름을 거부하므로(2026-12-14 확인) `energy-bill-toss` 대신 `energy-bill-kr`로 등록했습니다. 표시 이름은 `전기·가스 계산기`입니다.
   - 이름을 바꾸려면 `apps-in-toss.config.ts`의 `appName`과 `package.json`의 `name`을 함께 수정하세요.
2. 앱 정보(이름·아이콘·카테고리·설명)를 입력하고 **인앱 광고** 메뉴에서 광고 그룹 ID 2개(전면형/보상형)를 발급받습니다.
3. 번들을 만듭니다.

   ```bash
   npm run build     # → energy-bill-kr.ait
   ```

4. 콘솔 > **출시하기 → 번들 업로드**에 `energy-bill-kr.ait`를 올립니다.
5. 발급되는 **QR 코드**를 토스 앱으로 스캔해 실제 기기에서 확인합니다.
   (딥링크: `intoss-private://energy-bill-kr`. 로컬 개발 서버 테스트는 `intoss://energy-bill-kr`)
6. 테스트를 마치고 **출시 요청**을 보냅니다. CLI 배포를 쓰려면 `npm run deploy` (`ait deploy`).

### 광고 그룹 ID 연결

콘솔 > 인앱 광고에서 발급받은 그룹 ID는 **`src/ads.js`의 기본값과 `.env` 양쪽에 들어 있습니다**(2026-12-14 생성).

| 종류 | 광고 그룹 ID |
| --- | --- |
| 전면형 (`전면형 광고 1차`) | `ait.v2.live.1c851192e30a410c` |
| 리워드 (`리워드 광고 1차`) | `ait.v2.live.7d8fe7fc5a9c4efc` |

```bash
cp .env.example .env   # 아래 두 줄을 넣으면 기본값을 덮어씁니다
# VITE_AIT_INTERSTITIAL_AD_GROUP_ID=발급받은-전면형-ID
# VITE_AIT_REWARDED_AD_GROUP_ID=발급받은-보상형-ID
npm run build
```

`.env`는 `.gitignore`에 있어 저장소에 올라가지 않으므로, 새로 클론해 빌드해도 `src/ads.js`의 기본값으로 같은 그룹 ID가 쓰입니다.
> 2026-12-26부터는 자연 유입 방문자 500명을 모은 미니앱만 광고를 운영할 수 있습니다(콘솔 공지). 그 전까지는 광고 그룹이 있어도 노출이 제한됩니다.

`.env`는 `.gitignore`에 있어 저장소에 올라가지 않습니다. 값이 없으면 SDK 문서의 테스트 ID(`ait-ad-test-*`)가 쓰입니다.

## 5. 광고 연동 위치

| 위치 | 파일 · 함수 | 설명 |
| --- | --- | --- |
| 광고 어댑터 | `src/ads.js` `createAdManager()` | `Ads.loadFullScreenAd` → `Ads.showFullScreenAd` 순서 보장, `isSupported()` 확인, 실패해도 앱 기능 유지 |
| 전면형(Interstitial) | `src/main.js` 탭 전환 핸들러 | 사용자가 탭을 2회 이상 옮긴 뒤, 같은 광고는 **3분 간격**으로만 노출 (`showTabInterstitial` → `showInterstitialIfDue`) |
| 보상형(Rewarded) | `src/main.js` `initAds()` + `#reward-btn` | 광고를 끝까지 본 경우(`userEarnedReward`)에만 **절감 시나리오**를 열어 줍니다. `dismissed`만으로는 지급하지 않습니다 |

### 광고 노출 전 안내 (2026-12-15 출시 검토 반영)

> 반려 사유: "유저가 예상하기 어려운 시점에 광고가 노출돼요. 광고 노출 전에 유저가 인지할 수 있도록 CTA 문구나 UI를 추가해 주세요."

- **탭 바로 아래 상시 안내** (`#ad-notice`): "히터 vs 보일러 등 탭을 2번 이상 옮기면 전면 광고가 표시될 수 있어요. 광고를 닫으면 보던 계산 화면으로 바로 돌아옵니다." — 광고를 쓸 수 있는 환경에서만 표시됩니다.
- **광고 직전 안내 띠** (`#ad-toast`): `ads.willShowInterstitial()` 로 실제 노출 여부를 먼저 확인하고, 열리기 1.2초 전에 "잠시 후 전면 광고가 표시됩니다"를 띄웁니다. 광고가 열리지 않으면 띠도 뜨지 않습니다.
- **보상형 카드**: 버튼 문구(`광고 보고 열기`)와 함께 "버튼을 누르면 보상형 광고가 열려요" 안내 줄(`.reward-hint`)을 상시 표시합니다.

- 광고가 지원되지 않는 환경(브라우저 미리보기, 구버전 토스 앱, `1005` 제한 지면)에서는 **보상형 카드가 숨겨지고**
  계산 기능은 광고 없이 그대로 동작합니다.
- `load → show → (다음 load)` 패턴과 이벤트별 처리는 SDK 가이드(인앱 광고 2.0 ver2)를 따랐습니다.

## 6. 계산 기준과 한계

- 전기: 주택용 저압/고압 누진제(1~3단계) + 슈퍼유저(하계·동계 1,000kWh 초과) + 기후환경요금 + 연료비조정단가
  + 부가가치세 10% + 전력산업기반기금 2.7%. 저압 최소요금 1,000원 반영.
- 가스: ㎥ → MJ 환산(42.681MJ/㎥) 후 지역 단가 적용, 기본요금 + 부가세 10%. 도시가스는 누진제가 없습니다.
- 전열기 비교: 추가 사용량을 현재 누진 구간에 얹어 **늘어나는 전기요금**과, 같은 열량을 보일러(효율 85%)로 냈을 때의
  가스 비용을 비교합니다.
- **참고용**입니다. 복지할인, TV수신료, 관리비 공용 전기·가스, 지역별 연료비조정 차액, 계절별 가스 열량 차이는 반영하지 않습니다.

## 7. 검증 결과

| 항목 | 명령 | 결과 |
| --- | --- | --- |
| 계산 회귀(원본 프로토타입 대조) | `npm test` | 17건 통과 |
| 고지서 파서(실제 OCR 텍스트 고정) | `npm test` | 14건 통과 |
| 사진 인식 실제 동작(헤드리스 Chrome, 샘플 고지서) | `python3 tools/make-sample-bill.py && node tools/check-browser.cjs` | 1.0초에 3개 값 인식 → 도시가스 85,970원(고지서 청구금액과 일치) |
| 좁은 화면 글자 잘림(320·360·390px) | `node tools/check-browser.cjs` | 제목·탭 버튼 모두 1줄, 가로 넘침 없음 |
| 웹 번들 빌드 | `npm run build:web` | `dist/` 생성 (JS 37kB + 지연 로드 OCR 65kB, CSS 9.9kB) |
| 앱인토스 번들 | `npm run build` | `energy-bill-kr.ait` 생성 (4.7MB, OCR 자원 포함) |

기준값 예시(2026년 12월 단가, 저압·동계 350kWh): 전기 **70,640원**, 서울 80㎥ 도시가스 **85,970원**,
전기히터 2kW·하루 4시간 추가 시 전기 **+88,110원** vs 같은 열량 가스 **+25,188원**.

## 8. 개인정보

- 권한은 고지서 사진 기능에만 씁니다: `camera`(Device.openCamera), `photos`(Device.getPhotos).
  위치(`geolocation`)·연락처(`contacts`)·클립보드는 요청하지 않습니다.
- 고지서 사진과 인식 결과는 **기기 안에서만** 처리하고 서버로 보내지 않으며, 저장하지도 않습니다.
  (화면에 보이는 미리보기는 현재 화면 안에만 있습니다.)
- 입력값(사용량·지역 등)은 기기 `localStorage`에만 저장되고 서버로 보내지 않습니다.
- 외부 통신은 **단가표 조회(GitHub raw)와 광고 노출**뿐이며, 이름·연락처·위치를 수집하지 않습니다.
