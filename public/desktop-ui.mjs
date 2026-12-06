export const desktop = window.qujing;

export async function desktopCall(method, ...args) {
  const reply = await desktop[method](...args);
  if (reply.error) throw new Error(reply.error);
  return reply.value;
}

export async function exportBlob(blob, filename) {
  if (desktop) return desktopCall('saveFile', filename, new Uint8Array(await blob.arrayBuffer()));
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return true;
}

export async function initDesktop({ applySettings, openSettings, toast }) {
  const $ = id => document.getElementById(id);
  const welcome = $('welcome-dialog');
  const finish = async (configure = false) => {
    try {
      await desktopCall('finishWelcome');
      welcome.close();
      if (configure) openSettings();
    } catch (error) { $('welcome-message').textContent = error.message; }
  };

  $('welcome-configure').onclick = () => finish(true);
  $('welcome-skip').onclick = () => finish();
  welcome.addEventListener('cancel', event => { event.preventDefault(); void finish(); });
  desktop.onImport(() => { if (!document.querySelector('dialog[open]')) $('import').click(); });
  desktop.onSettings(() => { if (!document.querySelector('dialog[open]')) openSettings(); });
  $('test-connection').hidden = false;
  $('service-key-note').textContent = '可选，使用系统加密保存';
  $('service-intro').textContent = '请从支持参考图的生图服务获取完整地址和访问密钥。点击生成时，取景室会将裁剪后的参考图和机位发送给该服务，服务可能按次计费。';
  try {
    const { first, settings, warning } = await desktopCall('startup');
    if (settings) applySettings(settings);
    if (warning) toast(warning);
    if (first) welcome.showModal();
  } catch (error) { toast(error.message); }
}
