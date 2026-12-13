/**
 * 고지서 사진 → 글자 인식 (브라우저 안에서만 동작)
 * ------------------------------------------------------------------
 * 도시가스 고지서를 찍거나 앨범에서 고르면, 기기 안에서 글자를 읽어
 * 단가·기본요금·사용량을 뽑아냅니다. 사진과 인식 결과는 서버로 보내지 않습니다.
 *
 * 쓰는 것
 *   - 앱인토스 SDK의 Device.openCamera / Device.getPhotos (토스 앱 안에서 촬영·앨범 선택)
 *   - SDK 가 없는 환경(브라우저 미리보기·구버전)에서는 <input type="file">
 *   - Tesseract.js (WASM OCR). 엔진·한글 데이터는 번들에 들어 있어 네트워크 없이 동작합니다.
 *
 * 모든 실패는 예외 대신 { ok: false, reason } 으로 돌려주고, 화면은 수기 입력을
 * 그대로 유지합니다. (사진 인식이 안 된다고 요금 계산이 막히지 않습니다.)
 */
import { parseBillText } from './bill-parse.js';

/** 번들 안의 OCR 자원 위치 (vite base './' 기준) */
function assetUrl(path) {
  const base = typeof document !== 'undefined' ? document.baseURI : '';
  return new URL(`ocr/${path}`, base).href;
}

const STATUS_MESSAGES = {
  'loading tesseract core': '인식 엔진 준비 중',
  'initializing tesseract': '인식 엔진 준비 중',
  'loading language traineddata': '한글 인식 데이터 불러오는 중',
  'initializing api': '인식 준비 중',
  'recognizing text': '고지서 글자 읽는 중',
};

/** 이 기기에서 사진 인식을 쓸 수 있는지 (Web Worker + WebAssembly) */
export function isOcrSupported() {
  try {
    return typeof Worker !== 'undefined' && typeof WebAssembly === 'object' && typeof document !== 'undefined';
  } catch {
    return false;
  }
}

/** WASM SIMD 지원 여부 — 지원하면 더 빠른 코어를 씁니다. */
function hasSimd() {
  try {
    return WebAssembly.validate(
      new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11]),
    );
  } catch {
    return false;
  }
}

/* ------------------------------------------------------------------ */
/* 사진 가져오기                                                       */
/* ------------------------------------------------------------------ */

function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('파일을 읽지 못했어요'));
    reader.readAsDataURL(file);
  });
}

/** SDK 없이 브라우저에서 쓸 때: 파일 선택창(카메라 모드면 촬영) */
function pickWithFileInput(mode) {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    if (mode === 'camera') input.setAttribute('capture', 'environment');
    input.style.display = 'none';
    document.body.appendChild(input);
    input.addEventListener('change', async () => {
      const file = input.files && input.files[0];
      input.remove();
      if (!file) return resolve({ ok: false, reason: 'canceled' });
      try {
        resolve({ ok: true, dataUrl: await fileToDataUrl(file) });
      } catch {
        resolve({ ok: false, reason: 'read-failed' });
      }
    });
    input.addEventListener('cancel', () => {
      input.remove();
      resolve({ ok: false, reason: 'canceled' });
    });
    input.click();
  });
}

/**
 * 사진 한 장을 가져옵니다.
 * @param {'camera'|'album'} mode
 * @returns {Promise<{ok:boolean, dataUrl?:string, reason?:string}>}
 */
export async function pickBillPhoto(mode) {
  if (!isOcrSupported()) return { ok: false, reason: 'unsupported' };

  let sdk = null;
  try {
    sdk = await import('@apps-in-toss/web-framework');
  } catch {
    sdk = null;
  }

  const permissionReason = (error) => {
    const code = error && error.code;
    if (code === 'CANCELED') return 'canceled';
    if (code === 'PERMISSION_DENIED' || code === 'OS_PERMISSION_DENIED' || code === 'NOT_ALLOWED') return 'permission';
    return 'failed';
  };

  try {
    if (mode === 'camera' && sdk?.Device?.openCamera) {
      const image = await sdk.Device.openCamera({ base64: true, maxWidth: 1600 });
      const dataUrl = image?.dataUri?.startsWith('data:') ? image.dataUri : `data:image/jpeg;base64,${image?.dataUri || ''}`;
      if (!image?.dataUri) return { ok: false, reason: 'failed' };
      return { ok: true, dataUrl };
    }
    if (mode === 'album' && sdk?.Device?.getPhotos) {
      const images = await sdk.Device.getPhotos({ base64: true, maxCount: 1, maxWidth: 1600 });
      const image = images && images[0];
      if (!image?.dataUri) return { ok: false, reason: 'canceled' };
      const dataUrl = image.dataUri.startsWith('data:') ? image.dataUri : `data:image/jpeg;base64,${image.dataUri}`;
      return { ok: true, dataUrl };
    }
  } catch (error) {
    const reason = permissionReason(error);
    if (reason !== 'canceled') {
      // 권한이 거부되면 SDK 대신 웹 표준 파일 선택으로 한 번 더 시도합니다.
      const fallback = await pickWithFileInput(mode);
      return fallback;
    }
    return { ok: false, reason };
  }

  return pickWithFileInput(mode);
}

