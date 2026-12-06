export function releaseConfig() {
  const address = process.env.QUJING_UPDATE_URL?.trim();
  if (!address) return {};
  const url = new URL(address);
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) {
    throw new Error('QUJING_UPDATE_URL must be an HTTPS directory without credentials, query or fragment.');
  }
  const publisher = process.env.QUJING_WINDOWS_PUBLISHER?.trim();
  if (process.platform === 'win32' && !publisher) {
    throw new Error('QUJING_WINDOWS_PUBLISHER is required for a Windows build with updates.');
  }
  if (!url.pathname.endsWith('/')) url.pathname += '/';
  return { url: url.href, publisher };
}
