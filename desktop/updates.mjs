import { app, dialog } from 'electron';
import updater from 'electron-updater';
import { readFile } from 'node:fs/promises';
import { logEvent } from './storage.mjs';

export function updateAction(window) {
  const { autoUpdater } = updater;
  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = false;
  autoUpdater.allowDowngrade = false;
  autoUpdater.logger = null;
  autoUpdater.on('error', () => logEvent('update-error'));
  let busy = false;
  let downloaded = false;
  let releaseConfig;
  const message = options => {
    const active = window();
    return active ? dialog.showMessageBox(active, options) : dialog.showMessageBox(options);
  };

  return async () => {
    if (busy) return;
    busy = true;
    try {
      if (releaseConfig === undefined) {
        releaseConfig = JSON.parse(await readFile(new URL('../desktop-assets/release.json', import.meta.url), 'utf8'));
      }
      if (!app.isPackaged || !releaseConfig.url) {
        await message({ message: `取景室 ${app.getVersion()}`, detail: '此安装包未配置更新服务。请向软件提供方获取新版安装包。' });
        return;
      }
      if (!downloaded) {
        const update = await autoUpdater.checkForUpdates();
        if (!update?.isUpdateAvailable) {
          await message({ message: '已是最新版本', detail: `当前版本 ${app.getVersion()}` });
          return;
        }
        const info = update.updateInfo;
        const notes = typeof info.releaseNotes === 'string' ? info.releaseNotes : info.releaseNotes?.map(item => item.note).join('\n');
        const { response } = await message({
          message: `可以下载取景室 ${info.version}`,
          detail: notes?.slice(0, 4000) || '发布方没有随该版本提供更新说明。',
          buttons: ['下载更新', '稍后'], cancelId: 1, defaultId: 1,
        });
        if (response !== 0) return;
        window()?.setProgressBar(2);
        const progress = ({ percent }) => window()?.setProgressBar(percent / 100);
        autoUpdater.on('download-progress', progress);
        try { await autoUpdater.downloadUpdate(); downloaded = true; }
        finally { autoUpdater.off('download-progress', progress); window()?.setProgressBar(-1); }
      }
      const { response } = await message({
        message: '更新已下载并验证',
        detail: '请先保存当前图片和配方。安装时取景室会关闭并重新启动。',
        buttons: ['重新启动并安装', '稍后'], cancelId: 1, defaultId: 1,
      });
      if (response === 0) autoUpdater.quitAndInstall(false, true);
    } catch {
      logEvent('update-check-or-download-failed');
      await message({ type: 'warning', message: '更新未完成', detail: '请检查网络后再次检查更新，或向软件提供方获取安装包。' });
    } finally {
      busy = false;
    }
  };
}
