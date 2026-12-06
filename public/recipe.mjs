export const axes = [
  { key: 'yaw', label: '偏航', english: 'YAW', min: -180, max: 180 },
  { key: 'pitch', label: '俯仰', english: 'PITCH', min: -89, max: 89 },
];

const round = value => Number(value.toFixed(6));
const rad = degrees => degrees * Math.PI / 180;
const cross = ([ax, ay, az], [bx, by, bz]) => [ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx];
const combine = (a, x, b, y) => a.map((value, i) => value * x + b[i] * y);

export function cameraPose({ yaw, pitch, roll = 0 }) {
  const azimuth = rad(yaw), elevation = rad(pitch), bank = rad(roll);
  const position = [Math.sin(azimuth) * Math.cos(elevation), Math.sin(elevation), Math.cos(azimuth) * Math.cos(elevation)];
  const right = [Math.cos(azimuth), 0, -Math.sin(azimuth)];
  const up = cross(position, right);
  const rightRolled = combine(right, Math.cos(bank), up, Math.sin(bank));
  const upRolled = combine(up, Math.cos(bank), right, -Math.sin(bank));
  return {
    convention: 'Right handed. +X is reference image right, +Y is up, +Z points from subject to reference camera. The subject stays fixed; the camera orbits the subject. Angles are relative to the supplied reference view.',
    signs: { yaw: 'Positive moves the camera to reference right, negative to left.', pitch: 'Positive elevates the camera, negative lowers it.', roll: 'Positive turns the rendered image clockwise from the unrolled view.' },
    degrees: { yaw, pitch, roll },
    radians: { yaw: round(azimuth), pitch: round(elevation), roll: round(bank) },
    orbit_radius_units: 1,
    target_xyz: [0, 0, 0],
    position_xyz: position.map(round),
    camera_basis_world: { right: rightRolled.map(round), up: upRolled.map(round), forward: position.map(value => round(-value)) },
    camera_to_world_row_major: position.map((value, i) => [rightRolled[i], upRolled[i], value, value].map(round)).concat([[0, 0, 0, 1]]),
    projection: { type: 'perspective', focal_length_35mm_equivalent_mm: 50, framing: 'Center the subject and keep its full silhouette in frame with breathing room.' },
  };
}

export function buildRecipe({ angle, ratio, notes, source, crop, outline, feather, cutout }) {
  const { yaw, pitch } = angle;
  const side = yaw === 0 ? 'front, aligned to the reference' : Math.abs(yaw) === 180 ? 'directly behind the reference-facing side' : `${Math.abs(yaw)} degrees toward the reference ${yaw > 0 ? 'right' : 'left'}`;
  const height = pitch === 0 ? 'at the reference elevation' : `${Math.abs(pitch)} degrees ${pitch > 0 ? 'above' : 'below'} the reference elevation`;
  const sideZh = yaw === 0 ? '正对参考图' : Math.abs(yaw) === 180 ? '绕到参考图正后方' : `向参考图${yaw > 0 ? '右' : '左'}侧绕行 ${Math.abs(yaw)}°`;
  const pitchZh = pitch === 0 ? '保持参考高度' : `${pitch > 0 ? '抬高' : '降低'}相机 ${Math.abs(pitch)}°`;
  const instructions = [
    'Generate one new photograph of the subject in the supplied transparent reference PNG. Use that PNG to identify the subject and preserve its identity, proportions, materials, colors and distinctive details.',
    `Keep the subject fixed. Move the camera ${side}, ${height}. Signed relative angles: yaw ${yaw}°, pitch ${pitch}°. Aim at the center of the subject with zero camera roll.`,
    `Render the actual newly visible surfaces in consistent perspective with a natural 50 mm-equivalent lens. Use ${ratio} composition, center the full subject and keep clear margins. Infer unseen surfaces from the visible design. Do not render guides, overlays or angle labels.`,
  ];
  const [rw, rh] = ratio.split(':').map(Number);
  const unit = Math.round(1024 / Math.max(rw, rh));
  return {
    schema: 'qujing-studio.camera-recipe', schema_version: '1.0.0', intent: 'novel-view image generation from a cutout reference',
    prompt: `${instructions.join(' ')}${notes ? ` Additional direction: ${notes}` : ''}`,
    prompt_zh: `根据附带的透明 PNG 生成同一主体的新视角照片，并保留比例、结构、材质、颜色和标志性细节。主体保持固定。以参考图为基准，${sideZh}，${pitchZh}。对准主体中心，保持画面水平，采用约 50mm 等效自然透视，以 ${ratio} 画幅完整呈现主体。根据可见结构合理补全遮挡面，去除参考图的背景并避免生成辅助轨道和标记。${notes ? `补充描述：${notes}` : ''}`,
    negative_prompt: 'wrong viewpoint, unchanged viewpoint when a change is requested, mirrored subject, changed identity, changed proportions, warped geometry, duplicate subject, clipped silhouette, reference background, perspective guides, camera orbit rings, angle annotations, watermark',
    camera: cameraPose({ yaw, pitch }),
    output: { width_px: rw * unit, height_px: rh * unit, aspect_ratio: ratio, images: 1, framing: 'centered full subject', background: notes ? 'Follow additional direction if specified; otherwise neutral and unobtrusive.' : 'Neutral and unobtrusive.' },
    reference: {
      role: 'appearance and identity reference; supplied view is the zero pose',
      source: { filename: source.name, original_size_px: [source.originalWidth, source.originalHeight], working_size_px: [source.width, source.height] },
      image: { mime_type: 'image/png', encoding: 'base64', data_url: cutout, width_px: crop.width, height_px: crop.height, alpha: 'straight; 0 transparent, 255 opaque' },
      crop_in_working_image_px: crop,
      outline_normalized_xy: outline.map(({ x, y }) => [round(x / source.width), round(y / source.height)]),
      outline_origin: 'top-left of working image; final segmentation and brush edits are embedded in PNG alpha',
      edge_feather_px: feather,
    },
    additional_direction: notes,
    integration: { text_input: 'Use prompt (or prompt_zh).', image_input: 'Decode reference.image.data_url and attach it as an image reference when the model supports one.', camera_input: 'Use camera.degrees or camera.camera_to_world_row_major if native camera conditioning is available.', limitations: 'A single photo omits occluded geometry. Exact view and identity depend on the model, image-reference support and camera conditioning. Text-only models cannot use the embedded pixels.' },
  };
}

export function mapTemplate(template, recipe) {
  if (!template) return recipe;
  const values = { $prompt: recipe.prompt, $negativePrompt: recipe.negative_prompt, $image: recipe.reference.image.data_url, $width: recipe.output.width_px, $height: recipe.output.height_px, $recipe: recipe };
  function replace(value) {
    if (typeof value === 'string' && Object.hasOwn(values, value)) return values[value];
    if (Array.isArray(value)) return value.map(replace);
    if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, replace(item)]));
    return value;
  }
  return replace(template);
}
