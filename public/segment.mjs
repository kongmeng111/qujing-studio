export function outlineDistance(inside, width, height) {
  const count = inside.length;
  const distance = new Float32Array(count);
  for (let p = 0; p < count; p++) {
    const x = p % width;
    const y = Math.floor(p / width);
    const edge = (x > 0 && inside[p] !== inside[p - 1]) || (x + 1 < width && inside[p] !== inside[p + 1]) ||
      (y > 0 && inside[p] !== inside[p - width]) || (y + 1 < height && inside[p] !== inside[p + width]);
    distance[p] = edge ? 0.5 : count;
  }
  for (const direction of [1, -1]) {
    for (let i = 0; i < count; i++) {
      const p = direction > 0 ? i : count - 1 - i;
      const x = p % width;
      const previous = p - direction * width;
      const hasLeft = x > 0;
      const hasRight = x + 1 < width;
      if (direction > 0 ? hasLeft : hasRight) distance[p] = Math.min(distance[p], distance[p - direction] + 1);
      if (previous < 0 || previous >= count) continue;
      distance[p] = Math.min(distance[p], distance[previous] + 1);
      if (hasLeft) distance[p] = Math.min(distance[p], distance[previous - 1] + Math.SQRT2);
      if (hasRight) distance[p] = Math.min(distance[p], distance[previous + 1] + Math.SQRT2);
    }
  }

  return distance;
}

// Use the rough outline as a color-sampling guide and let the image edges place the cut.
export function segment({ pixels, width, height, inside }) {
  const count = inside.length;
  const distance = outlineDistance(inside, width, height);
  let maxDepth = 0;
  for (let p = 0; p < count; p++) if (inside[p]) maxDepth = Math.max(maxDepth, distance[p]);
  const innerBand = Math.max(3, maxDepth * .55);
  const outerBand = Math.max(5, maxDepth * .65);
  const foreground = new Float32Array(512);
  const background = new Float32Array(512);
  const bins = new Uint16Array(count);
  function addSample(histogram, bin) {
    histogram[bin] += 4;
    for (const [shift, step] of [[0, 1], [3, 8], [6, 64]]) {
      const channel = (bin >> shift) & 7;
      if (channel > 0) histogram[bin - step]++;
      if (channel < 7) histogram[bin + step]++;
    }
  }
  let contrastSum = 0;
  function contrast(p, q) {
    const offset = p * 4;
    const other = q * 4;
    const r = pixels[offset] - pixels[other];
    const g = pixels[offset + 1] - pixels[other + 1];
    const b = pixels[offset + 2] - pixels[other + 2];
    const a = pixels[offset + 3] - pixels[other + 3];
    return r * r + g * g + b * b + a * a;
  }
  for (let p = 0; p < count; p++) {
    const offset = p * 4;
    const bin = ((pixels[offset] >> 5) << 6) | ((pixels[offset + 1] >> 5) << 3) | (pixels[offset + 2] >> 5);
    bins[p] = bin;
    if (pixels[offset + 3] < 8 || (!inside[p] && distance[p] >= outerBand * .65)) addSample(background, bin);
    else if (inside[p] && distance[p] >= innerBand) addSample(foreground, bin);
    if (p % width) contrastSum += contrast(p, p - 1);
    if (p >= width) contrastSum += contrast(p, p - width);
  }
  const total = histogram => histogram.reduce((sum, value) => sum + value + .35, 0);
  const fgTotal = total(foreground);
  const bgTotal = total(background);
  const beta = (2 * count - width - height) / Math.max(1, 2 * contrastSum);
  const link = (p, q) => .28 + 5.5 * Math.exp(-beta * contrast(p, q));
  const graph = new CutGraph(count + 2, count * 8);
  const source = count;
  const sink = count + 1;
  for (let p = 0; p < count; p++) {
    const bin = bins[p];
    const logOdds = Math.log(((foreground[bin] + .35) * bgTotal) / ((background[bin] + .35) * fgTotal));
    const bias = inside[p] ? distance[p] / innerBand : -distance[p] / outerBand;
    const score = Math.max(-3.5, Math.min(3.5, logOdds)) + .85 * Math.min(1, bias);
    const clear = pixels[p * 4 + 3] < 8;
    const outside = !inside[p] && distance[p] >= outerBand;
    const core = inside[p] && distance[p] > maxDepth * .78 && logOdds > .55;
    const terminal = clear || outside ? -500 : core ? 500 : score;
    if (terminal >= 0) graph.add(source, p, terminal);
    else graph.add(p, sink, -terminal);
    if (p % width) { const cost = link(p, p - 1); graph.add(p, p - 1, cost, cost); }
    if (p >= width) { const cost = link(p, p - width); graph.add(p, p - width, cost, cost); }
  }
  const reachable = graph.cut(source, sink);
  const alpha = new Uint8ClampedArray(count);
  let boundary = 0, supported = 0;
  for (let p = 0; p < count; p++) {
    const kept = reachable[p] >= 0;
    alpha[p] = kept ? 255 : 0;
    if (p % width && kept !== (reachable[p - 1] >= 0)) {
      boundary++;
      if (contrast(p, p - 1) >= 36) supported++;
    }
    if (p >= width && kept !== (reachable[p - width] >= 0)) {
      boundary++;
      if (contrast(p, p - width) >= 36) supported++;
    }
  }
  // A cut through a flat region has no visible edge to confirm the rough outline.
  if (!boundary || supported / boundary < .08) alpha.fill(0);
  return alpha;
}