/* ------------------------------------------------------------------ */
/* 사진 다듬기 — OCR 이 잘 읽도록 회색조·대비 조정                      */
/* ------------------------------------------------------------------ */

function loadImageElement(dataUrl) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('사진을 열지 못했어요'));
    img.src = dataUrl;
  });
}

export async function prepareCanvas(dataUrl, maxWidth = 1600) {
  const img = await loadImageElement(dataUrl);
  const width = img.naturalWidth || img.width;
  const height = img.naturalHeight || img.height;
  if (!width || !height) throw new Error('사진 크기를 알 수 없어요');

  // 너무 작은 사진은 키우고, 큰 사진은 줄여서 글자가 또렷한 크기로 맞춥니다.
  const scale = Math.min(2, Math.max(0.3, maxWidth / width));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('사진을 처리할 수 없어요');
  try {
    ctx.filter = 'grayscale(1) contrast(1.4) brightness(1.05)';
  } catch {
    /* filter 미지원 브라우저는 원본 그대로 */
  }
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas;
}

/* ------------------------------------------------------------------ */
/* 인식                                                                */
/* ------------------------------------------------------------------ */

let workerPromise = null;

async function createOcrWorker(onProgress) {
  const Tesseract = await import('tesseract.js');
  const worker = await Tesseract.createWorker('kor', Tesseract.OEM.LSTM_ONLY, {
    workerPath: assetUrl('worker.min.js'),
    workerBlobURL: false,
    corePath: assetUrl(`core/tesseract-core-${hasSimd() ? 'simd-' : ''}lstm.wasm.js`),
    langPath: assetUrl('').replace(/\/$/, ''),
    gzip: true,
    logger: (message) => {
      if (!onProgress) return;
      const label = STATUS_MESSAGES[message?.status];
      if (label) onProgress({ label, progress: Number(message.progress) || 0 });
    },
  });
  return worker;
}

async function getWorker(onProgress) {
  if (!workerPromise) {
    workerPromise = createOcrWorker(onProgress).catch((error) => {
      workerPromise = null;
      throw error;
    });
  }
  return workerPromise;
}

/** 인식이 끝나면 워커를 정리해 메모리를 돌려줍니다. */
export async function releaseOcrWorker() {
  const pending = workerPromise;
  workerPromise = null;
  if (!pending) return;
  try {
    const worker = await pending;
    await worker.terminate();
  } catch {
    /* 이미 정리된 경우 무시 */
  }
}

/**
 * 고지서 사진 한 장을 읽어 값으로 정리합니다.
 * @param {string} dataUrl 사진(base64)
 * @param {{onProgress?: (p:{label:string, progress:number}) => void, heatContentMjPerM3?: number}} [options]
 * @returns {Promise<{ok:boolean, reason?:string, fields?:object, text?:string, confidence?:number}>}
 */
export async function readBillPhoto(dataUrl, options = {}) {
  if (!isOcrSupported()) return { ok: false, reason: 'unsupported' };
  const { onProgress, heatContentMjPerM3 } = options;

  let worker = null;
  try {
    const canvas = await prepareCanvas(dataUrl);
    worker = await getWorker(onProgress);
    const { data } = await worker.recognize(canvas);
    const parsed = parseBillText(data?.text || '', { heatContentMjPerM3 });
    const found = Object.keys(parsed.fields).length;
    return {
      ok: found > 0,
      reason: found > 0 ? undefined : 'not-found',
      fields: parsed.fields,
      text: parsed.text,
      confidence: data?.confidence,
    };
  } catch (error) {
    return { ok: false, reason: 'error', error: error instanceof Error ? error.message : String(error) };
  } finally {
    // 워커는 한 번 쓰고 정리합니다 (WASM 메모리를 붙잡고 있지 않도록).
    await releaseOcrWorker();
    worker = null;
  }
}
