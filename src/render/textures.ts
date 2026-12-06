import * as THREE from 'three';

/** Seeded generator for prints. Gameplay never reads this. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashSeed(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function clampByte(n: number): number {
  return n < 0 ? 0 : n > 255 ? 255 : n;
}

/** Fibre tooth baked into the print so it stays on the paper, not the lens. */
function layFibre(ctx: CanvasRenderingContext2D, size: number, seed: number): void {
  const image = ctx.getImageData(0, 0, size, size);
  const data = image.data;
  const rng = mulberry32(seed ^ 0x51ed);
  for (let i = 0; i < data.length; i += 4) {
    const n = (rng() - 0.5) * 14;
    data[i] = clampByte(data[i] + n);
    data[i + 1] = clampByte(data[i + 1] + n * 0.92);
    data[i + 2] = clampByte(data[i + 2] + n * 0.75);
  }
  ctx.putImageData(image, 0, 0);
  ctx.save();
  ctx.globalAlpha = 0.14;
  ctx.strokeStyle = '#6b4a2c';
  const strands = mulberry32(seed ^ 0xa11);
  for (let s = 0; s < 18; s += 1) {
    const x = strands() * size;
    const y = strands() * size;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + (strands() - 0.5) * size * 0.08, y + (strands() - 0.4) * size * 0.05);
    ctx.stroke();
  }
  ctx.restore();
}

const cache = new Map<string, THREE.CanvasTexture>();

export function paperTexture(
  key: string,
  size: number,
  draw: (ctx: CanvasRenderingContext2D, size: number) => void,
): THREE.CanvasTexture {
  const cached = cache.get(key);
  if (cached) return cached;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas unavailable');
  draw(ctx, size);
  layFibre(ctx, size, hashSeed(key));
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  cache.set(key, texture);
  return texture;
}

export function roundedFill(
  ctx: CanvasRenderingContext2D,
  fill: string,
  size: number,
  inset = 0,
): void {
  ctx.fillStyle = fill;
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = fill;
  ctx.fillRect(inset, inset, size - inset * 2, size - inset * 2);
}

/** Dark cut near the silhouette and a pale inner lip, derived from the print. */
export function cutBorder(ctx: CanvasRenderingContext2D, size: number, accent?: string): void {
  ctx.strokeStyle = '#5c3d28';
  ctx.lineWidth = Math.max(4, size * 0.035);
  ctx.strokeRect(ctx.lineWidth * 0.5, ctx.lineWidth * 0.5, size - ctx.lineWidth, size - ctx.lineWidth);
  ctx.strokeStyle = 'rgba(255, 246, 230, 0.55)';
  ctx.lineWidth = Math.max(2, size * 0.012);
  const m = size * 0.045;
  ctx.strokeRect(m, m, size - m * 2, size - m * 2);
  if (accent) {
    ctx.fillStyle = accent;
    ctx.fillRect(0, size * 0.08, size, size * 0.035);
  }
}

export function fiberOnly(color: string): THREE.CanvasTexture {
  return paperTexture(`fibre-${color}`, 256, (ctx, size) => {
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, size, size);
  });
}