class CutGraph {
  constructor(nodes, capacity) {
    this.head = new Int32Array(nodes).fill(-1);
    this.next = new Int32Array(capacity);
    this.to = new Int32Array(capacity);
    this.weight = new Float32Array(capacity);
    this.level = new Int32Array(nodes);
    this.queue = new Int32Array(nodes);
    this.active = new Int32Array(nodes);
    this.size = 0;
  }

  add(from, to, capacity, reverse = 0) {
    this.connect(from, to, capacity);
    this.connect(to, from, reverse);
  }

  connect(from, to, capacity) {
    const index = this.size++;
    this.next[index] = this.head[from];
    this.head[from] = index;
    this.to[index] = to;
    this.weight[index] = capacity;
  }

  cut(source, sink) {
    while (this.search(source, sink)) {
      this.active.set(this.head);
      while (this.push(source, sink, Infinity) > .0001) { /* drain the current level graph */ }
    }
    return this.level;
  }

  search(source, sink) {
    this.level.fill(-1);
    this.level[source] = 0;
    this.queue[0] = source;
    let end = 1;
    for (let i = 0; i < end; i++) {
      const node = this.queue[i];
      for (let edge = this.head[node]; edge >= 0; edge = this.next[edge]) {
        const to = this.to[edge];
        if (this.weight[edge] <= .0001 || this.level[to] >= 0) continue;
        this.level[to] = this.level[node] + 1;
        this.queue[end++] = to;
      }
    }
    return this.level[sink] >= 0;
  }

  push(node, sink, limit) {
    if (node === sink) return limit;
    while (this.active[node] >= 0) {
      const edge = this.active[node];
      const to = this.to[edge];
      if (this.weight[edge] > .0001 && this.level[to] === this.level[node] + 1) {
        const flow = this.push(to, sink, Math.min(limit, this.weight[edge]));
        if (flow > .0001) {
          this.weight[edge] -= flow;
          this.weight[edge ^ 1] += flow;
          return flow;
        }
      }
      this.active[node] = this.next[edge];
    }
    return 0;
  }
}

if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) {
  self.onmessage = async ({ data }) => {
    try {
      const alpha = data.useModel ? await (await import('./slimsam.mjs')).segmentSubject(data) : segment(data);
      if (!alpha?.includes(255)) throw new Error('Empty mask');
      self.postMessage({ alpha }, [alpha.buffer]);
    } catch (error) {
      self.postMessage({ error: error.message });
    }
  };
}
