import { clamp } from '../../lib/format';

export interface Point2D {
  x: number;
  y: number;
}

export type QuadCorners = [Point2D, Point2D, Point2D, Point2D];
export type ScanFilterMode = 'enhanced' | 'original' | 'gray' | 'bw';

export const FALLBACK_QUAD: QuadCorners = [
  { x: 0.07, y: 0.06 },
  { x: 0.93, y: 0.06 },
  { x: 0.93, y: 0.94 },
  { x: 0.07, y: 0.94 },
];

export const FULL_QUAD: QuadCorners = [
  { x: 0, y: 0 },
  { x: 1, y: 0 },
  { x: 1, y: 1 },
  { x: 0, y: 1 },
];

export function boxBlur(g: Float32Array, w: number, h: number, r: number): Float32Array<ArrayBuffer> {
  const t = new Float32Array(g.length);
  const o = new Float32Array(g.length);
  const k = 2 * r + 1;
  for (let y = 0; y < h; y++) {
    let s = 0;
    for (let x = -r; x <= r; x++) s += g[y * w + clamp(x, 0, w - 1)] ?? 0;
    for (let x = 0; x < w; x++) {
      t[y * w + x] = s / k;
      s +=
        (g[y * w + clamp(x + r + 1, 0, w - 1)] ?? 0) -
        (g[y * w + clamp(x - r, 0, w - 1)] ?? 0);
    }
  }
  for (let x = 0; x < w; x++) {
    let s = 0;
    for (let y = -r; y <= r; y++) s += t[clamp(y, 0, h - 1) * w + x] ?? 0;
    for (let y = 0; y < h; y++) {
      o[y * w + x] = s / k;
      s +=
        (t[clamp(y + r + 1, 0, h - 1) * w + x] ?? 0) -
        (t[clamp(y - r, 0, h - 1) * w + x] ?? 0);
    }
  }
  return o;
}

export function quadArea(c: readonly Point2D[]): number {
  let a = 0;
  for (let i = 0; i < 4; i++) {
    const p = c[i]!;
    const q = c[(i + 1) % 4]!;
    a += p.x * q.y - q.x * p.y;
  }
  return Math.abs(a) / 2;
}

export function solveLinear(A: number[][], b: number[]): number[] {
  const n = b.length;
  for (let i = 0; i < n; i++) {
    let m = i;
    for (let r = i + 1; r < n; r++) {
      if (Math.abs(A[r]![i]!) > Math.abs(A[m]![i]!)) m = r;
    }
    [A[i], A[m]] = [A[m]!, A[i]!];
    [b[i], b[m]] = [b[m]!, b[i]!];
    for (let r = i + 1; r < n; r++) {
      const f = A[r]![i]! / A[i]![i]!;
      for (let c = i; c < n; c++) A[r]![c]! -= f * A[i]![c]!;
      b[r]! -= f * b[i]!;
    }
  }
  const x = new Array<number>(n);
  for (let i = n - 1; i >= 0; i--) {
    let s = b[i]!;
    for (let c = i + 1; c < n; c++) s -= A[i]![c]! * x[c]!;
    x[i] = s / A[i]![i]!;
  }
  return x;
}

export function computeHomography(from: readonly Point2D[], to: readonly Point2D[]): number[] {
  const A: number[][] = [];
  const b: number[] = [];
  for (let i = 0; i < 4; i++) {
    const { x, y } = from[i]!;
    const X = to[i]!.x;
    const Y = to[i]!.y;
    A.push([x, y, 1, 0, 0, 0, -x * X, -y * X]);
    b.push(X);
    A.push([0, 0, 0, x, y, 1, -x * Y, -y * Y]);
    b.push(Y);
  }
  return solveLinear(A, b);
}

