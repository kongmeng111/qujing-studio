import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { mkdir, readFile, stat } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium } from 'playwright';
import { fixtureToken, startFixture } from './fixture.mjs';

const [, , executable, workspace, mode] = process.argv;
if (!executable || !workspace) throw new Error('Usage: npm run test:desktop -- <installed-exe> <temporary-run-directory> [resume|recover|window]');
const work = resolve(workspace);
const profile = join(work, 'profile');
await mkdir(profile, { recursive: true });
const configPath = join(profile, 'image-service.bin');
const camera = resolve('public/assets/camera.webp');
let service;
let child;
let browser;
let debugAddress;
const errors = [];

async function until(check, timeout = 15_000) {
  const end = Date.now() + timeout;
  do {
    const result = await check().catch(() => undefined);
    if (result) return result;
    await delay(160);
  } while (Date.now() < end);
  throw new Error('Timed out waiting for the application.');
}

async function open() {
  const probe = createServer().listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const debugPort = probe.address().port;
  await new Promise(resolve => probe.close(resolve));
  child = spawn(resolve(executable), [
    `--user-data-dir=${profile}`, `--remote-debugging-port=${debugPort}`,
  ], { cwd: work, stdio: 'ignore', windowsHide: true });
  child.on('error', error => errors.push(error.message));
  debugAddress = `http://127.0.0.1:${debugPort}`;
  await until(async () => (await fetch(`${debugAddress}/json/version`, { signal: AbortSignal.timeout(1000) })).ok);
  return connect();
}

async function connect() {
  browser = await chromium.connectOverCDP(debugAddress);
  const page = await until(async () => browser.contexts()[0]?.pages().find(page => page.url() === 'qujing://studio/'));
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') console.log('renderer console:', message.text()); });
  await page.locator('#export-png:not([disabled])').waitFor();
  return page;
}

async function close() {
  const exit = once(child, 'exit');
  await windowAction('Close');
  await until(async () => child.exitCode !== null || child.signalCode !== null, 10_000);
  assert.equal((await exit)[0], 0);
  await browser.close().catch(() => {});
}

async function windowAction(action) {
  const command = spawn('pwsh.exe', [
    '-NoProfile', '-File', resolve('tests/app-window.ps1'), '-AppProcess', String(child.pid), '-Action', action,
  ], { stdio: ['ignore', 'inherit', 'inherit'], windowsHide: true });
  assert.equal((await once(command, 'exit'))[0], 0, `native window action ${action}`);
}

async function verifyWindowState(page) {
  await windowAction('Resize');
  const resized = await until(async () => {
    const size = await page.evaluate(() => ({ width: window.outerWidth, height: window.outerHeight }));
    return Math.abs(size.width - 1050) <= 2 && Math.abs(size.height - 740) <= 2 && size;
  }).catch(async error => {
    console.log('Window size after resize:', await page.evaluate(() => [window.outerWidth, window.outerHeight]));
    throw error;
  });
  await close();
  const state = JSON.parse(await readFile(join(profile, 'window.json'), 'utf8'));
  assert.ok(Math.abs(state.width - resized.width) <= 2, JSON.stringify({ state, resized }));
  assert.ok(Math.abs(state.height - resized.height) <= 2, JSON.stringify({ state, resized }));
  page = await open();
  const reopened = await page.evaluate(() => ({
    width: window.outerWidth, height: window.outerHeight, x: window.screenX, y: window.screenY,
  }));
  // Chromium and the Windows native frame round fractional DPI coordinates independently.
  for (const property of ['width', 'height', 'x', 'y']) {
    assert.ok(Math.abs(reopened[property] - state[property]) <= 6, JSON.stringify({ property, state, reopened }));
  }
  return page;
}

async function expectText(page, selector, pattern) {
  const locator = page.locator(selector);
  try {
    await until(async () => pattern.test(await locator.textContent({ timeout: 1000 })));
  } catch {
    assert.match(await locator.textContent({ timeout: 1000 }) ?? '', pattern, selector);
  }
}

async function saveNative(page, selector, filename) {
  const destination = join(work, filename);
  const automation = spawn('pwsh.exe', [
    '-NoProfile', '-File', resolve('tests/save-dialog.ps1'), '-AppProcess', String(child.pid), '-Destination', destination,
  ], { stdio: ['ignore', 'inherit', 'inherit'], windowsHide: true });
  const finished = once(automation, 'exit');
  await page.locator(selector).click();
  assert.equal((await finished)[0], 0, `native save dialog automation, app status: ${await page.locator('#toast').textContent()}`);
  await until(async () => (await stat(destination)).size > 0);
  return readFile(destination);
}

