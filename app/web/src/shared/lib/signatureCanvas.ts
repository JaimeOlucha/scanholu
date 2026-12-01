import type { StampSpec } from '../../entities/signature/model';

export interface TrimmedPng {
  dataUrl: string;
  ratio: number;
}

export function trimCanvas(c: HTMLCanvasElement, pad = 8): TrimmedPng | null {
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  const { width: w, height: h } = c;
  const d = ctx.getImageData(0, 0, w, h).data;
  let x0 = w;
  let y0 = h;
  let x1 = -1;
  let y1 = -1;
  for (let y = 0; y < h; y++) {
    for (let X = 0; X < w; X++) {
      if ((d[(y * w + X) * 4 + 3] ?? 0) > 8) {
        if (X < x0) x0 = X;
        if (X > x1) x1 = X;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  if (x1 < 0) return null;
  x0 = Math.max(0, x0 - pad);
  y0 = Math.max(0, y0 - pad);
  x1 = Math.min(w - 1, x1 + pad);
  y1 = Math.min(h - 1, y1 + pad);
  const o = document.createElement('canvas');
  o.width = x1 - x0 + 1;
  o.height = y1 - y0 + 1;
  o.getContext('2d')?.drawImage(c, x0, y0, o.width, o.height, 0, 0, o.width, o.height);
  return { dataUrl: o.toDataURL('image/png'), ratio: o.width / o.height };
}

interface StrokePoint {
  x: number;
  y: number;
  t: number;
  w: number;
}

interface Stroke {
  color: string;
  pts: StrokePoint[];
}

export class SignaturePad {
  private strokes: Stroke[] = [];
  private cur: Stroke | null = null;
  private ctx: CanvasRenderingContext2D | null = null;
  private minW = 1.1;
  private maxW = 3.8;
  private color: string;
  private onChange?: () => void;
  private unbind: () => void = () => {};

  constructor(
    private readonly canvas: HTMLCanvasElement,
    opts: { color?: string; onChange?: () => void } = {},
  ) {
    this.color = opts.color ?? '#151515';
    this.onChange = opts.onChange;
    this.resize();
    this.bind();
  }

  resize(): void {
    const r = this.canvas.getBoundingClientRect();
    const dpr = Math.max(1, Math.min(3, window.devicePixelRatio || 1));
    this.canvas.width = Math.max(1, Math.round(r.width * dpr));
    this.canvas.height = Math.max(1, Math.round(r.height * dpr));
    this.ctx = this.canvas.getContext('2d');
    this.ctx?.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.redraw();
  }

  private bind(): void {
    const c = this.canvas;
    c.style.touchAction = 'none';

    const onDown = (e: PointerEvent) => {
      e.preventDefault();
      try {
        c.setPointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      this.cur = { color: this.color, pts: [] };
      this.strokes.push(this.cur);
      this.addPoint(e);
    };

    const onMove = (e: PointerEvent) => {
      if (!this.cur) return;
      const evs = typeof e.getCoalescedEvents === 'function' ? e.getCoalescedEvents() : [e];
      for (const ev of evs.length ? evs : [e]) this.addPoint(ev);
    };

    const onEnd = () => {
      if (this.cur) {
        this.cur = null;
        this.onChange?.();
      }
    };

    c.addEventListener('pointerdown', onDown);
    c.addEventListener('pointermove', onMove);
    c.addEventListener('pointerup', onEnd);
    c.addEventListener('pointercancel', onEnd);

    this.unbind = () => {
      c.removeEventListener('pointerdown', onDown);
      c.removeEventListener('pointermove', onMove);
      c.removeEventListener('pointerup', onEnd);
      c.removeEventListener('pointercancel', onEnd);
    };
  }

  destroy(): void {
    this.unbind();
  }

  private addPoint(e: PointerEvent): void {
    if (!this.cur) return;
    const r = this.canvas.getBoundingClientRect();
    const p: StrokePoint = {
      x: e.clientX - r.left,
      y: e.clientY - r.top,
      t: e.timeStamp,
      w: this.maxW * 0.75,
    };
    const pts = this.cur.pts;
    const last = pts[pts.length - 1];
    if (last) {
      const dist = Math.hypot(p.x - last.x, p.y - last.y);
      if (dist < 0.6) return;
      const v = dist / Math.max(1, p.t - last.t);
      p.w = last.w * 0.72 + Math.max(this.minW, this.maxW - v * 1.5) * 0.28;
    }
    pts.push(p);
    this.drawSeg(this.cur, pts.length - 1);
  }

  private drawSeg(s: Stroke, i: number): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const pts = s.pts;
    ctx.strokeStyle = s.color;
    ctx.fillStyle = s.color;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const p2 = pts[i];
    if (!p2) return;
    if (i === 0) {
      ctx.beginPath();
      ctx.arc(p2.x, p2.y, p2.w / 2, 0, Math.PI * 2);
      ctx.fill();
      return;
    }
    const p1 = pts[i - 1]!;
    const p0 = pts[i - 2] ?? p1;
    ctx.beginPath();
    ctx.moveTo((p0.x + p1.x) / 2, (p0.y + p1.y) / 2);
    ctx.quadraticCurveTo(p1.x, p1.y, (p1.x + p2.x) / 2, (p1.y + p2.y) / 2);
    ctx.lineWidth = (p1.w + p2.w) / 2;
    ctx.stroke();
  }

  redraw(): void {
    if (!this.ctx) return;
    this.ctx.save();
    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    this.ctx.restore();
    for (const s of this.strokes) {
      for (let i = 0; i < s.pts.length; i++) this.drawSeg(s, i);
    }
  }

  undo(): void {
    this.strokes.pop();
    this.redraw();
    this.onChange?.();
  }

  clear(): void {
    this.strokes = [];
    this.redraw();
    this.onChange?.();
  }

  isEmpty(): boolean {
    return this.strokes.length === 0;
  }

  setColor(c: string): void {
    this.color = c;
    this.strokes.forEach((s) => {
      s.color = c;
    });
    this.redraw();
  }

  toPNG(): TrimmedPng | null {
    return trimCanvas(this.canvas, 6);
  }
}

function arcText(
  x: CanvasRenderingContext2D,
  text: string,
  cx: number,
  cy: number,
  r: number,
  top: boolean,
): void {
  const chars = [...text];
  const ws = chars.map((ch) => x.measureText(ch).width + 3);
  const total = ws.reduce((a, b) => a + b, 0) / r;
  let a = top ? -Math.PI / 2 - total / 2 : Math.PI / 2 + total / 2;
  chars.forEach((ch, i) => {
    const half = (ws[i] ?? 0) / 2 / r;
    a += top ? half : -half;
    x.save();
    x.translate(cx + r * Math.cos(a), cy + r * Math.sin(a));
    x.rotate(top ? a + Math.PI / 2 : a - Math.PI / 2);
    x.fillText(ch, 0, 0);
    x.restore();
    a += top ? half : -half;
  });
}

function fitFont(
  x: CanvasRenderingContext2D,
  text: string,
  weight: number,
  max: number,
  maxW: number,
  fam: string,
): void {
  let s = max;
  do {
    x.font = `${weight} ${s}px ${fam}`;
    s -= 2;
  } while (x.measureText(text).width > maxW && s > 14);
}

export async function renderTypedSignature(
  text: string,
  font: string,
  color: string,
): Promise<TrimmedPng | null> {
  try {
    await document.fonts.load(`140px "${font}"`, text);
  } catch {
    // fallback if offline
  }
  const size = 150;
  const probe = document.createElement('canvas').getContext('2d');
  if (!probe) return null;
  probe.font = `${size}px "${font}"`;
  const c = document.createElement('canvas');
  c.width = Math.ceil(probe.measureText(text).width + size * 1.4);
  c.height = Math.ceil(size * 2.4);
  const x = c.getContext('2d');
  if (!x) return null;
  x.font = probe.font;
  x.fillStyle = color;
  x.textBaseline = 'middle';
  x.fillText(text, size * 0.7, c.height / 2);
  return trimCanvas(c, 10);
}

export function renderStamp(spec: StampSpec): TrimmedPng | null {
  const fam = 'Geist, Helvetica, Arial, sans-serif';
  const round = spec.shape === 'round';
  const W = round ? 720 : 960;
  const H = round ? 720 : 440;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const x = c.getContext('2d');
  if (!x) return null;
  x.strokeStyle = spec.color;
  x.fillStyle = spec.color;
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  const N = (spec.name || 'NOMBRE DE EMPRESA').toUpperCase();

  if (round) {
    const cx = W / 2;
    const cy = H / 2;
    x.lineWidth = 16;
    x.beginPath();
    x.arc(cx, cy, 336, 0, Math.PI * 2);
    x.stroke();
    x.lineWidth = 5;
    x.beginPath();
    x.arc(cx, cy, 304, 0, Math.PI * 2);
    x.stroke();
    x.lineWidth = 5;
    x.beginPath();
    x.arc(cx, cy, 186, 0, Math.PI * 2);
    x.stroke();
    x.font = `700 56px ${fam}`;
    arcText(x, N.slice(0, 26), cx, cy, 246, true);
    if (spec.sub) {
      x.font = `600 44px ${fam}`;
      arcText(x, spec.sub.toUpperCase().slice(0, 30), cx, cy, 250, false);
    }
    fitFont(x, spec.extra || '★', 700, 64, 300, fam);
    x.fillText(spec.extra || '★', cx, cy);
  } else {
    x.lineWidth = 14;
    x.beginPath();
    if (typeof x.roundRect === 'function') x.roundRect(12, 12, W - 24, H - 24, 26);
    else x.rect(12, 12, W - 24, H - 24);
    x.stroke();
    x.lineWidth = 4;
    x.beginPath();
    if (typeof x.roundRect === 'function') x.roundRect(38, 38, W - 76, H - 76, 14);
    else x.rect(38, 38, W - 76, H - 76);
    x.stroke();
    const lines = [spec.sub, spec.extra].filter(Boolean);
    const top = lines.length ? H / 2 - 30 * lines.length : H / 2;
    fitFont(x, N, 800, 84, W - 140, fam);
    x.fillText(N, W / 2, top);
    x.font = `500 42px ${fam}`;
    lines.forEach((l, i) => x.fillText(l, W / 2, top + 84 + i * 56));
  }

  // Organic ink noise texture
  const id = x.getImageData(0, 0, W, H);
  const d = id.data;
  const nw = 320;
  const nh = Math.round((320 * H) / W);
  const noise = new Float32Array(nw * nh);
  for (let i = 0; i < noise.length; i++) noise[i] = Math.random();
  for (let y = 0; y < H; y++) {
    for (let X = 0; X < W; X++) {
      const i = (y * W + X) * 4;
      if (!d[i + 3]) continue;
      const n = noise[((y * nh) / H | 0) * nw + ((X * nw) / W | 0)] ?? 0.5;
      d[i + 3] = Math.round((d[i + 3] ?? 255) * (0.62 + 0.38 * n) * (0.86 + Math.random() * 0.14));
    }
  }
  x.putImageData(id, 0, 0);
  return trimCanvas(c, 6);
}

export async function cleanUploadedSignature(
  dataUrl: string,
  removeBg: boolean,
): Promise<TrimmedPng> {
  const img = await new Promise<HTMLImageElement>((res, rej) => {
    const i = new Image();
    i.onload = () => res(i);
    i.onerror = rej;
    i.src = dataUrl;
  });
  const s = Math.min(1, 1400 / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement('canvas');
  c.width = Math.round(img.naturalWidth * s);
  c.height = Math.round(img.naturalHeight * s);
  const x = c.getContext('2d', { willReadFrequently: true });
  if (!x) return { dataUrl, ratio: 1 };
  x.drawImage(img, 0, 0, c.width, c.height);
  if (removeBg) {
    const id = x.getImageData(0, 0, c.width, c.height);
    const d = id.data;
    for (let i = 0; i < d.length; i += 4) {
      const L = 0.299 * (d[i] ?? 0) + 0.587 * (d[i + 1] ?? 0) + 0.114 * (d[i + 2] ?? 0);
      d[i + 3] = L > 205 ? 0 : Math.min(d[i + 3] ?? 255, (205 - L) * 3.2);
    }
    x.putImageData(id, 0, 0);
  }
  return trimCanvas(c, 6) ?? { dataUrl: c.toDataURL('image/png'), ratio: c.width / c.height };
}

export function renderMark(kind: 'check' | 'cross', color = '#151515'): TrimmedPng {
  const c = document.createElement('canvas');
  c.width = 240;
  c.height = 240;
  const x = c.getContext('2d')!;
  x.strokeStyle = color;
  x.lineWidth = 30;
  x.lineCap = 'round';
  x.lineJoin = 'round';
  x.beginPath();
  if (kind === 'cross') {
    x.moveTo(50, 50);
    x.lineTo(190, 190);
    x.moveTo(190, 50);
    x.lineTo(50, 190);
  } else {
    x.moveTo(36, 128);
    x.lineTo(96, 190);
    x.lineTo(206, 52);
  }
  x.stroke();
  return trimCanvas(c, 4) ?? { dataUrl: c.toDataURL('image/png'), ratio: 1 };
}