export function detectDocumentCornersFromRgba(
  rgba: Uint8ClampedArray,
  w: number,
  h: number,
): { corners: QuadCorners; found: boolean } {
  const n = w * h;
  let g = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const r = rgba[i * 4] ?? 0;
    const gg = rgba[i * 4 + 1] ?? 0;
    const b = rgba[i * 4 + 2] ?? 0;
    g[i] = 0.299 * r + 0.587 * gg + 0.114 * b - (Math.max(r, gg, b) - Math.min(r, gg, b)) * 0.6;
  }
  g = boxBlur(g, w, h, 2);
  const hist = new Array<number>(256).fill(0);
  for (let i = 0; i < n; i++) hist[clamp(g[i]! | 0, 0, 255)]!++;
  let sum = 0;
  for (let i = 0; i < 256; i++) sum += i * hist[i]!;
  let sB = 0;
  let wB = 0;
  let max = 0;
  let th = 128;
  for (let t = 0; t < 256; t++) {
    wB += hist[t]!;
    if (!wB) continue;
    const wF = n - wB;
    if (!wF) break;
    sB += t * hist[t]!;
    const mB = sB / wB;
    const mF = (sum - sB) / wF;
    const v = wB * wF * (mB - mF) ** 2;
    if (v > max) {
      max = v;
      th = t;
    }
  }

  const m = new Uint8Array(n);
  for (let i = 0; i < n; i++) m[i] = g[i]! > th ? 1 : 0;
  const lab = new Int32Array(n);
  const st = new Int32Array(n);
  let best = 0;
  let bestId = 0;
  let id = 0;

  for (let i = 0; i < n; i++) {
    if (!m[i] || lab[i]) continue;
    id++;
    let sp = 0;
    let cnt = 0;
    st[sp++] = i;
    lab[i] = id;
    while (sp) {
      const p = st[--sp]!;
      cnt++;
      const px = p % w;
      const py = (p / w) | 0;
      if (px > 0 && m[p - 1] && !lab[p - 1]) {
        lab[p - 1] = id;
        st[sp++] = p - 1;
      }
      if (px < w - 1 && m[p + 1] && !lab[p + 1]) {
        lab[p + 1] = id;
        st[sp++] = p + 1;
      }
      if (py > 0 && m[p - w] && !lab[p - w]) {
        lab[p - w] = id;
        st[sp++] = p - w;
      }
      if (py < h - 1 && m[p + w] && !lab[p + w]) {
        lab[p + w] = id;
        st[sp++] = p + w;
      }
    }
    if (cnt > best) {
      best = cnt;
      bestId = id;
    }
  }

  if (best < n * 0.1) return { corners: FALLBACK_QUAD, found: false };

  let tl: [number, number, number] = [1e9, 0, 0];
  let tr: [number, number, number] = [-1e9, 0, 0];
  let br: [number, number, number] = [-1e9, 0, 0];
  let bl: [number, number, number] = [1e9, 0, 0];

  for (let i = 0; i < n; i++) {
    if (lab[i] !== bestId) continue;
    const px = i % w;
    const py = (i / w) | 0;
    const s = px + py;
    const df = px - py;
    if (s < tl[0]) tl = [s, px, py];
    if (s > br[0]) br = [s, px, py];
    if (df > tr[0]) tr = [df, px, py];
    if (df < bl[0]) bl = [df, px, py];
  }

  const norm = (p: [number, number, number]): Point2D => ({
    x: p[1] / Math.max(1, w - 1),
    y: p[2] / Math.max(1, h - 1),
  });
  const corners: QuadCorners = [norm(tl), norm(tr), norm(br), norm(bl)];
  const area = quadArea(corners);
  if (area < 0.1 || area > 0.985) return { corners: FALLBACK_QUAD, found: false };
  return { corners, found: true };
}

