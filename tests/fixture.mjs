import { createServer } from 'node:http';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { readBody } from '../shared/image-service.mjs';

// A local HTTP protocol fixture. It returns the existing example file and never calls a model.
export const fixtureToken = 'studio-fixture-key-only';
const image = await readFile(new URL('../public/assets/camera.webp', import.meta.url));

export async function startFixture(port = 0) {
  const calls = [];
  let mode = 'image';
  const server = createServer(async (req, res) => {
    if (req.method === 'HEAD') { res.writeHead(405).end(); return; }
    if (req.url === '/preview' && req.method === 'GET') {
      res.writeHead(200, { 'Content-Type': 'image/webp' }).end(image);
      return;
    }
    if (req.url !== '/generate' || req.method !== 'POST') { res.writeHead(404).end(); return; }
    try {
      const payload = JSON.parse(await readBody(req));
      calls.push({ payload, authorization: req.headers.authorization });
      if (req.headers.authorization !== `Bearer ${fixtureToken}` || mode === 'reject') {
        res.writeHead(401).end(fixtureToken);
      } else if (mode === 'delayed') {
        const timer = setTimeout(() => res.writeHead(200, { 'Content-Type': 'image/webp' }).end(image), 20_000);
        res.once('close', () => clearTimeout(timer));
      } else if (mode === 'url') {
        res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ data: [{ url: '/preview' }] }));
      } else if (mode === 'json') {
        res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ id: 'queued-test', status: 'queued', diagnostic: fixtureToken }));
      } else {
        res.writeHead(200, { 'Content-Type': 'image/webp' }).end(image);
      }
    } catch { res.writeHead(400).end(); }
  });
  server.listen(port, '127.0.0.1');
  await once(server, 'listening');
  const actual = server.address().port;
  return {
    port: actual, endpoint: `http://127.0.0.1:${actual}/generate`, calls,
    setMode: value => { mode = value; },
    close: () => new Promise((resolve, reject) => {
      server.close(error => error ? reject(error) : resolve());
      server.closeAllConnections();
    }),
  };
}
