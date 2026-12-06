export function imageMime(header) {
  const mime = header?.split(';')[0].trim().toLowerCase();
  return /^image\/(png|jpeg|webp|gif|avif)$/.test(mime) ? mime : null;
}

export function resultImageUrl(data, endpoint) {
  const item = data?.data?.[0] || data?.images?.[0] || data;
  const base64 = item?.b64_json || item?.image_base64;
  if (typeof base64 === 'string' && /^[A-Za-z0-9+/=\s]+$/.test(base64)) return `data:image/png;base64,${base64}`;
  const value = typeof item === 'string' ? item : item?.url || item?.image_url || item?.image;
  if (typeof value !== 'string') return null;
  if (/^data:image\/(png|jpeg|webp|gif|avif);base64,/i.test(value)) return value;
  if (!/^(https?:\/\/|\/|\.\/)/i.test(value)) return null;
  try {
    const url = new URL(value, endpoint);
    return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password ? url.href : null;
  } catch { return null; }
}
