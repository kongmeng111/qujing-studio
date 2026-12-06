import { app, BrowserWindow, dialog, Menu, nativeImage, session, Tray } from 'electron';
import { fileURLToPath } from 'node:url';
import { registerActions } from './ipc.mjs';
import { home, serveAssets } from './protocol.mjs';
import { logEvent, saveWindow, windowState } from './storage.mjs';
import { updateAction } from './updates.mjs';

app.setName('取景室');
app.setAppUserModelId('studio.qujing.photo');
const icon = fileURLToPath(new URL('../build/icon.png', import.meta.url));
const preload = fileURLToPath(new URL('./preload.cjs', import.meta.url));
let mainWindow;
let tray;
let creating;

async function showWindow() {
  if (!mainWindow && !creating) {
    creating = createWindow().finally(() => { creating = undefined; });
  }
  await creating;
  if (mainWindow?.isMinimized()) mainWindow.restore();
  mainWindow?.show();
  mainWindow?.focus();
}

function recover(window, detail) {
  if (window.isDestroyed()) return;
  const { response } = dialog.showMessageBoxSync(window, {
    type: 'error', message: '取景室窗口未能正常运行', detail,
    buttons: ['重新启动应用', '退出'], cancelId: 1,
  });
  if (response === 0) app.relaunch();
  app.quit();
}

const cancelGeneration = app.requestSingleInstanceLock() ? registerActions(() => mainWindow) : null;

async function createWindow() {
  const state = await windowState();
  const window = new BrowserWindow({
    title: '取景室',
    icon,
    width: 1320, height: 870, minWidth: 740, minHeight: 520,
    ...state.bounds,
    show: false,
    backgroundColor: '#151d28',
    webPreferences: {
      preload,
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      navigateOnDragDrop: false,
    },
  });
  mainWindow = window;
  const contents = window.webContents;
  contents.setWindowOpenHandler(() => ({ action: 'deny' }));
  contents.on('will-navigate', event => event.preventDefault());
  contents.on('will-frame-navigate', event => event.preventDefault());
  contents.on('will-attach-webview', event => event.preventDefault());
  let lastCrash = 0;
  contents.on('render-process-gone', () => {
    cancelGeneration();
    logEvent('renderer-terminated');
    if (Date.now() - lastCrash < 30_000) {
      recover(window, '窗口连续异常退出。重新启动后可继续使用已保存的服务设置。');
      return;
    }
    lastCrash = Date.now();
    window.reload();
  });
  window.on('unresponsive', () => logEvent('renderer-unresponsive'));
  window.on('close', () => saveWindow({ ...window.getNormalBounds(), maximized: window.isMaximized() }));
  window.on('closed', () => { mainWindow = undefined; cancelGeneration(); });
  window.once('ready-to-show', () => {
    if (state.maximized) window.maximize();
    window.show();
  });
  try { await window.loadURL(home); }
  catch {
    logEvent('workspace-load-failed');
    recover(window, '无法读取工作台文件。如果重启后仍出现此问题，请重新安装取景室。');
  }
}

function setupMenu() {
  const isMac = process.platform === 'darwin';
  const checkUpdates = updateAction(() => mainWindow);
  const send = channel => async () => {
    await showWindow();
    mainWindow?.webContents.send(`studio:${channel}`);
  };
  const hide = () => mainWindow?.hide();
  const about = () => dialog.showMessageBox({
    message: `取景室 ${app.getVersion()}`,
    detail: '本地图片抠图和相机机位编辑器',
  });
  const menu = [
    { label: '文件', submenu: [
      { label: '导入图片…', accelerator: 'CmdOrCtrl+O', click: send('import') },
      { label: '生图设置…', accelerator: 'CmdOrCtrl+,', click: send('settings') },
      { type: 'separator' },
      { role: isMac ? 'close' : 'quit', label: isMac ? '关闭窗口' : '退出' },
    ] },
    { label: '编辑', submenu: [
      { role: 'cut', label: '剪切' }, { role: 'copy', label: '复制' },
      { role: 'paste', label: '粘贴' }, { role: 'selectAll', label: '全选' },
    ] },
    { label: '窗口', submenu: [
      { role: 'minimize', label: '最小化' }, { role: 'togglefullscreen', label: '切换全屏' },
      { label: '隐藏到系统托盘', click: hide },
    ] },
    { label: '帮助', submenu: [
      { label: '关于取景室', click: about }, { label: '检查更新…', click: checkUpdates },
    ] },
  ];
  if (isMac) menu.unshift({ label: '取景室', submenu: [
    { label: '关于取景室', click: about }, { label: '检查更新…', click: checkUpdates },
    { type: 'separator' }, { role: 'quit', label: '退出取景室' },
  ] });
  Menu.setApplicationMenu(Menu.buildFromTemplate(menu));
  tray = new Tray(nativeImage.createFromPath(icon).resize({ width: 18, height: 18 }));
  tray.setToolTip('取景室');
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: '打开取景室', click: showWindow },
    { label: '退出取景室', click: () => app.quit() },
  ]));
  tray.on('click', () => { void showWindow(); });
}

if (!cancelGeneration) app.quit();
else {
  app.on('second-instance', () => { void showWindow(); });
  app.on('activate', () => { void showWindow(); });
  app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
  app.whenReady().then(async () => {
    session.defaultSession.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
    session.defaultSession.setPermissionCheckHandler(() => false);
    serveAssets();
    setupMenu();
    await showWindow();
  }).catch(() => {
    logEvent('startup-failed');
    dialog.showErrorBox('取景室启动失败', '请重新打开取景室。如果仍无法启动，请重新安装。');
    app.quit();
  });
}
