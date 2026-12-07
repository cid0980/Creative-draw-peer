import type { StrokePoint } from '../types';

interface PackedLayer {
  inDim: number;
  outDim: number;
  wScale: number;
  wB64: string;
  b: number[];
}

interface PackedNetwork {
  classes: string[];
  layers: PackedLayer[];
}

interface PackedBundle {
  math: PackedNetwork;
  letters: PackedNetwork;
}

interface DecodedLayer {
  inDim: number;
  outDim: number;
  weights: Float32Array; // dequantized (outDim * inDim)
  bias: Float32Array;
}

export interface DecodedNetwork {
  classes: string[];
  layers: DecodedLayer[];
}

let cachedModels: { math: DecodedNetwork; letters: DecodedNetwork } | null = null;
let loadPromise: Promise<{ math: DecodedNetwork; letters: DecodedNetwork } | null> | null =
  null;

function decodeBase64Int8ToFloat32(b64: string, scale: number): Float32Array {
  const binaryStr = atob(b64);
  const len = binaryStr.length;
  const out = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    const byte = binaryStr.charCodeAt(i);
    const signed = byte > 127 ? byte - 256 : byte;
    out[i] = signed * scale;
  }
  return out;
}

function decodeNetwork(packed: PackedNetwork): DecodedNetwork {
  return {
    classes: packed.classes,
    layers: packed.layers.map((l) => ({
      inDim: l.inDim,
      outDim: l.outDim,
      weights: decodeBase64Int8ToFloat32(l.wB64, l.wScale),
      bias: new Float32Array(l.b),
    })),
  };
}

export function preloadHandwritingModels(): Promise<{
  math: DecodedNetwork;
  letters: DecodedNetwork;
} | null> {
  if (cachedModels) return Promise.resolve(cachedModels);
  if (loadPromise) return loadPromise;

  if (typeof fetch !== 'function') {
    return Promise.resolve(null);
  }

  loadPromise = fetch('./models/hw-mlp-int8.json')
    .then((res) => {
      if (!res.ok) throw new Error('Model fetch failed');
      return res.json() as Promise<PackedBundle>;
    })
    .then((bundle) => {
      cachedModels = {
        math: decodeNetwork(bundle.math),
        letters: decodeNetwork(bundle.letters),
      };
      return cachedModels;
    })
    .catch(() => null);

  return loadPromise;
}

export function setHandwritingModelsFromBundle(bundle: PackedBundle): {
  math: DecodedNetwork;
  letters: DecodedNetwork;
} {
  cachedModels = {
    math: decodeNetwork(bundle.math),
    letters: decodeNetwork(bundle.letters),
  };
  return cachedModels;
}

export function getLoadedHandwritingModels(): {
  math: DecodedNetwork;
  letters: DecodedNetwork;
} | null {
  return cachedModels;
}

/**
 * Pure software rasterizer + MNIST-exact 28x28 center-of-mass normalizer!
 * Works identically in browser and Node/headless tests with zero DOM Canvas quirks.
 */
