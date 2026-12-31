// Splits the photo into two layers so the camera can move without rubber-sheet edges:
// a foreground (him + railing) cut out by depth, and a background with the hole filled in.

export interface Layers {
  /** Background colour with the foreground painted out. */
  background: HTMLCanvasElement;
  /** RGBA per pixel, top row first: foreground depth, foreground mask, background depth, unused. */
  data: Uint8Array;
  width: number;
  height: number;
}

// Depth bytes (brighter = closer): the sea stays below ~100, him and the railing above ~125.
const MASK_LOW = 100;
const MASK_HIGH = 125;
/** Keeps silhouette-contaminated pixels out of the background fill. */
const HOLE_GROW = 7;
/** Must exceed one mesh cell so triangles spanning a depth jump are always masked away. */
const DEPTH_GROW = 10;
const DEPTH_SMOOTH = 3;

function smoothstep(a: number, b: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/** Separable max or mean filter over a square window. */
function filter(src: Float32Array, w: number, h: number, r: number, mode: 'max' | 'mean'): Float32Array {
  const pass = (input: Float32Array, horizontal: boolean) => {
    const out = new Float32Array(input.length);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let acc = 0;
        for (let k = -r; k <= r; k++) {
          const sx = horizontal ? Math.min(w - 1, Math.max(0, x + k)) : x;
          const sy = horizontal ? y : Math.min(h - 1, Math.max(0, y + k));
          const v = input[sy * w + sx];
          acc = mode === 'max' ? Math.max(acc, v) : acc + v;
        }
        out[y * w + x] = mode === 'max' ? acc : acc / (2 * r + 1);
      }
    }
    return out;
  };
  return pass(pass(src, true), false);
}

/**
 * Push-pull hole filling on 4-channel pixels. `weight` is 1 where the pixel is trusted, 0 in holes.
 * Mutates `pixels` in place.
 */
function pushPull(pixels: Float32Array, weight: Float32Array, w: number, h: number): void {
  if (w <= 1 && h <= 1) return;
  const cw = Math.ceil(w / 2);
  const ch = Math.ceil(h / 2);
  const coarse = new Float32Array(cw * ch * 4);
  const coarseWeight = new Float32Array(cw * ch);

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const j = (y >> 1) * cw + (x >> 1);
      coarseWeight[j] += weight[i];
      for (let c = 0; c < 4; c++) coarse[j * 4 + c] += pixels[i * 4 + c] * weight[i];
    }
  }
  for (let j = 0; j < cw * ch; j++) {
    if (coarseWeight[j] > 0) {
      for (let c = 0; c < 4; c++) coarse[j * 4 + c] /= coarseWeight[j];
    }
    coarseWeight[j] = Math.min(1, coarseWeight[j]);
  }

  pushPull(coarse, coarseWeight, cw, ch);

  for (let y = 0; y < h; y++) {
    const cy = Math.min(ch - 1, Math.max(0, (y - 0.5) / 2));
    const y0 = Math.floor(cy);
    const y1 = Math.min(ch - 1, y0 + 1);
    const fy = cy - y0;
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const k = weight[i];
      if (k >= 1) continue;
      const cx = Math.min(cw - 1, Math.max(0, (x - 0.5) / 2));
      const x0 = Math.floor(cx);
      const x1 = Math.min(cw - 1, x0 + 1);
      const fx = cx - x0;
      for (let c = 0; c < 4; c++) {
        const top = coarse[(y0 * cw + x0) * 4 + c] * (1 - fx) + coarse[(y0 * cw + x1) * 4 + c] * fx;
        const bottom = coarse[(y1 * cw + x0) * 4 + c] * (1 - fx) + coarse[(y1 * cw + x1) * 4 + c] * fx;
        pixels[i * 4 + c] = pixels[i * 4 + c] * k + (top * (1 - fy) + bottom * fy) * (1 - k);
      }
    }
  }
}

function readPixels(image: HTMLImageElement, w: number, h: number) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('2D canvas unavailable');
  ctx.drawImage(image, 0, 0, w, h);
  return { canvas, ctx, pixels: ctx.getImageData(0, 0, w, h) };
}

export function buildLayers(photo: HTMLImageElement, depthImage: HTMLImageElement): Layers {
  const w = depthImage.naturalWidth;
  const h = depthImage.naturalHeight;
  const count = w * h;

  const depthBytes = readPixels(depthImage, w, h).pixels.data;
  const depth = new Float32Array(count);
  const mask = new Float32Array(count);
  const solid = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    depth[i] = depthBytes[i * 4];
    mask[i] = smoothstep(MASK_LOW, MASK_HIGH, depth[i]);
    solid[i] = mask[i] > 0.1 ? 1 : 0;
  }

  const hole = filter(solid, w, h, HOLE_GROW, 'max');
  const foregroundDepth = filter(filter(depth, w, h, DEPTH_GROW, 'max'), w, h, DEPTH_SMOOTH, 'mean');

  const { canvas, ctx, pixels } = readPixels(photo, w, h);
  const known = new Float32Array(count);
  const fill = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    known[i] = 1 - hole[i];
    fill[i * 4] = pixels.data[i * 4];
    fill[i * 4 + 1] = pixels.data[i * 4 + 1];
    fill[i * 4 + 2] = pixels.data[i * 4 + 2];
    fill[i * 4 + 3] = depth[i];
  }
  pushPull(fill, known, w, h);

  const backgroundDepth = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    pixels.data[i * 4] = fill[i * 4];
    pixels.data[i * 4 + 1] = fill[i * 4 + 1];
    pixels.data[i * 4 + 2] = fill[i * 4 + 2];
    backgroundDepth[i] = fill[i * 4 + 3];
  }
  ctx.putImageData(pixels, 0, 0);
  const smoothBackground = filter(backgroundDepth, w, h, DEPTH_SMOOTH, 'mean');

  const data = new Uint8Array(count * 4);
  for (let i = 0; i < count; i++) {
    data[i * 4] = foregroundDepth[i];
    data[i * 4 + 1] = mask[i] * 255;
    data[i * 4 + 2] = smoothBackground[i];
    data[i * 4 + 3] = 255;
  }

  return { background: canvas, data, width: w, height: h };
}