export function warpRgba(
  sd: Uint8ClampedArray,
  W: number,
  H: number,
  corners: QuadCorners,
  maxOutSide = 2000,
): { data: Uint8ClampedArray; width: number; height: number } {
  const P = corners.map((p) => ({ x: p.x * W, y: p.y * H }));
  const dist = (a: Point2D, b: Point2D) => Math.hypot(a.x - b.x, a.y - b.y);
  let ow = Math.max(dist(P[0]!, P[1]!), dist(P[3]!, P[2]!));
  let oh = Math.max(dist(P[0]!, P[3]!), dist(P[1]!, P[2]!));
  const s = Math.min(1, maxOutSide / Math.max(ow, oh));
  ow = Math.max(10, Math.round(ow * s));
  oh = Math.max(10, Math.round(oh * s));

  const [a, b, cc, d, e, f, g, h] = computeHomography(
    [
      { x: 0, y: 0 },
      { x: ow, y: 0 },
      { x: ow, y: oh },
      { x: 0, y: oh },
    ],
    P,
  );

  const out = new Uint8ClampedArray(ow * oh * 4);
  for (let y = 0; y < oh; y++) {
    for (let x = 0; x < ow; x++) {
      const den = g! * x + h! * y + 1;
      const sx = clamp((a! * x + b! * y + cc!) / den, 0, W - 1.001);
      const sy = clamp((d! * x + e! * y + f!) / den, 0, H - 1.001);
      const x0 = sx | 0;
      const y0 = sy | 0;
      const fx = sx - x0;
      const fy = sy - y0;
      const i00 = (y0 * W + x0) * 4;
      const i10 = i00 + 4;
      const i01 = i00 + W * 4;
      const i11 = i01 + 4;
      const k = (y * ow + x) * 4;
      for (let ch = 0; ch < 3; ch++) {
        out[k + ch] =
          ((sd[i00 + ch]! * (1 - fx) + sd[i10 + ch]! * fx) * (1 - fy) +
            (sd[i01 + ch]! * (1 - fx) + sd[i11 + ch]! * fx) * fy) |
          0;
      }
      out[k + 3] = 255;
    }
  }
  return { data: out, width: ow, height: oh };
}

export function dilateRgba(d: Uint8ClampedArray, w: number, h: number, iterations: number): void {
  for (let n = 0; n < iterations; n++) {
    const s = new Uint8ClampedArray(d);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        for (let c = 0; c < 3; c++) {
          let m = 0;
          for (let dy = -1; dy <= 1; dy++) {
            for (let dx = -1; dx <= 1; dx++) {
              const v =
                s[(clamp(y + dy, 0, h - 1) * w + clamp(x + dx, 0, w - 1)) * 4 + c] ?? 0;
              if (v > m) m = v;
            }
          }
          d[i + c] = m;
        }
      }
    }
  }
}

const curve = (v: number) => clamp(((v - 18) * 255) / (238 - 18), 0, 255);

export function applyShadowRemovalFilter(
  src: Uint8ClampedArray,
  bg: Uint8ClampedArray,
  mode: Exclude<ScanFilterMode, 'original'>,
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(src.length);
  for (let i = 0; i < src.length; i += 4) {
    let r = (src[i]! * 255) / Math.max(bg[i]!, 40);
    let g = (src[i + 1]! * 255) / Math.max(bg[i + 1]!, 40);
    let b = (src[i + 2]! * 255) / Math.max(bg[i + 2]!, 40);
    if (mode === 'enhanced') {
      const L = (r + g + b) / 3;
      const k = 1.3;
      r = curve(L + (r - L) * k);
      g = curve(L + (g - L) * k);
      b = curve(L + (b - L) * k);
    } else {
      let L = 0.299 * r + 0.587 * g + 0.114 * b;
      L =
        mode === 'bw'
          ? L < 150
            ? 0
            : L > 205
              ? 255
              : ((L - 150) / 55) * 255
          : curve(L);
      r = L;
      g = L;
      b = L;
    }
    out[i] = r;
    out[i + 1] = g;
    out[i + 2] = b;
    out[i + 3] = 255;
  }
  return out;
}