export function rasterizeStrokesTo28x28(strokes: StrokePoint[][]): Float32Array {
  const HI_RES = 84;
  const hiBuf = new Float32Array(HI_RES * HI_RES);

  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;

  for (const s of strokes) {
    for (const p of s) {
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.x > maxX) maxX = p.x;
      if (p.y > maxY) maxY = p.y;
    }
  }

  if (!Number.isFinite(minX)) {
    return new Float32Array(784);
  }

  const rawW = Math.max(1, maxX - minX);
  const rawH = Math.max(1, maxY - minY);
  const span = Math.max(rawW, rawH, 8);
  const margin = 10;
  const usable = HI_RES - margin * 2;
  const scaleToHi = usable / span;
  const offsetX = margin + (usable - rawW * scaleToHi) / 2;
  const offsetY = margin + (usable - rawH * scaleToHi) / 2;

  const brushRadius = 2.6;
  const rCeil = Math.ceil(brushRadius + 1);

  const stampDisc = (cx: number, cy: number) => {
    const ix0 = Math.max(0, Math.floor(cx - rCeil));
    const ix1 = Math.min(HI_RES - 1, Math.ceil(cx + rCeil));
    const iy0 = Math.max(0, Math.floor(cy - rCeil));
    const iy1 = Math.min(HI_RES - 1, Math.ceil(cy + rCeil));

    for (let y = iy0; y <= iy1; y++) {
      for (let x = ix0; x <= ix1; x++) {
        const d = Math.hypot(x - cx, y - cy);
        if (d <= brushRadius + 0.75) {
          const alpha =
            d <= brushRadius - 0.5
              ? 1.0
              : Math.max(0, 1 - (d - (brushRadius - 0.5)) / 1.25);
          const idx = y * HI_RES + x;
          if (alpha > hiBuf[idx]) hiBuf[idx] = alpha;
        }
      }
    }
  };

  for (const s of strokes) {
    if (s.length === 0) continue;
    if (s.length === 1) {
      const hx = (s[0].x - minX) * scaleToHi + offsetX;
      const hy = (s[0].y - minY) * scaleToHi + offsetY;
      stampDisc(hx, hy);
      continue;
    }
    for (let i = 1; i < s.length; i++) {
      const x0 = (s[i - 1].x - minX) * scaleToHi + offsetX;
      const y0 = (s[i - 1].y - minY) * scaleToHi + offsetY;
      const x1 = (s[i].x - minX) * scaleToHi + offsetX;
      const y1 = (s[i].y - minY) * scaleToHi + offsetY;
      const segLen = Math.hypot(x1 - x0, y1 - y0);
      const steps = Math.max(1, Math.ceil(segLen * 1.5));
      for (let k = 0; k <= steps; k++) {
        const t = k / steps;
        stampDisc(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t);
      }
    }
  }

  // Exact MNIST bounding crop (> 0.08) -> fit inside 20x20 -> center-of-mass inside 28x28
  let bx0 = HI_RES,
    by0 = HI_RES,
    bx1 = 0,
    by1 = 0;
  let found = false;
  for (let y = 0; y < HI_RES; y++) {
    for (let x = 0; x < HI_RES; x++) {
      if (hiBuf[y * HI_RES + x] > 0.08) {
        if (x < bx0) bx0 = x;
        if (x + 1 > bx1) bx1 = x + 1;
        if (y < by0) by0 = y;
        if (y + 1 > by1) by1 = y + 1;
        found = true;
      }
    }
  }

  if (!found) return new Float32Array(784);

  const cw = Math.max(1, bx1 - bx0);
  const ch = Math.max(1, by1 - by0);
  const scale20 = 20.0 / Math.max(cw, ch);
  const nw = Math.max(1, Math.round(cw * scale20));
  const nh = Math.max(1, Math.round(ch * scale20));

  const canvas28 = new Float32Array(784);
  const ox = Math.floor((28 - nw) / 2);
  const oy = Math.floor((28 - nh) / 2);

  // Bilinear downsample from hiBuf[by0..by1, bx0..bx1] into (nw, nh)
  for (let dy = 0; dy < nh; dy++) {
    const sy = by0 + ((dy + 0.5) / nh) * ch - 0.5;
    const sy0 = Math.max(by0, Math.min(by1 - 1, Math.floor(sy)));
    const sy1 = Math.max(by0, Math.min(by1 - 1, sy0 + 1));
    const fy = Math.max(0, Math.min(1, sy - sy0));

    for (let dx = 0; dx < nw; dx++) {
      const sx = bx0 + ((dx + 0.5) / nw) * cw - 0.5;
      const sx0 = Math.max(bx0, Math.min(bx1 - 1, Math.floor(sx)));
      const sx1 = Math.max(bx0, Math.min(bx1 - 1, sx0 + 1));
      const fx = Math.max(0, Math.min(1, sx - sx0));

      const v00 = hiBuf[sy0 * HI_RES + sx0];
      const v10 = hiBuf[sy0 * HI_RES + sx1];
      const v01 = hiBuf[sy1 * HI_RES + sx0];
      const v11 = hiBuf[sy1 * HI_RES + sx1];
      const val =
        v00 * (1 - fx) * (1 - fy) +
        v10 * fx * (1 - fy) +
        v01 * (1 - fx) * fy +
        v11 * fx * fy;

      canvas28[(oy + dy) * 28 + (ox + dx)] = val;
    }
  }

  // Center-of-mass shift (clamped +-3px)
  let mass = 0,
    sumX = 0,
    sumY = 0;
  for (let y = 0; y < 28; y++) {
    for (let x = 0; x < 28; x++) {
      const v = canvas28[y * 28 + x];
      mass += v;
      sumX += v * x;
      sumY += v * y;
    }
  }

  let final28 = canvas28;
  if (mass > 0) {
    const cx = sumX / mass;
    const cy = sumY / mass;
    const shiftX = Math.max(-3, Math.min(3, Math.round(13.5 - cx)));
    const shiftY = Math.max(-3, Math.min(3, Math.round(13.5 - cy)));
    if (shiftX !== 0 || shiftY !== 0) {
      final28 = new Float32Array(784);
      for (let y = 0; y < 28; y++) {
        const ny = y + shiftY;
        if (ny < 0 || ny >= 28) continue;
        for (let x = 0; x < 28; x++) {
          const nx = x + shiftX;
          if (nx < 0 || nx >= 28) continue;
          final28[ny * 28 + nx] = canvas28[y * 28 + x];
        }
      }
    }
  }

  let maxVal = 0;
  for (let i = 0; i < 784; i++) {
    if (final28[i] > maxVal) maxVal = final28[i];
  }
  if (maxVal > 0) {
    for (let i = 0; i < 784; i++) {
      final28[i] /= maxVal;
    }
  }

  return final28;
}

export interface NeuralPrediction {
  symbol: string;
  prob: number;
}

export function runNeuralClassifier(
  net: DecodedNetwork,
  input784: Float32Array,
  topK = 3
): NeuralPrediction[] {
  let acts: Float32Array = input784;

  for (let l = 0; l < net.layers.length; l++) {
    const layer = net.layers[l];
    const isLast = l === net.layers.length - 1;
    const next = new Float32Array(layer.outDim);
    const W = layer.weights;
    const B = layer.bias;
    const inDim = layer.inDim;

    for (let o = 0; o < layer.outDim; o++) {
      let sum = B[o];
      const rowOffset = o * inDim;
      for (let i = 0; i < inDim; i++) {
        sum += W[rowOffset + i] * acts[i];
      }
      next[o] = isLast ? sum : sum > 0 ? sum : 0; // ReLU on hidden layers
    }
    acts = next;
  }

  // Softmax probabilities
  let maxLogit = -Infinity;
  for (let i = 0; i < acts.length; i++) {
    if (acts[i] > maxLogit) maxLogit = acts[i];
  }

  let expSum = 0;
  const probs = new Float32Array(acts.length);
  for (let i = 0; i < acts.length; i++) {
    const e = Math.exp(acts[i] - maxLogit);
    probs[i] = e;
    expSum += e;
  }

  const scored: NeuralPrediction[] = [];
  for (let i = 0; i < probs.length; i++) {
    scored.push({
      symbol: net.classes[i],
      prob: probs[i] / (expSum || 1),
    });
  }

  scored.sort((a, b) => b.prob - a.prob);
  return scored.slice(0, topK);
}
