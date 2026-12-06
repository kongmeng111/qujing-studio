import { resultImageUrl, imageMime } from '../public/image-result.mjs';

export const maxBytes = 64 * 1024 * 1024;

export class ServiceError extends Error {
  constructor(message, status = 502) {
    super(message);
    this.status = status;
  }
}

export function serviceUrl(value) {
  let url;
  try { url = new URL(value); } catch {}
  if (!url || !['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.hash) {
    throw new ServiceError('请填写有效的 HTTP 或 HTTPS 服务地址，地址中不能包含登录信息。', 400);
  }
  return url;
}

export function checkSettings({ endpoint, token = '', template = '' }, secure = false) {
  if (![endpoint, token, template].every(value => typeof value === 'string')
    || endpoint.length > 8192 || token.length > 8192 || template.length > 131_072 || /[^\x21-\x7e]/.test(token)) {
    throw new ServiceError('服务设置过长，或访问密钥含有空格或无效字符。', 400);
  }
  if (!endpoint) return { endpoint: '', token: '', template: '' };
  const url = serviceUrl(endpoint);
  if (secure && url.protocol === 'http:' && !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)) {
    throw new ServiceError('远程服务需要使用 HTTPS。HTTP 只适用于这台电脑上的服务。', 400);
  }
  if (template) {
    let parsed;
    try { parsed = JSON.parse(template); } catch {}
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new ServiceError('请求模板必须是有效的 JSON 对象，请检查引号和括号。', 400);
    }
  }
  return { endpoint: url.href, token, template };
}

export async function readBody(stream) {
  const chunks = [];
  let size = 0;
  for await (const chunk of stream ?? []) {
    size += chunk.length;
    if (size > maxBytes) throw new ServiceError('请求或响应超过 64 MB，请缩小参考图或输出尺寸。', 413);
    chunks.push(Buffer.from(chunk));
  }
  return Buffer.concat(chunks, size);
}

function explainStatus(status) {
  const hints = {
    400: '请核对服务要求的参数和参考图格式。',
    401: '请检查访问密钥。',
    403: '请检查访问密钥和生图权限。',
    404: '请核对完整的生图服务地址。',
    429: '服务请求过多，请稍后手动重试。',
  };
  return new ServiceError(`生图服务返回 HTTP ${status}。${hints[status] || '请确认服务状态后再试。'}`);
}

export async function generateImage({ endpoint, token, payload, signal, resolveImage = false }) {
  const url = serviceUrl(endpoint);
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new ServiceError('请求体必须是 JSON 对象。', 400);
  }
  const body = JSON.stringify(payload);
  if (Buffer.byteLength(body) > maxBytes) throw new ServiceError('请求超过 64 MB，请缩小参考图。', 413);
  const headers = { 'Content-Type': 'application/json', Accept: 'application/json, image/*' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const timeout = AbortSignal.timeout(240_000);
  const requestSignal = signal ? AbortSignal.any([signal, timeout]) : timeout;
  try {
    const response = await fetch(url, { method: 'POST', headers, body, redirect: 'manual', signal: requestSignal });
    if (!response.ok) {
      await response.body?.cancel();
      throw explainStatus(response.status);
    }
    const mime = imageMime(response.headers.get('content-type'));
    const bytes = await readBody(response.body);
    if (mime) return { mime, bytes };
    let data;
    try { data = JSON.parse(bytes); }
    catch { throw new ServiceError('生图服务需要直接返回图片或 JSON。请核对服务地址和响应格式。'); }

    if (resolveImage) {
      const image = resultImageUrl(data, url.href);
      if (image?.startsWith('http')) {
        const imageUrl = serviceUrl(image.split('#')[0]);
        if (imageUrl.protocol === 'http:' && imageUrl.origin !== url.origin) {
          throw new ServiceError('生图服务返回了其他站点的 HTTP 图片地址，请联系服务提供方。');
        }
        const download = await fetch(imageUrl, { redirect: 'error', signal: requestSignal });
        const imageType = imageMime(download.headers.get('content-type'));
        if (!download.ok || !imageType) {
          await download.body?.cancel();
          throw new ServiceError('无法取得服务返回的图片。请检查图片地址是否有效并允许下载。');
        }
        return { mime: imageType, bytes: await readBody(download.body) };
      }
    }
    // The service may echo the Authorization header in a JSON response.
    if (token && !resultImageUrl(data, url.href)?.startsWith('data:')) {
      data = JSON.parse(JSON.stringify(data, (_key, value) =>
        typeof value === 'string' ? value.replaceAll(token, '[已隐藏]') : value));
    }
    return { data };
  } catch (error) {
    if (signal?.aborted) throw new ServiceError('已停止等待生成结果。');
    if (timeout.aborted) throw new ServiceError('生图服务在 4 分钟内未完成。请检查服务，再手动重试。');
    if (error instanceof ServiceError) throw error;
    throw new ServiceError('无法连接生图服务。请检查网络、服务地址和服务运行状态，再手动重试。');
  }
}

export async function testConnection(endpoint) {
  const url = serviceUrl(endpoint);
  try {
    const response = await fetch(url, { method: 'HEAD', redirect: 'manual', signal: AbortSignal.timeout(12_000) });
    return { status: response.status };
  } catch {
    throw new ServiceError('无法连接服务。请检查地址、网络连接和服务是否正在运行。');
  }
}

