/**
 * 로컬 검증: 빌드된 dist/ 를 헤드리스 Chrome 으로 열어
 *  1) 360·390px 폭에서 제목·탭 버튼이 한 줄로 나오는지 (넘침·줄 수 측정)
 *  2) 도시가스 탭에서 고지서 사진을 넣으면 단가·기본요금·사용량이 채워지는지
 * 를 확인합니다. (임시 서버는 스크립트가 직접 띄우고 닫습니다)
 */
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const puppeteer = require('puppeteer');

const path0 = require('node:path');
const REPO = path0.resolve(__dirname, '..');
const ROOT = path0.join(REPO, 'dist');
const IMG = path0.join(REPO, 'testdata/bill-sample.jpg');
const SHOTS = path0.join(REPO, 'testdata/shots');
fs.mkdirSync(SHOTS, { recursive: true });

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.gz': 'application/gzip', '.wasm': 'application/wasm' };

const server = http.createServer((req, res) => {
  const url = decodeURIComponent(req.url.split('?')[0]);
  let file = path.join(ROOT, url === '/' ? 'index.html' : url);
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    res.writeHead(404); res.end('not found'); return;
  }
  res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});

const measure = () => {
  const rect = (el) => el.getBoundingClientRect();
  // 텍스트 줄 수: Range 로 실제 글자 영역을 세어 봅니다(패딩 제외).
  const lineCount = (el) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    const tops = new Set([...range.getClientRects()].map((r) => Math.round(r.top)));
    return tops.size || 1;
  };
  const tabs = [...document.querySelectorAll('.tab-btn')];
  return {
    viewport: window.innerWidth,
    docScrollWidth: document.documentElement.scrollWidth,
    title: { text: document.querySelector('.title').textContent, lines: lineCount(document.querySelector('.title')), overflow: document.querySelector('.title').scrollWidth > document.querySelector('.title').clientWidth + 1 },
    summaryTotal: { text: document.querySelector('.summary-total').textContent, lines: lineCount(document.querySelector('.summary-total')), overflow: document.querySelector('.summary-total').scrollWidth > document.querySelector('.summary-total').clientWidth + 1 },
    tabs: tabs.map((b) => ({ text: b.textContent.trim(), lines: lineCount(b), overflow: b.scrollWidth > b.clientWidth + 1, fontSize: getComputedStyle(b).fontSize })),
  };
};

(async () => {
  await new Promise((r) => server.listen(4173, r));
  const browser = await puppeteer.launch({ headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'] });

  for (const width of [320, 360, 390]) {
    const page = await browser.newPage();
    await page.setViewport({ width, height: 780, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    await page.goto('http://localhost:4173/', { waitUntil: 'networkidle0' });
    const m = await page.evaluate(measure);
    console.log(`\n[${width}px] ${JSON.stringify(m, null, 1)}`);
    await page.screenshot({ path: `${SHOTS}/home-${width}.png` });
    await page.close();
  }

  // 도시가스 탭 → 고지서 사진 인식
  const page = await browser.newPage();
  const logs = [];
  page.on('console', (msg) => logs.push(`console: ${msg.type()}: ${msg.text()}`));
  page.on('pageerror', (err) => logs.push(`pageerror: ${err.message}`));
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await page.goto('http://localhost:4173/', { waitUntil: 'networkidle0' });
  await page.screenshot({ path: `${SHOTS}/01-home.png` });

  await page.click('[data-tab="gas"]');
  await new Promise((r) => setTimeout(r, 400));
  await page.screenshot({ path: `${SHOTS}/02-gas.png` });

  const chooser = page.waitForFileChooser({ timeout: 15000 }).catch(() => null);
  await page.click('#ocr-album');
  const fileChooser = await chooser;
  if (!fileChooser) {
    logs.push('FILE CHOOSER 없음 — input[type=file] 확인 필요');
  } else {
    await fileChooser.accept([IMG]);
  }

  const started = Date.now();
  let filled = null;
  for (let i = 0; i < 120; i += 1) {
    await new Promise((r) => setTimeout(r, 1000));
    filled = await page.evaluate(() => {
      const box = document.getElementById('ocr-result');
      return {
        hidden: box.hidden,
        text: box.innerText,
        result: document.getElementById('ocr-result').className,
        unit: document.getElementById('gas-unit').value,
        base: document.getElementById('gas-base').value,
        m3: document.getElementById('gas-m3').value,
        progress: document.getElementById('ocr-progress').hidden ? null : document.getElementById('ocr-progress-text').textContent,
        sumGas: document.getElementById('sum-gas').textContent,
      };
    });
    if (filled.progress) logs.push(`progress(${i + 1}s): ${filled.progress}`);
    if (!filled.hidden && filled.text) break;
  }
  console.log('\n결과', JSON.stringify(filled, null, 1), `(${((Date.now() - started) / 1000).toFixed(1)}s)`);
  await page.screenshot({ path: `${SHOTS}/03-ocr-result.png`, fullPage: true });
  console.log('\n로그:\n' + logs.slice(-25).join('\n'));

  await browser.close();
  server.close();
})().catch((e) => {
  console.error(e);
  server.close();
  process.exit(1);
});
