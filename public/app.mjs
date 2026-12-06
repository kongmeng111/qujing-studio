import { axes, buildRecipe, mapTemplate } from './recipe.mjs';
import { resultImageUrl } from './image-result.mjs';
import { desktop, desktopCall, exportBlob, initDesktop } from './desktop-ui.mjs';

const $ = id => document.getElementById(id);
const paths = {
  orbit: '<circle cx="12" cy="12" r="2"/><ellipse cx="12" cy="12" rx="10" ry="5" transform="rotate(-32 12 12)"/><path d="M6 4c2-1 5 2 8 6s5 8 3 10-5-1-8-5-5-9-3-11Z"/>',
  plug: '<path d="M9 3v5m6-5v5m-8 0h10v3a5 5 0 0 1-5 5v5m-5-10V8m-2 0h14"/>',
  download: '<path d="M12 3v12m-4-4 4 4 4-4M4 16v4h16v-4"/>', upload: '<path d="M12 15V3m-4 4 4-4 4 4M4 15v5h16v-5"/>',
  image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8.5" cy="9" r="1.5"/><path d="m21 16-5-5-8 9"/>',
  layers: '<path d="m12 3 9 5-9 5-9-5 9-5Zm-9 9 9 5 9-5M3 16l9 5 9-5"/>',
  steps: '<path d="M9 5h11M9 12h11M9 19h11M4 5h.01M4 12h.01M4 19h.01" stroke-width="2.5"/>',
  lasso: '<path d="M6 16C2 14 2 8 8 6s13 0 13 5-6 8-10 7c-4-1-4-4-1-4s2 5-2 7" stroke-dasharray="3 2"/>',
  brush: '<path d="m10 13 8-9a1.5 1.5 0 0 1 2 2l-8 9m-3-3c-3 1-1 5-5 7 4 1 8 1 9-2 1-2-1-5-4-5Z"/>',
  chevron: '<path d="m9 6 6 6-6 6"/>', shield: '<path d="m12 3 8 3v5c0 5-5 8-8 10-3-2-8-5-8-10V6l8-3Zm-3 9 2 2 4-4"/>',
  focus: '<path d="M8 4H4v4m12-4h4v4M4 16v4h4m12-4v4h-4"/><circle cx="12" cy="12" r="3"/>',
  cube: '<path d="m12 3 8 4.5v9L12 21l-8-4.5v-9L12 3Zm0 9 8-4.5M12 12 4 7.5M12 12v9"/>',
  minus: '<path d="M5 12h14"/>', plus: '<path d="M5 12h14m-7-7v14"/>', grid: '<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M4 12h16m-8-8v16"/>',
  pointer: '<path d="m5 3 14 10-6 1-3 6L5 3Z"/>', sliders: '<path d="M4 7h8m4 0h4M4 17h4m4 0h8M12 4v6M8 14v6"/>',
  reset: '<path d="M4 11a8 8 0 1 1 2 7M4 5v6h6"/>', undo: '<path d="M8 6 3 11l5 5m-5-5h11a6 6 0 0 1 6 6"/>',
  scissors: '<circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="m9 8 11 11M9 16 20 5"/>',
  eraser: '<path d="m4 13 9-9 7 7-9 9H9l-5-5v-2Zm4-4 7 7m-4 4h10"/>', check: '<path d="m4 12 5 5 11-11"/>',
  spark: '<path d="m12 2 2.5 7.5L22 12l-7.5 2.5L12 22l-2.5-7.5L2 12l7.5-2.5L12 2Z"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-8h.01"/>', close: '<path d="m6 6 12 12M18 6 6 18"/>',
  hand: '<path d="M8 13V6a1.5 1.5 0 0 1 3 0v5-7a1.5 1.5 0 0 1 3 0v7-5a1.5 1.5 0 0 1 3 0v6-3a1.5 1.5 0 0 1 3 0v6a6 6 0 0 1-6 6h-2c-3 0-4-2-5-3l-3-4a1.6 1.6 0 0 1 2.5-2L8 14"/>',
};
const icon = name => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name]}</svg>`;
document.querySelectorAll('[data-icon]').forEach(node => { node.innerHTML = icon(node.dataset.icon); });

const stage = $('stage');
const editor = $('editor');
const orbitImage = $('orbit-image');
const mask = document.createElement('canvas');
const baseMask = document.createElement('canvas');
const strokes = [];
const angle = { yaw: 0, pitch: 0 };
const handles = [...document.querySelectorAll('.handle')];
const steps = [...document.querySelectorAll('.step')];
const presets = [
  ['参考机位', 0, 0], ['左前方', -45, 0], ['右前方', 45, 0],
  ['俯视', 0, 65], ['仰视', 0, -35], ['后视', 180, 0],
];
const modeCopy = {
  outline: ['描边画布', '粗圈选', '原始图片', '大致圈住要保留的物品，松开后自动识别', '尽量只圈一个物品'],
  refine: ['边缘预览', '笔刷微调', '抠图结果', '使用擦除或恢复笔刷微调边缘', '棋盘格表示透明'],
  camera: ['相机机位', '目标机位', '参考图', '拖动轨道上的机位标记，设置相机方位与高度', '角度以参考图为零点'],
};
let source = null;
let outline = [];
let appliedOutline = [];
let hasMask = false;
let mode = 'camera';
let zoom = 1;
let pan = { x: 0, y: 0 };
let panEnabled = false;
let panDrag = null;
let brush = 'erase';
let drawing = null;
let cursor = null;
let busy = false;
let generating = false;
let loadVersion = 0;
let segmentationWorker = null;
let api = { endpoint: '', token: '', template: '' };
let resultUrl = '';
let generationController;
let toastTimer;
let renderFrame = 0;
let ringGeometry = [];

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const ctx = canvas => canvas.getContext('2d');
function canvasOf(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

function toast(message) {
  $('toast').textContent = message;
  $('toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $('toast').hidden = true; }, 3800);
}

function refreshActions() {
  for (const step of steps) {
    const active = step.dataset.mode === mode;
    step.classList.toggle('active', active);
    if (active) step.setAttribute('aria-current', 'step');
    else step.removeAttribute('aria-current');
    step.disabled = busy || !source || (step.dataset.mode !== 'outline' && !hasMask);
  }
  $('cut').disabled = busy || outline.length < 3;
  $('clear-outline').disabled = busy || !outline.length;
  $('use-as-is').disabled = busy || !source;
  $('undo').disabled = !strokes.length;
  $('export-json').disabled = busy || !hasMask;
  $('export-png').disabled = busy || !hasMask;
  $('generate').hidden = !api.endpoint || mode !== 'camera';
  $('generate').disabled = busy || !hasMask || generating;
  $('output-note').hidden = !hasMask;
  $('output-hint').textContent = mode === 'camera' && !api.endpoint ? '生成新视角照片需要配置生图接口' : 'JSON 内含参考图与目标机位';
}

function showMode(next) {
  mode = next;
  cursor = null;
  zoom = 1;
  pan = { x: 0, y: 0 };
  setPanTool(false);
  $('zoom-reset').textContent = '100%';
  const [title, status, caption, hint, footer] = modeCopy[mode];
  $('viewport-title').textContent = title;
  $('viewport-status').lastChild.textContent = ` ${status}`;
  $('stage-caption').textContent = caption;
  $('interaction-hint').textContent = hint;
  $('footer-note').textContent = footer;
  $('camera-view').hidden = !source || mode !== 'camera';
  $('editor-view').hidden = !source || mode === 'camera';
  editor.classList.toggle('checker', mode === 'refine');
  $('startup').hidden = true;
  $('empty-state').hidden = !!source;
  $('canvas-tag').hidden = !source;
  $('canvas-legend').hidden = !source || mode !== 'camera';
  $('viewport-controls').hidden = !source;
  $('pan-tool').hidden = !source || mode === 'camera';
  for (const name of Object.keys(modeCopy)) $(`${name}-options`).hidden = name !== mode;
  if (mode === 'camera' && hasMask) updateOrbitImage();
  if (mode === 'camera') updateAxes();
  refreshActions();
  scheduleRender();
}

async function loadImage(url, name, demo = false) {
  const version = ++loadVersion;
  const image = new Image();
  image.src = url;
  try {
    await image.decode();
    if (version !== loadVersion) return;
    const originalWidth = image.naturalWidth;
    const originalHeight = image.naturalHeight;
    const scale = Math.min(1, 3600 / Math.max(originalWidth, originalHeight));
    const width = Math.max(1, Math.round(originalWidth * scale));
    const height = Math.max(1, Math.round(originalHeight * scale));
    const canvas = canvasOf(width, height);
    ctx(canvas).drawImage(image, 0, 0, width, height);
    segmentationWorker?.terminate();
    segmentationWorker = null;
    busy = false;
    source = { canvas, name, width, height, originalWidth, originalHeight };
    outline = [];
    appliedOutline = [];
    hasMask = false;
    drawing = null;
    strokes.length = 0;
    mask.width = baseMask.width = width;
    mask.height = baseMask.height = height;
    $('feather').value = '0';
    updateBrushControls();
    $('source-name').textContent = name;
    $('source-name').title = name;
    $('source-size').textContent = `${originalWidth} × ${originalHeight} PX`;
    $('thumbnail').src = scaledSource(canvas, 256).toDataURL('image/webp', .87);
    $('thumbnail').hidden = false;
    Object.assign(angle, { yaw: 0, pitch: 0 });
    if (demo) useWholeImage('camera');
    else showMode('outline');
  } catch {
    if (version !== loadVersion) return;
    if (!source) { $('source-name').textContent = '还没有图片'; showMode('outline'); }
    if (!demo) toast('无法读取该图片，请试用 PNG、JPG 或 WebP。');
  } finally {
    if (!demo) URL.revokeObjectURL(url);
  }
}

function scaledSource(canvas, maxEdge) {
  const scale = Math.min(1, maxEdge / Math.max(canvas.width, canvas.height));
  const output = canvasOf(Math.max(1, Math.round(canvas.width * scale)), Math.max(1, Math.round(canvas.height * scale)));
  ctx(output).drawImage(canvas, 0, 0, output.width, output.height);
  return output;
}

function importFile(file) {
  if (!file) return;
  if (!file.type.startsWith('image/') && !/\.(png|jpe?g|webp|gif|avif|bmp|ico|svg)$/i.test(file.name)) { toast('请选择图片文件。'); return; }
  loadImage(URL.createObjectURL(file), file.name);
}

for (const id of ['import', 'empty-import']) $(id).onclick = () => $('file').click();
$('file').onchange = event => { importFile(event.target.files[0]); event.target.value = ''; };
for (const target of [stage, $('drop-target')]) {
  target.ondragover = event => { event.preventDefault(); target.classList.add('dragging'); };
  target.ondragleave = event => { if (!target.contains(event.relatedTarget)) target.classList.remove('dragging'); };
  target.ondrop = event => { event.preventDefault(); target.classList.remove('dragging'); importFile(event.dataTransfer.files[0]); };
}
document.addEventListener('paste', event => {
  if (event.target.matches('input,textarea') || document.querySelector('dialog[open]')) return;
  const file = [...event.clipboardData.files].find(item => item.type.startsWith('image/'));
  if (file) { event.preventDefault(); importFile(file); }
});
for (const step of steps) step.onclick = () => showMode(step.dataset.mode);

function scheduleRender() {
  if (renderFrame) return;
  renderFrame = requestAnimationFrame(() => {
    renderFrame = 0;
    if (!source) return;
    if (mode === 'camera') renderRings();
    else renderEditor();
  });
}
new ResizeObserver(scheduleRender).observe(stage);

function changeZoom(value) {
  zoom = clamp(Math.round(value * 100) / 100, .55, 1.8);
  $('zoom-reset').textContent = `${Math.round(zoom * 100)}%`;
  scheduleRender();
}
$('zoom-in').onclick = () => changeZoom(zoom + .15);
$('zoom-out').onclick = () => changeZoom(zoom - .15);
$('zoom-reset').onclick = () => { pan = { x: 0, y: 0 }; changeZoom(1); };
$('toggle-grid').onclick = () => {
  const active = stage.classList.toggle('grid-on');
  $('toggle-grid').classList.toggle('on', active);
  $('toggle-grid').setAttribute('aria-pressed', active);
};

function setPanTool(active) {
  panEnabled = active;
  cursor = null;
  $('pan-tool').classList.toggle('on', active);
  $('pan-tool').setAttribute('aria-pressed', active);
  $('editor-view').classList.toggle('pannable', active);
  scheduleRender();
}
$('pan-tool').onclick = () => setPanTool(!panEnabled);
const editorView = $('editor-view');
editorView.addEventListener('pointerdown', event => {
  if (drawing || panDrag || !event.isPrimary || !(event.button === 1 || (panEnabled && event.button === 0))) return;
  event.preventDefault();
  event.stopPropagation();
  panDrag = { id: event.pointerId, x: event.clientX, y: event.clientY };
  editorView.setPointerCapture(event.pointerId);
  editorView.classList.add('panning');
}, true);
editorView.addEventListener('pointermove', event => {
  if (panDrag?.id !== event.pointerId) return;
  pan.x += event.clientX - panDrag.x;
  pan.y += event.clientY - panDrag.y;
  panDrag.x = event.clientX;
  panDrag.y = event.clientY;
  scheduleRender();
});
editorView.addEventListener('lostpointercapture', () => { panDrag = null; editorView.classList.remove('panning'); });

function renderEditor() {
  const scale = Math.min((stage.clientWidth - 32) / source.width, (stage.clientHeight - 126) / source.height) * zoom;
  const width = Math.max(1, Math.round(source.width * scale));
  const height = Math.max(1, Math.round(source.height * scale));
  const dpi = Math.min(devicePixelRatio, 2);
  const px = Math.round(width * dpi), py = Math.round(height * dpi);
  editor.style.width = `${width}px`;
  editor.style.height = `${height}px`;
  const panLimitX = Math.max(0, (width - stage.clientWidth + 32) / 2);
  const panLimitY = Math.max(0, (height - stage.clientHeight + 126) / 2);
  pan.x = clamp(pan.x, -panLimitX, panLimitX);
  pan.y = clamp(pan.y, -panLimitY, panLimitY);
  editor.style.setProperty('--pan-x', `${pan.x}px`);
  editor.style.setProperty('--pan-y', `${pan.y}px`);
  if (editor.width !== px || editor.height !== py) { editor.width = px; editor.height = py; }
  const c = ctx(editor);
  c.clearRect(0, 0, px, py);
  const kx = px / source.width;
  const ky = py / source.height;
  if (mode === 'refine') {
    if (brush === 'restore') {
      c.globalAlpha = .28;
      c.drawImage(source.canvas, 0, 0, px, py);
      c.globalAlpha = 1;
    }
    c.drawImage(composite(px, py), 0, 0);
    if (cursor) {
      c.beginPath();
      c.arc(cursor.x * kx, cursor.y * ky, Math.max(2, Number($('brush-size').value) * kx / 2), 0, 2 * Math.PI);
      c.strokeStyle = brush === 'erase' ? '#ffb165' : '#73e3c6';
      c.lineWidth = 1.5 * dpi;
      c.stroke();
    }
    return;
  }
  c.drawImage(source.canvas, 0, 0, px, py);
  if (outline.length) {
    c.beginPath();
    outline.forEach((point, i) => i ? c.lineTo(point.x * kx, point.y * ky) : c.moveTo(point.x * kx, point.y * ky));
    if (!drawing) { c.closePath(); c.fillStyle = '#f9ae5219'; c.fill(); }
    c.strokeStyle = '#2c2117';
    c.lineWidth = 3.5 * dpi;
    c.stroke();
    c.strokeStyle = '#ffbd6b';
    c.lineWidth = 1.5 * dpi;
    c.setLineDash([5 * dpi, 4 * dpi]);
    c.stroke();
    c.setLineDash([]);
  }
}

function editorPoint(event) {
  const bounds = editor.getBoundingClientRect();
  return {
    x: clamp((event.clientX - bounds.left) / bounds.width * source.width, 0, source.width),
    y: clamp((event.clientY - bounds.top) / bounds.height * source.height, 0, source.height),
  };
}

editor.onpointerdown = event => {
  if (busy || drawing || !event.isPrimary || event.button !== 0 || mode === 'camera') return;
  editor.setPointerCapture(event.pointerId);
  cursor = editorPoint(event);
  drawing = { id: event.pointerId, points: [cursor], tool: brush, size: Number($('brush-size').value) };
  if (mode === 'outline') outline = drawing.points;
  else paintSegment(cursor, cursor, drawing);
  scheduleRender();
};
editor.onpointermove = event => {
  if (!source || busy || panEnabled || (drawing && drawing.id !== event.pointerId)) return;
  cursor = editorPoint(event);
  if (drawing) {
    const previous = drawing.points.at(-1);
    if (Math.hypot(cursor.x - previous.x, cursor.y - previous.y) >= 1) {
      drawing.points.push(cursor);
      if (mode === 'refine') paintSegment(previous, cursor, drawing);
    }
  }
  scheduleRender();
};
editor.onpointerleave = () => { cursor = null; scheduleRender(); };
editor.onpointerup = editor.onpointercancel = event => {
  if (drawing?.id !== event.pointerId) return;
  const stroke = drawing;
  drawing = null;
  if (mode === 'refine') strokes.push(stroke);
  if (mode === 'outline' && event.type === 'pointerup' && outline.length >= 3) cutOutline();
  refreshActions();
  scheduleRender();
};

function paintSegment(from, to, stroke) {
  const c = ctx(mask);
  c.save();
  c.globalCompositeOperation = stroke.tool === 'erase' ? 'destination-out' : 'source-over';
  c.fillStyle = c.strokeStyle = '#fff';
  c.beginPath();
  if (from === to) {
    c.arc(from.x, from.y, stroke.size / 2, 0, 2 * Math.PI);
    c.fill();
  } else {
    c.lineWidth = stroke.size;
    c.lineCap = 'round';
    c.moveTo(from.x, from.y);
    c.lineTo(to.x, to.y);
    c.stroke();
  }
  c.restore();
}

function resetBase() {
  const c = ctx(baseMask);
  c.clearRect(0, 0, baseMask.width, baseMask.height);
  c.drawImage(mask, 0, 0);
  strokes.length = 0;
  appliedOutline = outline.slice();
  hasMask = true;
}

function useWholeImage(next) {
  outline = [];
  const c = ctx(mask);
  c.fillStyle = '#fff';
  c.fillRect(0, 0, mask.width, mask.height);
  resetBase();
  showMode(next);
}

function cutOutline() {
  if (busy || outline.length < 3) return;
  const bounds = outline.reduce((box, p) => ({ left: Math.min(box.left, p.x), right: Math.max(box.right, p.x), top: Math.min(box.top, p.y), bottom: Math.max(box.bottom, p.y) }), { left: source.width, right: 0, top: source.height, bottom: 0 });
  const span = Math.min(bounds.right - bounds.left, bounds.bottom - bounds.top);
  if (span < 4) { toast('轮廓太小，请沿主体再画一圈。'); return; }
  const padding = Math.max(8, span * .38);
  const left = Math.max(0, Math.floor(bounds.left - padding));
  const top = Math.max(0, Math.floor(bounds.top - padding));
  const w = Math.min(source.width, Math.ceil(bounds.right + padding)) - left;
  const h = Math.min(source.height, Math.ceil(bounds.bottom + padding)) - top;
  const factor = Math.min(1, 640 / Math.max(w, h));
  const width = Math.max(1, Math.round(w * factor)), height = Math.max(1, Math.round(h * factor));
  const sample = canvasOf(width, height);
  const c = sample.getContext('2d', { willReadFrequently: true });
  c.drawImage(source.canvas, left, top, w, h, 0, 0, width, height);
  const { data: pixels } = c.getImageData(0, 0, width, height);
  c.clearRect(0, 0, width, height);
  c.beginPath();
  outline.forEach((point, i) => {
    const x = (point.x - left) * width / w, y = (point.y - top) * height / h;
    if (i === 0) c.moveTo(x, y);
    else c.lineTo(x, y);
  });
  c.closePath();
  c.fill('evenodd');
  const inside = new Uint8Array(width * height);
  const data = c.getImageData(0, 0, width, height).data;
  for (let i = 0; i < inside.length; i++) inside[i] = data[i * 4 + 3] >= 128 ? 1 : 0;
  if (!inside.includes(1)) { toast('请画出一个闭合区域。'); return; }
  busy = true;
  refreshActions();
  function run(useModel) {
    const worker = new Worker('/segment.mjs', { type: 'module' });
    segmentationWorker = worker;
    $('stage-caption').textContent = useModel ? '正在加载主体识别模型…' : '正在本地贴合图像边缘…';
    const timer = setTimeout(() => finish(), useModel ? 60_000 : 15_000);
    function finish(alpha) {
      clearTimeout(timer);
      worker.terminate();
      if (worker !== segmentationWorker) return;
      if (!alpha && useModel) { run(false); return; }
      segmentationWorker = null;
      busy = false;
      $('stage-caption').textContent = modeCopy.outline[2];
      refreshActions();
      if (!alpha) { toast('未找到清晰主体，请贴近物品重新圈一遍。'); return; }
      const bitmap = c.createImageData(width, height);
      for (let i = 0; i < alpha.length; i++) bitmap.data[i * 4 + 3] = alpha[i];
      c.putImageData(bitmap, 0, 0);
      const output = ctx(mask);
      output.clearRect(0, 0, mask.width, mask.height);
      output.drawImage(sample, left, top, w, h);
      brush = 'erase';
      updateBrushControls();
      resetBase();
      showMode('refine');
      if (!useModel) toast('已用本地边缘识别完成抠图，可用笔刷微调。');
    }
    worker.onmessage = ({ data: result }) => {
      if (worker !== segmentationWorker) return;
      if (result.status) $('stage-caption').textContent = result.status;
      else finish(result.alpha);
    };
    worker.onerror = () => finish();
    worker.postMessage({ pixels, width, height, inside, useModel });
  }
  run(true);
}

$('cut').onclick = cutOutline;
$('clear-outline').onclick = () => { outline = []; refreshActions(); scheduleRender(); };
$('use-as-is').onclick = () => useWholeImage('refine');
$('finish-refine').onclick = () => showMode('camera');
for (const tool of ['erase', 'restore']) $(tool).onclick = () => { brush = tool; updateBrushControls(); };
$('brush-size').oninput = $('feather').oninput = updateBrushControls;
function updateBrushControls() {
  for (const tool of ['erase', 'restore']) {
    $(tool).classList.toggle('selected', brush === tool);
    $(tool).setAttribute('aria-pressed', brush === tool);
  }
  for (const [slider, readout] of [['brush-size', 'brush-readout'], ['feather', 'feather-readout']]) {
    const input = $(slider);
    paintRange(input);
    $(readout).textContent = `${input.value} px`;
  }
  scheduleRender();
}

function undoBrush() {
  if (!strokes.length || drawing) return;
  strokes.pop();
  const c = ctx(mask);
  c.clearRect(0, 0, mask.width, mask.height);
  c.drawImage(baseMask, 0, 0);
  for (const stroke of strokes) {
    let previous = stroke.points[0];
    for (const point of stroke.points) { paintSegment(previous, point, stroke); previous = point; }
  }
  refreshActions();
  scheduleRender();
}
$('undo').onclick = undoBrush;
document.addEventListener('keydown', event => {
  if (mode === 'refine' && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z' && !event.target.matches('input,textarea')) {
    event.preventDefault(); undoBrush();
  }
});

function composite(width = source.width, height = source.height) {
  const canvas = canvasOf(width, height);
  const c = ctx(canvas);
  c.drawImage(source.canvas, 0, 0, width, height);
  c.globalCompositeOperation = 'destination-in';
  const feather = Number($('feather').value) * width / source.width;
  if (feather > 0) c.filter = `blur(${feather / 2}px)`;
  c.drawImage(mask, 0, 0, width, height);
  return canvas;
}

function trim(canvas) {
  const { width, height } = canvas;
  const { data } = ctx(canvas).getImageData(0, 0, width, height);
  let left = width, right = -1, top = height, bottom = -1;
  for (let y = 0, i = 3; y < height; y++) {
    for (let x = 0; x < width; x++, i += 4) {
      if (data[i] === 0) continue;
      left = Math.min(left, x); right = Math.max(right, x);
      top = Math.min(top, y); bottom = Math.max(bottom, y);
    }
  }
  if (right < 0) return null;
  const bounds = { x: left, y: top, width: right - left + 1, height: bottom - top + 1 };
  const output = canvasOf(bounds.width, bounds.height);
  ctx(output).drawImage(canvas, -left, -top);
  return { canvas: output, bounds };
}

function updateOrbitImage() {
  const scale = Math.min(1, 900 / Math.max(source.width, source.height));
  const cutout = trim(composite(Math.max(1, Math.round(source.width * scale)), Math.max(1, Math.round(source.height * scale))));
  orbitImage.hidden = !cutout;
  if (cutout) orbitImage.src = cutout.canvas.toDataURL('image/webp', .94);
  else toast('剪裁结果为空，请使用恢复笔刷补回主体。');
}

const ringSpec = [
  { key: 'yaw', color: '#f8ad52', rx: 1.12, ry: .38, tilt: 0, offset: Math.PI / 2, direction: -1 },
  { key: 'pitch', color: '#66dac5', rx: 1.04, ry: .39, tilt: -Math.PI / 2, offset: -Math.PI / 2, direction: 1 },
];
const radians = degrees => degrees * Math.PI / 180;
const degrees = radians => radians * 180 / Math.PI;

function ringPoint(ring, t, scale = 1) {
  const x = Math.cos(t) * ring.rx * scale;
  const y = Math.sin(t) * ring.ry * scale;
  return [ring.x + x * Math.cos(ring.tilt) - y * Math.sin(ring.tilt), ring.y + x * Math.sin(ring.tilt) + y * Math.cos(ring.tilt)];
}

function arc(c, ring, start, end, scale = 1) {
  c.beginPath();
  for (let i = 0; i <= 64; i++) {
    const p = ringPoint(ring, start + (end - start) * i / 64, scale);
    if (i === 0) c.moveTo(...p);
    else c.lineTo(...p);
  }
  c.stroke();
}

function ringContext(id, width, height) {
  const canvas = $(id);
  const dpi = Math.min(devicePixelRatio, 2);
  const w = Math.round(width * dpi), h = Math.round(height * dpi);
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  const c = ctx(canvas);
  c.setTransform(dpi, 0, 0, dpi, 0, 0);
  c.clearRect(0, 0, width, height);
  return c;
}

function renderRings() {
  const width = stage.clientWidth, height = stage.clientHeight;
  const back = ringContext('rings-back', width, height), front = ringContext('rings-front', width, height);
  const size = Math.min(width * .37, height * .36, 290) * zoom;
  const x = width / 2, y = height * .48;
  ringGeometry = ringSpec.map(spec => ({ ...spec, rx: size * spec.rx, ry: size * spec.ry, x, y }));
  back.strokeStyle = '#a7a3b328';
  back.lineWidth = 1;
  back.setLineDash([3, 6]);
  back.beginPath();
  back.moveTo(x - size * 1.28, y); back.lineTo(x + size * 1.28, y);
  back.moveTo(x, y - size * 1.1); back.lineTo(x, y + size * 1.1);
  back.stroke();
  back.setLineDash([]);
  for (const ring of ringGeometry) {
    const t = ring.offset + ring.direction * radians(angle[ring.key]);
    const [hx, hy] = ringPoint(ring, t);
    const handle = handles.find(item => item.dataset.axis === ring.key);
    handle.style.left = `${hx}px`;
    handle.style.top = `${hy}px`;
    handle.setAttribute('aria-label', `${axes.find(axis => axis.key === ring.key).label}角 ${angle[ring.key]}°，方向键调整`);
    back.strokeStyle = `${ring.color}5c`;
    back.lineWidth = 1.1;
    back.setLineDash([4, 4]);
    arc(back, ring, -Math.PI, 0);
    back.setLineDash([]);
    front.strokeStyle = `${ring.color}96`;
    front.lineWidth = 1.2;
    arc(front, ring, 0, Math.PI);
    front.strokeStyle = `${ring.color}60`;
    front.lineWidth = 1;
    for (let i = 0; i < 12; i++) {
      const p = i * Math.PI / 6;
      front.beginPath();
      front.moveTo(...ringPoint(ring, p, .982));
      front.lineTo(...ringPoint(ring, p, i % 3 === 0 ? 1.036 : 1.02));
      front.stroke();
    }
    front.strokeStyle = `${ring.color}dc`;
    front.lineWidth = 2;
    arc(front, ring, t - .16, t + .16);
  }
  orbitImage.style.setProperty('--subject-size', `${size * 1.47}px`);
}

for (const handle of handles) {
  const axis = axes.find(item => item.key === handle.dataset.axis);
  let drag = null;
  function targetAngle(event) {
    const ring = ringGeometry.find(item => item.key === axis.key);
    const box = $('camera-view').getBoundingClientRect();
    const x = event.clientX - box.left, y = event.clientY - box.top;
    let smallest = Infinity, nearest = 0;
    for (let i = 0; i < 720; i++) {
      const t = radians(i / 2);
      const [a, b] = ringPoint(ring, t);
      const distance = (a - x) ** 2 + (b - y) ** 2;
      if (distance < smallest) { smallest = distance; nearest = ring.direction * degrees(t - ring.offset); }
    }
    return nearest;
  }
  handle.onpointerdown = event => {
    if (event.button !== 0 || !ringGeometry.length) return;
    drag = { id: event.pointerId, last: targetAngle(event), value: angle[axis.key] };
    handle.setPointerCapture(event.pointerId);
    handle.classList.add('dragging');
  };
  handle.onpointermove = event => {
    if (drag?.id !== event.pointerId) return;
    const next = targetAngle(event);
    drag.value += ((next - drag.last + 540) % 360) - 180;
    drag.last = next;
    if (axis.key === 'pitch') drag.value = clamp(drag.value, axis.min, axis.max);
    else if (drag.value > 180 || drag.value < -180) drag.value = ((drag.value + 540) % 360) - 180;
    setAngle(axis, Math.round(drag.value));
  };
  handle.onpointerup = handle.onpointercancel = handle.onlostpointercapture = () => { drag = null; handle.classList.remove('dragging'); };
  handle.onkeydown = event => {
    const delta = ({ ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 })[event.key];
    if (!delta) return;
    event.preventDefault();
    setAngle(axis, angle[axis.key] + delta * (event.shiftKey ? 10 : 1));
  };
}

$('axis-controls').innerHTML = axes.map(({ key, label, english, min, max }) => `<div class="axis" data-axis="${key}">
  <div class="axis-head"><label class="axis-label" for="${key}-range"><i></i>${label} <small>${english}</small></label><div class="angle-field"><input id="${key}-number" type="number" min="${min}" max="${max}" aria-label="${label}角度" value="0"><span>°</span></div></div>
  <input type="range" id="${key}-range" min="${min}" max="${max}" value="0"><div class="range-ends"><span>${min}°</span><span>0°</span><span>+${max}°</span></div></div>`).join('');
$('presets').innerHTML = presets.map(([label], i) => `<button type="button" data-preset="${i}">${icon(i === 0 ? 'focus' : 'cube')}${label}</button>`).join('');

function paintRange(input) {
  const fill = (Number(input.value) - Number(input.min)) / (input.max - input.min) * 100;
  input.style.setProperty('--fill', `${fill}%`);
}
function updateAxes(skip) {
  for (const { key } of axes) {
    const slider = $(`${key}-range`);
    slider.value = angle[key];
    paintRange(slider);
    if (key !== skip) $(`${key}-number`).value = angle[key];
  }
  for (const button of $('presets').children) {
    const [, yaw, pitch] = presets[Number(button.dataset.preset)];
    const active = yaw === angle.yaw && pitch === angle.pitch;
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', active);
  }
  scheduleRender();
}
function setAngle(axis, value, skip) {
  angle[axis.key] = clamp(value, axis.min, axis.max);
  updateAxes(skip);
}
for (const axis of axes) {
  const number = $(`${axis.key}-number`);
  $(`${axis.key}-range`).oninput = event => setAngle(axis, Number(event.target.value));
  number.oninput = () => { if (Number.isFinite(number.valueAsNumber)) setAngle(axis, Math.round(number.valueAsNumber), axis.key); };
  number.onchange = () => { number.value = angle[axis.key]; };
}
for (const button of $('presets').children) button.onclick = () => {
  const [, yaw, pitch] = presets[Number(button.dataset.preset)];
  Object.assign(angle, { yaw, pitch }); updateAxes();
};
$('reset-angle').onclick = () => { Object.assign(angle, { yaw: 0, pitch: 0 }); updateAxes(); };

function cutoutForOutput() {
  if (!hasMask || busy) return null;
  const cutout = trim(composite());
  if (!cutout) toast('剪裁结果为空，请使用恢复笔刷补回主体。');
  return cutout;
}
function recipeForOutput() {
  const cutout = cutoutForOutput();
  if (!cutout) return null;
  return buildRecipe({
    angle, ratio: $('ratio').value, notes: $('notes').value.trim(), source, outline: appliedOutline,
    crop: cutout.bounds, feather: Number($('feather').value), cutout: cutout.canvas.toDataURL('image/png'),
  });
}
async function saveOutput(blob, filename, confirmation) {
  try {
    if (await exportBlob(blob, filename)) toast(confirmation);
  } catch (error) { toast(error.message); }
}
const stem = () => source.name.replace(/\.[^.]+$/, '') || '取景室';
$('export-json').onclick = () => {
  const recipe = recipeForOutput();
  if (!recipe) return;
  void saveOutput(new Blob([JSON.stringify(recipe, null, 2)], { type: 'application/json' }), `${stem()}-视角.json`, '已导出 JSON，含透明参考图与双语生成指令。');
};
$('export-png').onclick = () => {
  const cutout = cutoutForOutput();
  if (!cutout) return;
  const filename = `${stem()}-剪裁.png`;
  cutout.canvas.toBlob(blob => { if (blob) void saveOutput(blob, filename, '已保存透明 PNG。'); });
};

const apiForm = $('api-form');
function openSettings() {
  apiForm.elements.endpoint.value = api.endpoint;
  apiForm.elements.template.value = api.template;
  apiForm.elements.token.value = api.token || '';
  apiForm.elements.token.placeholder = api.hasToken ? '已保存，留空可继续使用' : '';
  $('remove-token-row').hidden = !api.hasToken;
  $('remove-token').checked = false;
  $('api-message').textContent = '';
  $('api-dialog').showModal();
}
$('api-settings').onclick = openSettings;
if (desktop) $('api-dialog').addEventListener('close', () => { apiForm.elements.token.value = ''; });
document.querySelectorAll('[data-close]').forEach(button => { button.onclick = () => $(button.dataset.close).close(); });
apiForm.onsubmit = async event => {
  event.preventDefault();
  const submit = apiForm.querySelector('[type=submit]');
  if (submit.disabled) return;
  submit.disabled = true;
  try {
    const values = Object.fromEntries([...new FormData(apiForm)].map(([key, value]) => [key, value.trim()]));
    if (values.endpoint) {
      const url = new URL(values.endpoint);
      if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw new Error('请输入有效的 HTTP 或 HTTPS 地址。');
      if (values.template) {
        const parsed = JSON.parse(values.template);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('请求模板必须是 JSON 对象。');
      }
    }
    if (desktop) {
      api = await desktopCall('saveService', {
        ...values,
        keepToken: Boolean(values.endpoint && api.hasToken && !values.token && !$('remove-token').checked),
      });
    } else api = values.endpoint ? values : { endpoint: '', token: '', template: '' };
    $('api-dialog').close();
    refreshActions();
    toast(api.endpoint ? '已保存接口设置。' : '已停用生图接口。');
  } catch (error) {
    $('api-message').textContent = error instanceof SyntaxError ? '请求模板不是有效的 JSON，请检查引号和括号。' : error.message;
  } finally {
    submit.disabled = false;
  }
};

$('test-connection').onclick = async () => {
  const endpoint = apiForm.elements.endpoint.value.trim();
  const button = $('test-connection');
  button.disabled = true;
  $('api-message').textContent = '正在检查服务地址…';
  try {
    const { status } = await desktopCall('testConnection', endpoint);
    $('api-message').textContent = `服务器已响应（HTTP ${status}）。此测试未提交图片或密钥，生成时才会验证访问权限和参考图支持。`;
  } catch (error) { $('api-message').textContent = error.message; }
  finally { button.disabled = false; }
};

const resultActions = ['cancel-generation', 'retry-generation', 'copy-result', 'save-result'];
function showResultImage(url) {
  const image = new Image();
  image.alt = '生成图片';
  image.src = url;
  image.onerror = () => {
    $('result').textContent = '接口返回了图片，但无法在本机打开。';
    $('save-result').hidden = $('copy-result').hidden = true;
  };
  $('result').replaceChildren(image);
  if (desktop) {
    $('save-result').hidden = $('copy-result').hidden = false;
    const perform = async operation => {
      $('result-message').textContent = '';
      try { await operation(); }
      catch (error) { $('result-message').textContent = error.message; }
    };
    $('save-result').onclick = () => perform(async () => {
      const blob = await (await fetch(url)).blob();
      const extension = { 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp', 'image/avif': 'avif' }[blob.type] || 'png';
      if (await exportBlob(blob, `生成图片.${extension}`)) $('result-message').textContent = '已保存图片。';
    });
    $('copy-result').onclick = () => perform(async () => {
      await image.decode();
      const canvas = canvasOf(image.naturalWidth, image.naturalHeight);
      ctx(canvas).drawImage(image, 0, 0);
      const blob = await new Promise(resolve => canvas.toBlob(resolve));
      if (!blob) throw new Error('无法复制该图片，请使用保存功能。');
      await desktopCall('copyImage', new Uint8Array(await blob.arrayBuffer()));
      $('result-message').textContent = '已复制到剪贴板。';
    });
    return;
  }
  const link = document.createElement('a');
  link.href = url;
  if (url.startsWith('blob:') || url.startsWith('data:')) link.download = '生成图片';
  else { link.target = '_blank'; link.rel = 'noopener noreferrer'; }
  link.textContent = '打开生成图片';
  $('result').append(link);
}

async function requestImage(recipe) {
  if (!recipe || !api.endpoint || generating) return;
  const { endpoint, token, template } = api;
  generating = true;
  const controller = new AbortController();
  generationController = controller;
  refreshActions();
  if (resultUrl) { URL.revokeObjectURL(resultUrl); resultUrl = ''; }
  resultActions.forEach(id => { $(id).hidden = true; });
  $('cancel-generation').hidden = false;
  $('result-message').textContent = '';
  $('result').textContent = '已提交参考图和机位，等待生图接口响应…';
  if (!$('result-dialog').open) $('result-dialog').showModal();
  try {
    let blob, data;
    if (desktop) {
      const result = await desktopCall('generate', recipe);
      if (result.mime) blob = new Blob([result.bytes], { type: result.mime });
      else data = result.data;
    } else {
      const response = await fetch('/api/generate', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: controller.signal,
        body: JSON.stringify({ endpoint, token, payload: mapTemplate(template ? JSON.parse(template) : null, recipe) }),
      });
      if (!response.ok) throw new Error((await response.json()).error || `HTTP ${response.status}`);
      if (response.headers.get('content-type')?.startsWith('image/')) blob = await response.blob();
      else data = await response.json();
    }
    controller.signal.throwIfAborted();
    if (blob) {
      resultUrl = URL.createObjectURL(blob);
      showResultImage(resultUrl);
    } else {
      const url = resultImageUrl(data, endpoint);
      if (url) showResultImage(url);
      else {
        const message = document.createElement('p');
        message.textContent = '生图接口返回了 JSON。任务编号和接口状态见下方响应。';
        const output = document.createElement('pre');
        output.textContent = JSON.stringify(data, null, 2);
        $('result').replaceChildren(message, output);
      }
    }
    if (!$('result-dialog').open) $('result-dialog').showModal();
  } catch (error) {
    const message = controller.signal.aborted
      ? '已停止等待。服务可能已经接收请求，并继续生成或计费。'
      : error instanceof TypeError ? '无法连接生图服务，请检查网络后再试。' : error.message;
    $('result').textContent = message;
    $('retry-generation').hidden = controller.signal.aborted;
    $('retry-generation').onclick = () => requestImage(recipe);
    if (!$('result-dialog').open) toast(message);
  } finally {
    $('cancel-generation').hidden = true;
    generationController = undefined;
    generating = false;
    refreshActions();
  }
}
$('generate').onclick = () => requestImage(recipeForOutput());
$('cancel-generation').onclick = () => {
  generationController?.abort();
  $('cancel-generation').hidden = true;
  if (desktop) void desktopCall('cancelGeneration').catch(error => toast(error.message));
};

updateBrushControls();
updateAxes();
refreshActions();
$('api-settings').disabled = false;
$('import').disabled = false;
loadImage('/assets/camera.webp', '示例相机.webp', true);
if (desktop) void initDesktop({ applySettings: settings => { api = settings; refreshActions(); }, openSettings, toast });
