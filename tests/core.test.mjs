import assert from 'node:assert/strict';
import { once } from 'node:events';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import test from 'node:test';
import { checkSettings, generateImage, testConnection } from '../shared/image-service.mjs';
import { resultImageUrl } from '../public/image-result.mjs';
import { cameraPose, mapTemplate } from '../public/recipe.mjs';
import { fixtureToken, startFixture } from './fixture.mjs';

test('settings validation, image URL parsing and recipe templates', () => {
  assert.throws(() => checkSettings({ endpoint: 'http://example.com' }, true), /HTTPS/);
  assert.throws(() => checkSettings({ endpoint: 'https://name:password@example.com' }), /登录信息/);
  assert.throws(() => checkSettings({ endpoint: 'https://example.com', template: '[]' }), /JSON/);
  assert.equal(checkSettings({ endpoint: 'http://127.0.0.1:8000/generate' }, true).token, '');
  assert.equal(resultImageUrl({ data: [{ url: '/photo.webp' }] }, 'https://example.com/api'), 'https://example.com/photo.webp');
  assert.equal(resultImageUrl({ data: [{ url: 'file:///photo.webp' }] }, 'https://example.com/api'), null);
  assert.deepEqual(cameraPose({ yaw: 90, pitch: 0 }).position_xyz, [1, 0, 0]);
  const recipe = { prompt: 'test', output: { width_px: 1024 }, reference: { image: {} } };
  assert.deepEqual(mapTemplate({ header: ['$prompt', '$width'], original: '$recipe' }, recipe), { header: ['test', 1024], original: recipe });
});

test('real HTTP transport, images, task status, rejection and cancellation', async () => {
  const service = await startFixture();
  try {
    const request = { endpoint: service.endpoint, token: fixtureToken, payload: { reference: 'test' }, resolveImage: true };
    assert.deepEqual(await testConnection(service.endpoint), { status: 405 });
    assert.equal(service.calls.length, 0);
    assert.equal((await generateImage(request)).mime, 'image/webp');
    assert.equal(service.calls[0].authorization, `Bearer ${fixtureToken}`);
    service.setMode('url');
    assert.equal((await generateImage(request)).mime, 'image/webp');
    service.setMode('json');
    assert.deepEqual((await generateImage(request)).data, { id: 'queued-test', status: 'queued', diagnostic: '[已隐藏]' });
    service.setMode('reject');
    await assert.rejects(generateImage(request), error => error.message.includes('401') && !error.message.includes(fixtureToken));
    service.setMode('delayed');
    const controller = new AbortController();
    const pending = generateImage({ ...request, signal: controller.signal });
    controller.abort();
    await assert.rejects(pending, /已停止等待/);
  } finally { await service.close(); }
});

test('Web entry serves assets and forwards valid same-origin requests', async () => {
  const probe = createServer().listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const port = probe.address().port;
  await new Promise(resolve => probe.close(resolve));
  const web = spawn(process.execPath, ['server.mjs'], {
    env: { ...process.env, ANGLE_STUDIO_PORT: String(port) }, stdio: ['ignore', 'pipe', 'inherit'],
  });
  const service = await startFixture();
  try {
    await Promise.race([
      once(web.stdout, 'data'),
      once(web, 'exit').then(() => { throw new Error('Web process exited before startup'); }),
    ]);
    const origin = `http://127.0.0.1:${port}`;
    for (const asset of ['/', '/app.mjs', '/desktop-ui.mjs', '/image-result.mjs', '/assets/camera.webp']) {
      assert.equal((await fetch(origin + asset)).status, 200);
    }
    assert.equal((await fetch(`${origin}/nonexistent`)).status, 404);
    const body = JSON.stringify({ endpoint: service.endpoint, token: fixtureToken, payload: { prompt: 'test' } });
    const headers = { 'Content-Type': 'application/json' };
    assert.equal((await fetch(`${origin}/api/generate`, { method: 'POST', headers, body })).status, 403);
    const image = await fetch(`${origin}/api/generate`, { method: 'POST', body, headers: { ...headers, Origin: origin } });
    assert.equal(image.status, 200);
    assert.equal(image.headers.get('Content-Type'), 'image/webp');
  } finally {
    web.kill();
    await service.close();
  }
});
