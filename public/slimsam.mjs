import { outlineDistance } from './segment.mjs';

const modelId = 'Xenova/slimsam-77-uniform';
const revision = 'd827ef090922d0c7b96fc6111908fb996ff3d1c1';

function pointsFromOutline({ pixels, width, height, inside }) {
  const distance = outlineDistance(inside, width, height);
  let center = -1;
  for (let p = 0; p < inside.length; p++) {
    if (inside[p] && pixels[p * 4 + 3] >= 8 && (center < 0 || distance[p] > distance[center])) center = p;
  }
  if (center < 0) throw new Error('No visible point in outline');

  const x = center % width, y = Math.floor(center / width);
  const background = Array(4).fill(-1);
  const threshold = Math.max(3, distance[center] * .5);
  for (let p = 0; p < inside.length; p++) {
    if (inside[p] || distance[p] < threshold) continue;
    const quadrant = (p % width >= x ? 1 : 0) + (Math.floor(p / width) >= y ? 2 : 0);
    const current = background[quadrant];
    if (current < 0 || distance[p] > distance[current]) background[quadrant] = p;
  }
  const indices = [center, ...background.filter(point => point >= 0)];
  return {
    center,
    input_points: [indices.map(point => [point % width, Math.floor(point / width)])],
    input_labels: [indices.map(point => point === center ? 1 : 0)],
  };
}

function chooseMask(masks, scores, inside, center) {
  const area = inside.reduce((sum, value) => sum + value, 0);
  let bestScore = -Infinity;
  let bestMask;
  for (let i = 0; i < scores.length; i++) {
    const candidate = masks.subarray(i * inside.length, (i + 1) * inside.length);
    if (!candidate[center]) continue;
    let overlap = 0, size = 0;
    for (let p = 0; p < candidate.length; p++) {
      size += candidate[p];
      overlap += candidate[p] * inside[p];
    }
    const intersectionOverUnion = overlap / (area + size - overlap);
    if (intersectionOverUnion < .18 || overlap < .55 * size) continue;
    const score = intersectionOverUnion + .3 * scores[i];
    if (score > bestScore) {
      bestScore = score;
      bestMask = candidate;
    }
  }
  return bestMask ? Uint8ClampedArray.from(bestMask, value => value * 255) : null;
}

export async function segmentSubject(data) {
  const { center, ...prompts } = pointsFromOutline(data);
  const packaged = self.location.protocol === 'qujing:';
  const runtime = packaged ? '/vendor/transformers.min.js' : 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1';
  const { env, SamModel, AutoProcessor, RawImage } = await import(runtime);
  env.allowLocalModels = packaged;
  if (packaged) {
    env.allowRemoteModels = false;
    env.localModelPath = new URL('/models/', self.location.href).href;
    env.useBrowserCache = false;
    env.backends.onnx.wasm.wasmPaths = new URL('/vendor/', self.location.href).href;
  }
  env.backends.onnx.wasm.numThreads = 1;
  const [model, processor] = await Promise.all([
    SamModel.from_pretrained(modelId, { revision, device: 'wasm', dtype: 'q8' }),
    AutoProcessor.from_pretrained(modelId, { revision }),
  ]);
  self.postMessage({ status: '正在识别主体…' });
  const image = new RawImage(data.pixels, data.width, data.height, 4);
  const inputs = await processor(image, prompts);
  const { pred_masks, iou_scores } = await model(inputs);
  const [masks] = await processor.post_process_masks(pred_masks, inputs.original_sizes, inputs.reshaped_input_sizes);
  return chooseMask(masks.data, iou_scores.data, data.inside, center);
}