try {
  let page = await open();
  const $ = selector => page.locator(selector);
  if (mode === 'resume') {
    assert.equal(await $('#welcome-dialog').isVisible(), false);
    await $('#api-settings').click();
    assert.match(await $('input[name=endpoint]').inputValue(), /^http:\/\/127\.0\.0\.1:/);
    assert.equal(await $('input[name=token]').inputValue(), '');
    assert.equal(await $('#remove-token-row').isVisible(), true);
    console.log('PASS reinstall restores encrypted service settings without showing the key');
    await close();
  } else if (mode === 'window') {
    page = await verifyWindowState(page);
    console.log('PASS native resize, close and restore of window geometry');
    await close();
  } else if (mode === 'recover') {
    const diagnostics = join(profile, 'diagnostics.log');
    const prior = await readFile(diagnostics, 'utf8').catch(() => '');
    const renderer = await page.context().newCDPSession(page);
    void renderer.send('Page.crash').catch(() => {});
    await until(async () => (await readFile(diagnostics, 'utf8')).slice(prior.length).includes('renderer-terminated'));
    await browser.close().catch(() => {});
    page = await connect();
    await $('#api-settings').click();
    assert.match(await $('input[name=endpoint]').inputValue(), /^http:\/\/127\.0\.0\.1:/);
    assert.equal(await $('#remove-token-row').isVisible(), true);
    assert.ok(child.exitCode === null && child.signalCode === null);
    console.log('PASS packaged renderer crash reloads the workspace and restores settings in the same app process');
    await close();
  } else {
    await $('#welcome-dialog[open]').waitFor();
    assert.equal(await page.evaluate(() => typeof window.require), 'undefined');
    assert.equal(await page.evaluate(() => typeof window.qujing.generate), 'function');
    service = await startFixture();
    await $('#welcome-configure').click();
    await $('input[name=endpoint]').fill(service.endpoint);
    await $('input[name=token]').fill(fixtureToken);
    await $('#test-connection').click();
    await expectText(page, '#api-message', /HTTP 405/);
    assert.equal(service.calls.length, 0);
    await $('#api-form [type=submit]').click();
    await $('#api-dialog').waitFor({ state: 'hidden' });
    assert.equal((await readFile(configPath)).includes(fixtureToken), false);
    console.log('PASS packaged first run, safe file and no-charge reachability probe');

    await $('#file').setInputFiles(camera);
    await expectText(page, '#source-name', /camera.webp/);
    const pngSize = await page.evaluate(async () => {
      const bitmap = await createImageBitmap(await (await fetch('/assets/camera.webp')).blob());
      return [bitmap.width, bitmap.height];
    });
    assert.ok(pngSize.every(size => size > 100));

    const model = await page.evaluate(async () => {
      const bitmap = await createImageBitmap(await (await fetch('/assets/camera.webp')).blob());
      const width = 320, height = Math.round(bitmap.height / bitmap.width * width);
      const canvas = new OffscreenCanvas(width, height);
      const context = canvas.getContext('2d');
      context.drawImage(bitmap, 0, 0, width, height);
      const pixels = context.getImageData(0, 0, width, height).data;
      const inside = new Uint8Array(width * height);
      for (let i = 0; i < inside.length; i++) inside[i] = pixels[i * 4 + 3] > 64 ? 1 : 0;
      const worker = new Worker('/segment.mjs', { type: 'module' });
      return new Promise(resolve => {
        const finish = value => { clearTimeout(timer); worker.terminate(); resolve(value); };
        const timer = setTimeout(() => finish({ error: 'SlimSAM timeout' }), 85_000);
        worker.onmessage = ({ data }) => {
          if (data.error) finish({ error: data.error });
          if (data.alpha) finish({ pixels: data.alpha.filter(value => value > 0).length });
        };
        worker.onerror = event => finish({ error: event.message || 'worker runtime error' });
        worker.postMessage({ pixels, width, height, inside, useModel: true });
      });
    });
    assert.ok(model.pixels > 100, JSON.stringify(model));
    console.log(`PASS actual packaged SlimSAM q8 offline inference (${model.pixels} mask pixels)`);

    await $('#use-as-is').click();
    await $('#finish-refine').click();
    await $('#yaw-number').fill('45');
    const png = await saveNative(page, '#export-png', 'exported.png');
    assert.equal(png.subarray(1, 4).toString(), 'PNG');
    const recipe = JSON.parse(await saveNative(page, '#export-json', 'recipe.json'));
    assert.equal(recipe.camera.degrees.yaw, 45);
    assert.match(recipe.reference.image.data_url, /^data:image\/png;base64,/);
    console.log('PASS file import, view angle, native PNG and JSON save dialogs');

    await $('#generate').click();
    await $('#result img').waitFor();
    assert.equal(service.calls[0].authorization, `Bearer ${fixtureToken}`);
    assert.equal(service.calls[0].payload.camera.degrees.yaw, 45);
    assert.match(service.calls[0].payload.reference.image.data_url, /^data:image\/png;base64,/);
    await $('#copy-result').click();
    await expectText(page, '#result-message', /已复制/);
    assert.equal((await saveNative(page, '#save-result', 'generated.webp')).subarray(8, 12).toString(), 'WEBP');
    await $('#result-dialog [data-close]').click();
    service.setMode('url');
    await $('#generate').click();
    await $('#result img').waitFor();
    await $('#result-dialog [data-close]').click();
    service.setMode('delayed');
    const callCount = service.calls.length;
    await $('#generate').click();
    await until(async () => service.calls.length > callCount);
    await $('#cancel-generation').click();
    await expectText(page, '#result', /已停止等待/);
    await $('#result-dialog [data-close]').click();
    console.log('PASS authorized redirect-free image transport, returned image URL, clipboard, save and cancellation with fixture');

    const port = service.port;
    await service.close();
    service = undefined;
    await $('#generate').click();
    await expectText(page, '#result', /无法连接/);
    service = await startFixture(port);
    await $('#retry-generation').click();
    await $('#result img').waitFor();
    await $('#result-dialog [data-close]').click();
    console.log('PASS unavailable upstream and explicit retry after service recovery');

    page = await verifyWindowState(page);
    assert.equal(await $('#welcome-dialog').isVisible(), false);
    await $('#generate').click();
    await $('#result img').waitFor();
    assert.equal(service.calls.at(-1).authorization, `Bearer ${fixtureToken}`);
    await $('#result-dialog [data-close]').click();
    console.log('PASS close, resume, window geometry and encrypted settings used after restart');
    await close();
  }
  assert.deepEqual(errors, []);
} finally {
  if (child && child.exitCode === null && child.signalCode === null) child.kill();
  await browser?.close().catch(() => {});
  await service?.close();
}
