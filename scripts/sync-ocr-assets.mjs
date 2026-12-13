/**
 * OCR 자원 동기화
 * ------------------------------------------------------------------
 * 고지서 사진 인식에 쓰는 파일을 node_modules 와 미리 받아 둔 한글 데이터에서
 * `public/ocr/` 로 복사합니다. (vite 가 public/ 을 그대로 dist/ 로 복사합니다)
 *
 *   public/ocr/worker.min.js                        tesseract.js 워커
 *   public/ocr/core/tesseract-core-*-lstm.wasm.js   WASM 엔진 (SIMD / 일반)
 *   public/ocr/kor.traineddata.gz                   한글 인식 데이터 (저장소에 포함)
 *
 * 용량: 약 9MB (앱 번들 상한 100MB 안). OCR 을 처음 쓸 때만 내려받으므로
 * 계산기 화면의 첫 로딩에는 영향이 없습니다.
 */
import { copyFile, mkdir, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = resolve(root, 'public/ocr');
const coreDir = resolve(outDir, 'core');

const copies = [
  ['node_modules/tesseract.js/dist/worker.min.js', 'worker.min.js'],
  ['node_modules/tesseract.js-core/tesseract-core-simd-lstm.wasm.js', 'core/tesseract-core-simd-lstm.wasm.js'],
  ['node_modules/tesseract.js-core/tesseract-core-lstm.wasm.js', 'core/tesseract-core-lstm.wasm.js'],
];

const sizeOf = async (path) => (existsSync(path) ? (await stat(path)).size : 0);

async function main() {
  await mkdir(coreDir, { recursive: true });

  for (const [from, to] of copies) {
    const src = resolve(root, from);
    if (!existsSync(src)) {
      console.error(`✗ OCR 자원을 찾지 못했습니다: ${from}\n  먼저 npm install 을 실행해 주세요.`);
      process.exit(1);
    }
    await copyFile(src, resolve(outDir, to));
  }

  const lang = resolve(outDir, 'kor.traineddata.gz');
  if (!existsSync(lang)) {
    console.error(
      '✗ public/ocr/kor.traineddata.gz 가 없습니다.\n' +
        '  https://cdn.jsdelivr.net/npm/@tesseract.js-data/kor@1.0.0/4.0.0_best_int/kor.traineddata.gz 를 받아 넣어 주세요.',
    );
    process.exit(1);
  }

  let total = 0;
  for (const [, to] of copies) total += await sizeOf(resolve(outDir, to));
  total += await sizeOf(lang);
  console.log(`✓ OCR 자원 준비 완료 (${(total / 1024 / 1024).toFixed(1)}MB)`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
