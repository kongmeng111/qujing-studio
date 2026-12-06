import { createHash } from 'node:crypto';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { releaseConfig } from './release-config.mjs';

const release = releaseConfig();
const root = fileURLToPath(new URL('../', import.meta.url));
const assets = join(root, 'desktop-assets');
const cache = join(root, '.desktop-cache/slimsam');
const modelId = 'Xenova/slimsam-77-uniform';
const revision = 'd827ef090922d0c7b96fc6111908fb996ff3d1c1';
const checksums = {
  'config.json': '6339884f168658d3ca6473b486973913fb33e84e625e06ae2dd7b4a808187419',
  'preprocessor_config.json': '225545a743c654e3c495ec6f545a0eaba57c8ba3fbbd8483b3cb1c0fc58db517',
  'onnx/prompt_encoder_mask_decoder_quantized.onnx': 'cb90b279f549d2cab7fd6e20c38522438c65d84bdcca3d2a764cff7d857fdce2',
  'onnx/vision_encoder_quantized.onnx': 'cce23c7b2e5d4f330932738fb67ba518e04b0d99ccdd1cccd22a7da4e01f2971',
  'README.md': '4bf3289c5200c99bb64cdb0ff55ffa470bed71853f1ddfbccabcf44874a1886b',
};
const digest = bytes => bytes && createHash('sha256').update(bytes).digest('hex');

for (const [file, checksum] of Object.entries(checksums)) {
  const local = join(cache, file);
  let bytes = await readFile(local).catch(error => { if (error.code !== 'ENOENT') throw error; });
  if (digest(bytes) !== checksum) {
    console.log(`Downloading SlimSAM ${file}`);
    const source = `https://huggingface.co/${modelId}/resolve/${revision}/${file}`;
    const response = await fetch(source, { signal: AbortSignal.timeout(120_000) });
    if (!response.ok) throw new Error(`SlimSAM download failed: HTTP ${response.status} (${file})`);
    bytes = Buffer.from(await response.arrayBuffer());
    if (digest(bytes) !== checksum) throw new Error(`SlimSAM checksum mismatch: ${file}`);
    await mkdir(dirname(local), { recursive: true });
    await writeFile(local, bytes);
  }
  const packaged = join(assets, 'models', modelId, file);
  await mkdir(dirname(packaged), { recursive: true });
  await writeFile(packaged, bytes);
}

const vendor = join(assets, 'vendor');
await mkdir(vendor, { recursive: true });
const transformers = join(root, 'node_modules/@huggingface/transformers');
for (const file of ['transformers.min.js', 'ort-wasm-simd-threaded.jsep.mjs', 'ort-wasm-simd-threaded.jsep.wasm']) {
  await copyFile(join(transformers, 'dist', file), join(vendor, file));
}
await copyFile(join(transformers, 'LICENSE'), join(vendor, 'LICENSE-transformers'));
for (const name of ['onnxruntime-LICENSE.txt', 'onnxruntime-ThirdPartyNotices.txt', 'SlimSAM-LICENSE.txt']) {
  await copyFile(join(root, 'build/licenses', name), join(vendor, name));
}
await writeFile(join(assets, 'release.json'), JSON.stringify(release));
