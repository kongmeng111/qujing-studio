import { app, safeStorage, screen } from 'electron';
import { mkdir, readFile, rename, rm, writeFile, appendFile, stat } from 'node:fs/promises';
import { writeFileSync, renameSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { checkSettings, ServiceError } from '../shared/image-service.mjs';

const location = name => join(app.getPath('userData'), name);
const blank = { endpoint: '', token: '', template: '' };
const credentialFile = 'image-service.bin';

export async function atomicWrite(path, bytes) {
  const temporary = join(dirname(path), `.qujing-${randomUUID()}.tmp`);
  try {
    await writeFile(temporary, bytes, { mode: 0o600, flag: 'wx', flush: true });
    await rename(temporary, path);
  } finally {
    await rm(temporary, { force: true }).catch(() => {});
  }
}

async function readOptional(name) {
  try { return await readFile(location(name)); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
}

async function localWrite(name, bytes) {
  await mkdir(app.getPath('userData'), { recursive: true });
  await atomicWrite(location(name), bytes);
}

export async function readService() {
  try {
    const bytes = await readOptional(credentialFile);
    if (!bytes) return blank;
    const { result } = await safeStorage.decryptStringAsync(bytes);
    return checkSettings(JSON.parse(result), true);
  } catch {
    throw new ServiceError('系统无法解锁已保存的生图设置。请解锁系统账户或重新填写服务设置。');
  }
}

export function publicSettings({ endpoint, template, token }) {
  return { endpoint, template, hasToken: Boolean(token) };
}

export async function saveService(input) {
  const service = checkSettings(input ?? {}, true);
  if (input?.keepToken && service.endpoint) {
    const prior = await readService();
    if (prior.endpoint && new URL(prior.endpoint).origin === new URL(service.endpoint).origin) {
      service.token = prior.token;
    } else {
      throw new ServiceError('服务站点已更改。请填写新站点的访问密钥，或勾选清除原密钥。');
    }
  }
  try {
    if (service.endpoint) {
      if (!await safeStorage.isAsyncEncryptionAvailable()) throw new Error();
      await localWrite(credentialFile, await safeStorage.encryptStringAsync(JSON.stringify(service)));
    } else {
      await rm(location(credentialFile), { force: true });
    }
    return publicSettings(service);
  } catch {
    throw new ServiceError('系统无法安全保存设置。请解锁系统凭据存储并检查可用磁盘空间，再试一次。');
  }
}

export const welcomed = async () => Boolean(await readOptional('welcome'));
export const finishWelcome = () => localWrite('welcome', '1');

export async function windowState() {
  try {
    const { x, y, width, height, maximized } = JSON.parse((await readOptional('window.json')).toString());
    if (![x, y, width, height].every(Number.isSafeInteger) || width < 740 || height < 520) return {};
    const work = screen.getDisplayMatching({ x, y, width, height }).workArea;
    const w = Math.min(width, Math.max(work.width, 740)), h = Math.min(height, Math.max(work.height, 520));
    return {
      bounds: {
        x: Math.min(work.x + work.width - w, Math.max(x, work.x)),
        y: Math.min(work.y + work.height - h, Math.max(y, work.y)),
        width: w, height: h,
      },
      maximized: maximized === true,
    };
  } catch { return {}; }
}

export function saveWindow(state) {
  const temporary = location(`window-${randomUUID()}.tmp`);
  try {
    writeFileSync(temporary, JSON.stringify(state), { mode: 0o600, flag: 'wx' });
    renameSync(temporary, location('window.json'));
  } catch {
    logEvent('window-state-write-failed');
  } finally {
    try { rmSync(temporary, { force: true }); } catch {}
  }
}

let writes = Promise.resolve();
export function logEvent(event) {
  writes = writes.then(async () => {
    const path = location('diagnostics.log');
    await mkdir(dirname(path), { recursive: true });
    if (await stat(path).then(info => info.size > 256_000, () => false)) {
      await rename(path, location('diagnostics.previous.log'));
    }
    await appendFile(path, `${new Date().toISOString()} ${event}\n`);
  }).catch(() => {});
}
