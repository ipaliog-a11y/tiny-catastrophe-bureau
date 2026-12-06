import { spawn } from 'node:child_process';
import { chromium } from 'playwright';

const PORT = 4173;
const BASE = `http://127.0.0.1:${PORT}`;

const phrases = ['toward the window', 'toward the lamp', 'toward you', 'toward the cabinet'];

function startPreview() {
  const child = spawn('npx', ['vite', 'preview', '--host', '127.0.0.1', '--port', String(PORT), '--strictPort'], {
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let log = '';
  child.stdout.on('data', (chunk) => {
    log += chunk.toString();
  });
  child.stderr.on('data', (chunk) => {
    log += chunk.toString();
  });
  return { child, get log() { return log; } };
}

async function waitForServer() {
  for (let i = 0; i < 40; i += 1) {
    try {
      const response = await fetch(BASE);
      if (response.ok) return;
    } catch {
      /* not up yet */
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error('preview server did not start');
}

async function face(page, dir) {
  for (let i = 0; i < 4; i += 1) {
    const text = await page.locator('#facing').innerText();
    if (text.includes(phrases[dir])) return;
    await page.getByRole('button', { name: 'Rotate' }).click();
  }
  throw new Error(`could not face ${phrases[dir]}`);
}

async function finishChain(page) {
  const result = page.locator('#result');
  await page.waitForFunction(() => {
    const skipButton = document.getElementById('skip');
    const resultPanel = document.getElementById('result');
    return Boolean(skipButton && !skipButton.hidden) || Boolean(resultPanel && !resultPanel.hidden);
  });
  await page.evaluate(() => {
    const resultPanel = document.getElementById('result');
    if (resultPanel && !resultPanel.hidden) return;
    const skipButton = document.getElementById('skip');
    if (skipButton && !skipButton.hidden) skipButton.click();
  });
  await result.waitFor();
}

async function put(page, kind, x, y, dir) {
  await page.locator(`button[data-kind="${kind}"]`).click();
  await face(page, dir);
  const point = await page.evaluate(([cx, cy]) => window.__tcb.project(cx, cy), [x, y]);
  if (!point) throw new Error(`no projection for ${x},${y}`);
  await page.mouse.click(point.x, point.y);
}

const preview = startPreview();
let failed = false;
try {
  await waitForServer();
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const errors = [];
  page.on('pageerror', (error) => errors.push(String(error)));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });

  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.getByRole('heading', { name: 'The Tiny Catastrophe Bureau' }).waitFor();
  await page.getByRole('button', { name: /Case 12-B/ }).click();
  await page.getByRole('heading', { name: 'The Blotter Incident' }).waitFor();
  await page.getByRole('button', { name: 'To the desk' }).click();
  await page.locator('#tut-skip').click();

  const before = await page.evaluate(() => window.__tcb.state());
  await page.locator('#motion').click();
  await page.locator('#mute').click();
  const toggled = await page.evaluate(() => window.__tcb.state());
  if (toggled.reduced === before.reduced || toggled.muted === before.muted) {
    throw new Error(`toggles failed ${JSON.stringify({ before, toggled })}`);
  }
  await page.locator('#motion').click();
  await page.locator('#mute').click();

  await put(page, 'domino', 1, 3, 1);
  await put(page, 'domino', 2, 3, 1);
  await put(page, 'domino', 3, 3, 0);
  await put(page, 'domino', 3, 2, 0);
  await put(page, 'domino', 3, 1, 1);
  await put(page, 'carbon', 4, 1, 0);
  await put(page, 'domino', 5, 1, 1);

  const placed = await page.evaluate(() => window.__tcb.state().placements.length);
  if (placed !== 7) throw new Error(`expected 7 pieces on the blotter, saw ${placed}`);

  await page.getByRole('button', { name: 'Preview' }).click();
  await finishChain(page);
  const previewKicker = await page.locator('#result-kicker').innerText();
  if (!previewKicker.toLowerCase().includes('preview')) {
    throw new Error(`preview did not stay unfiled: ${previewKicker}`);
  }

  await page.getByRole('button', { name: 'File this' }).click();
  await finishChain(page);
  await page.getByRole('heading', { name: 'Filed in triplicate' }).waitFor();
  const filed = await page.evaluate(() => window.__tcb.state());
  if (filed.status !== 'success' || filed.stars !== 3 || filed.score !== 141) {
    throw new Error(`unexpected filing ${JSON.stringify(filed)}`);
  }

  await page.getByRole('button', { name: 'Try again' }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('button[data-kind="domino"]').waitFor();
  const mobileBox = await page.locator('#file').boundingBox();
  if (!mobileBox || mobileBox.y < 0 || mobileBox.width < 44 || mobileBox.height < 40) {
    throw new Error(`file control is too small on a phone ${JSON.stringify(mobileBox)}`);
  }
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.getByRole('button', { name: 'File it' }).click();
  await finishChain(page);
  const again = await page.evaluate(() => window.__tcb.state());
  if (again.score !== filed.score || again.stars !== filed.stars || again.status !== 'success') {
    throw new Error(`retry diverged ${JSON.stringify(again)}`);
  }

  await page.locator('#result').getByRole('button', { name: 'Cases' }).click();
  await page.getByRole('button', { name: /Case 44/ }).click();
  await page.getByRole('button', { name: 'To the desk' }).click();
  await put(page, 'domino', 1, 2, 1);
  await put(page, 'domino', 2, 2, 1);
  await page.getByRole('button', { name: 'File it' }).click();
  await finishChain(page);
  await page.getByRole('heading', { name: 'Case rejected' }).waitFor();
  const rejected = await page.evaluate(() => window.__tcb.state());
  if (rejected.failReason !== 'unsafe' || rejected.stars !== 0) {
    throw new Error(`folder should reject the case ${JSON.stringify(rejected)}`);
  }

  if (errors.length) throw new Error(`page errors:\n${errors.join('\n')}`);
  console.log('browser flow ok', { score: filed.score, stars: filed.stars, retry: again.score });
} catch (error) {
  failed = true;
  console.error(error);
  console.error(preview.log);
} finally {
  preview.child.kill('SIGTERM');
}

process.exit(failed ? 1 : 0);
