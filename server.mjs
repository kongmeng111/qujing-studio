import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { generateImage, readBody, serviceUrl, ServiceError } from './shared/image-service.mjs';

const port = Number(process.env.ANGLE_STUDIO_PORT || 4173);
const files = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/style.css', ['style.css', 'text/css; charset=utf-8']],
  ['/app.mjs', ['app.mjs', 'text/javascript; charset=utf-8']],
  ['/segment.mjs', ['segment.mjs', 'text/javascript; charset=utf-8']],
  ['/slimsam.mjs', ['slimsam.mjs', 'text/javascript; charset=utf-8']],
  ['/recipe.mjs', ['recipe.mjs', 'text/javascript; charset=utf-8']],
  ['/image-result.mjs', ['image-result.mjs', 'text/javascript; charset=utf-8']],
  ['/desktop-ui.mjs', ['desktop-ui.mjs', 'text/javascript; charset=utf-8']],
  ['/assets/camera.webp', ['assets/camera.webp', 'image/webp']],
]);
const localHosts = new Set([`127.0.0.1:${port}`, `localhost:${port}`]);

const server = http.createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Cache-Control', 'no-store');
  const fail = (status, message) => {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error: message }));
  };
  if (!localHosts.has(req.headers.host)) return fail(403, '请从本机访问');

  if (req.method === 'POST' && req.url === '/api/generate') {
    if (req.headers.origin !== `http://${req.headers.host}` || !req.headers['content-type']?.startsWith('application/json')) {
      return fail(403, '请从本应用提交');
    }
    const controller = new AbortController();
    res.once('close', () => controller.abort());
    try {
      const { endpoint, token, payload } = JSON.parse(await readBody(req));
      if (serviceUrl(endpoint).origin === req.headers.origin) return fail(400, '请填写生图服务地址。');
      const signal = typeof AbortSignal.any === 'function' ? controller.signal : undefined;
      const result = await generateImage({ endpoint, token, payload, signal });
      if (res.destroyed) return;
      if (result.mime) {
        res.writeHead(200, { 'Content-Type': result.mime });
        return res.end(result.bytes);
      }
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      return res.end(JSON.stringify(result.data));
    } catch (error) {
      if (res.destroyed) return;
      if (error instanceof ServiceError) return fail(error.status, error.message);
      return fail(400, '请求格式无效。');
    }
  }

  const asset = files.get(req.url?.split('?')[0]);
  if (!asset || req.method !== 'GET') return fail(404, '资源不存在');
  try {
    const [path, type] = asset;
    const data = await readFile(new URL(`./public/${path}`, import.meta.url));
    const policy = path === 'segment.mjs'
      ? "default-src 'none'; script-src 'self' 'wasm-unsafe-eval' blob: https://cdn.jsdelivr.net; connect-src blob: https://cdn.jsdelivr.net https://huggingface.co https://*.huggingface.co https://*.hf.co"
      : "default-src 'self'; img-src 'self' blob: data: http: https:; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'";
    res.writeHead(200, {
      'Content-Type': type,
      'Content-Security-Policy': policy,
    });
    res.end(data);
  } catch {
    fail(404, '资源不存在');
  }
});

server.listen(port, '127.0.0.1', () => {
  const url = `http://127.0.0.1:${port}`;
  console.log(`取景室 ${url}`);
  if (process.platform === 'win32' && process.argv.includes('--open')) {
    const browser = spawn('explorer.exe', [url], { stdio: 'ignore', windowsHide: true });
    browser.on('error', () => console.log(url));
    browser.unref();
  }
});
