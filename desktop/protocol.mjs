import { protocol } from 'electron';
import { readFile } from 'node:fs/promises';

export const origin = 'qujing://studio';
export const home = `${origin}/`;
protocol.registerSchemesAsPrivileged([{
  scheme: 'qujing',
  privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, codeCache: true },
}]);

const paths = new Set([
  '/index.html', '/style.css', '/app.mjs', '/segment.mjs', '/slimsam.mjs', '/recipe.mjs',
  '/image-result.mjs', '/desktop-ui.mjs', '/assets/camera.webp',
]);
const local = new Set([
  '/vendor/transformers.min.js', '/vendor/ort-wasm-simd-threaded.jsep.mjs',
  '/vendor/ort-wasm-simd-threaded.jsep.wasm',
  '/models/Xenova/slimsam-77-uniform/config.json',
  '/models/Xenova/slimsam-77-uniform/preprocessor_config.json',
  '/models/Xenova/slimsam-77-uniform/onnx/vision_encoder_quantized.onnx',
  '/models/Xenova/slimsam-77-uniform/onnx/prompt_encoder_mask_decoder_quantized.onnx',
]);
const types = {
  html: 'text/html; charset=utf-8',
  mjs: 'text/javascript; charset=utf-8',
  js: 'text/javascript; charset=utf-8',
  css: 'text/css; charset=utf-8',
  webp: 'image/webp',
  json: 'application/json',
  wasm: 'application/wasm',
};
const pagePolicy = "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self' data: blob:; worker-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
const workerPolicy = "default-src 'none'; script-src 'self' 'wasm-unsafe-eval' blob:; connect-src 'self' blob:; worker-src 'self' blob:";

export function serveAssets() {
  protocol.handle('qujing', async request => {
    const url = new URL(request.url);
    if (request.method !== 'GET' || url.hostname !== 'studio' || url.port || url.username || url.password) {
      return new Response(null, { status: 404 });
    }
    const path = url.pathname === '/' ? '/index.html' : url.pathname;
    const directory = paths.has(path) ? 'public' : local.has(path) ? 'desktop-assets' : null;
    if (!directory) return new Response(null, { status: 404 });
    try {
      const body = await readFile(new URL(`../${directory}${path}`, import.meta.url));
      return new Response(body, {
        headers: {
          'Content-Type': types[path.split('.').at(-1)] || 'application/octet-stream',
          'Content-Security-Policy': path === '/segment.mjs' ? workerPolicy : pagePolicy,
          'X-Content-Type-Options': 'nosniff',
          'Referrer-Policy': 'no-referrer',
        },
      });
    } catch {
      return new Response(null, { status: 404 });
    }
  });
}
