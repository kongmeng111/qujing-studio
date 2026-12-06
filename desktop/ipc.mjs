import { app, clipboard, ClipboardItem, dialog, ipcMain, nativeImage, Notification } from 'electron';
import { basename, extname, join } from 'node:path';
import { mapTemplate } from '../public/recipe.mjs';
import { checkSettings, generateImage, maxBytes, ServiceError, testConnection } from '../shared/image-service.mjs';
import { atomicWrite, finishWelcome, logEvent, publicSettings, readService, saveService, welcomed } from './storage.mjs';
import { home } from './protocol.mjs';

const formats = {
  json: 'JSON 配方', png: 'PNG 图片', jpg: 'JPEG 图片',
  webp: 'WebP 图片', avif: 'AVIF 图片', gif: 'GIF 图片',
};

export function registerActions(onWindow) {
  let generation;
  let savingFile = false;
  let savingSettings = false;
  let probing = false;
  function handle(channel, action) {
    ipcMain.handle(`studio:${channel}`, async (event, ...args) => {
      const window = onWindow();
      if (!window || event.sender !== window.webContents || event.senderFrame !== window.webContents.mainFrame
        || event.senderFrame.url !== home) return { error: '此操作只能在取景室主窗口中完成。' };
      try { return { value: await action(window, ...args) }; }
      catch (error) {
        if (error instanceof ServiceError) return { error: error.message };
        logEvent(`action-failed ${channel}`);
        return { error: '此操作未能完成，请检查可用空间和系统权限后再试。' };
      }
    });
  }

  handle('startup', async () => {
    const first = !await welcomed();
    try { return { first, settings: publicSettings(await readService()) }; }
    catch (error) { return { first, warning: error.message }; }
  });
  handle('finish-welcome', finishWelcome);
  handle('save-service', async (_window, settings) => {
    if (savingSettings) throw new ServiceError('设置正在保存，请稍候。');
    savingSettings = true;
    try { return await saveService(settings); }
    finally { savingSettings = false; }
  });
  handle('test-connection', async (_window, endpoint) => {
    if (probing) throw new ServiceError('连接测试正在进行，请稍候。');
    probing = true;
    try { return await testConnection(checkSettings({ endpoint }, true).endpoint); }
    finally { probing = false; }
  });
  handle('generate', async (window, recipe) => {
    if (generation) throw new ServiceError('已有一张图片正在生成。');
    const controller = new AbortController();
    generation = controller;
    try {
      if (recipe?.schema !== 'qujing-studio.camera-recipe'
        || typeof recipe.reference?.image?.data_url !== 'string'
        || recipe.reference.image.data_url.length > maxBytes) {
        throw new ServiceError('参考图无法发送或超过大小限制，请重新导入较小的图片。');
      }
      const settings = await readService();
      if (!settings.endpoint) throw new ServiceError('请先在生图设置中添加服务地址。');
      const payload = mapTemplate(settings.template ? JSON.parse(settings.template) : null, recipe);
      const result = await generateImage({ ...settings, payload, signal: controller.signal, resolveImage: true });
      if (!window.isDestroyed() && (!window.isVisible() || !window.isFocused()) && Notification.isSupported()) {
        new Notification({ title: '取景室', body: '生图服务已返回结果。' }).show();
      }
      return result;
    } finally {
      generation = null;
    }
  });
  const cancel = () => generation?.abort();
  handle('cancel', cancel);

  handle('save-file', async (window, name, bytes) => {
    if (typeof name !== 'string' || !(bytes instanceof Uint8Array) || !bytes.length || bytes.length > maxBytes) {
      throw new ServiceError('文件为空或超过 64 MB，无法保存。');
    }
    const safeName = basename(name).replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').slice(-120);
    const extension = extname(safeName).slice(1).toLowerCase();
    if (!Object.hasOwn(formats, extension)) throw new ServiceError('无法保存这种文件格式。');
    if (savingFile) throw new ServiceError('已有保存窗口打开，请先完成该操作。');
    savingFile = true;
    try {
      const { canceled, filePath } = await dialog.showSaveDialog(window, {
        title: '保存到电脑',
        defaultPath: join(app.getPath('pictures'), safeName),
        filters: [{ name: formats[extension], extensions: [extension] }],
        properties: ['createDirectory', 'showOverwriteConfirmation'],
      });
      if (canceled || !filePath) return false;
      await atomicWrite(filePath, bytes);
      return true;
    } finally {
      savingFile = false;
    }
  });
  handle('copy-image', async (_window, bytes) => {
    if (!(bytes instanceof Uint8Array) || !bytes.length || bytes.length > maxBytes) {
      throw new ServiceError('图片为空或超过 64 MB，无法复制。');
    }
    const image = nativeImage.createFromBuffer(Buffer.from(bytes));
    if (image.isEmpty()) throw new ServiceError('无法复制此图片，请使用保存功能。');
    const png = new Blob([bytes], { type: 'image/png' });
    try {
      await clipboard.write([new ClipboardItem({ 'image/png': png })]);
    } catch {
      throw new ServiceError('无法写入系统剪贴板。请再试一次，或直接保存图片。');
    }
  });
  return cancel;
}
