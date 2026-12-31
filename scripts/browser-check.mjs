import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { preview } from 'vite';
import JSZip from 'jszip';

const server = await preview({ preview: { host: '127.0.0.1', port: 0, strictPort: true } });
const url = `http://127.0.0.1:${server.httpServer.address().port}/`;
let browser;
try {
  browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH || undefined });
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const pageErrors = [];
  const localhostRequests = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  page.on('request', request => { if (request.url().includes(':11434')) localhostRequests.push(request.url()); });
  await page.route('https://huggingface.co/**', route => route.abort());
  await page.goto(url);

  const slides = new JSZip();
  slides.file('ppt/slides/slide1.xml', '<p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:p><a:r><a:t>Plant growth research</a:t></a:r></a:p></p:sld>');
  await page.locator('#file-input').setInputFiles({ name: 'research.pptx', mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', buffer: await slides.generateAsync({ type: 'nodebuffer' }) });
  await page.waitForFunction(() => document.querySelector('#original').value.includes('Plant growth research'));

  const draft = 'The plant growth research  examines teh evidence [1]. DOI 10.1038/nphys1170.';
  await page.locator('#paste-text').fill(draft);
  await page.locator('#paste').click();
  assert.equal(await page.locator('#original').inputValue(), draft);
  assert.equal(await page.locator('#process').isDisabled(), true);
  for (let index = 0; index < 3; index++) {
    assert.ok((await page.locator('#question').textContent()).trim());
    await page.locator('#answer').fill('I explain the evidence in a precise sentence and then describe its implications for the reader.');
    await page.locator('#next-answer').click();
  }
  assert.equal(await page.locator('#process').isEnabled(), true);
  await page.locator('#process').click();
  await page.waitForFunction(() => document.querySelector('#output').value.includes('examines the evidence'));
  assert.match(await page.locator('#output').inputValue(), /\[1\].*10\.1038\/nphys1170/);
  assert.match(await page.locator('#result-warnings').textContent(), /proofreading/i);
  assert.deepEqual(localhostRequests, []);

  await page.locator('#reference-input').setInputFiles({ name: 'reference.txt', mimeType: 'text/plain', buffer: Buffer.from('Plant growth research examines evidence and light conditions.') });
  await page.waitForFunction(() => document.querySelector('#reference-list').textContent.includes('reference.txt'));
  await page.locator('.reference-review > summary').click();
  await page.waitForFunction(() => document.querySelector('#reference-review').textContent.includes('reference.txt'));
  assert.match(await page.locator('#reference-review').textContent(), /10\.1038\/nphys1170/);

  await page.locator('#export-format').selectOption('docx');
  const download = page.waitForEvent('download');
  await page.locator('#export-original').click();
  assert.match((await download).suggestedFilename(), /\.docx$/);
  await page.setViewportSize({ width: 390, height: 844 });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  assert.deepEqual(pageErrors, []);
  console.log('Browser import, interview, preservation fallback, evidence review, export and mobile layout passed.');
} finally {
  await browser?.close();
  await new Promise(resolve => server.httpServer.close(resolve));
}
