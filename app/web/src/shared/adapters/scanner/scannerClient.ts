import { fmtDate } from '../../lib/format';
import {
  FULL_QUAD,
  type QuadCorners,
  type ScanFilterMode,
  applyShadowRemovalFilter,
  detectDocumentCornersFromRgba,
  dilateRgba,
  warpRgba,
} from './algorithms';

export interface AepdProtectionOptions {
  enabled: boolean;
  reason: string;
}

class ScannerWorkerClient {
  private worker: Worker | null = null;
  private reqId = 0;
  private pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: unknown) => void }>();

  private getWorker(): Worker | null {
    if (typeof Worker === 'undefined') return null;
    if (!this.worker) {
      try {
        this.worker = new Worker(new URL('./scanner.worker.ts', import.meta.url), {
          type: 'module',
        });
        this.worker.onmessage = (e: MessageEvent<{ id: number; result: unknown }>) => {
          const slot = this.pending.get(e.data.id);
          if (slot) {
            this.pending.delete(e.data.id);
            slot.resolve(e.data.result);
          }
        };
        this.worker.onerror = (err) => {
          for (const slot of this.pending.values()) slot.reject(err);
          this.pending.clear();
          this.worker = null;
        };
      } catch {
        return null;
      }
    }
    return this.worker;
  }

  private call<T>(payload: Record<string, unknown>, transfer: Transferable[] = []): Promise<T> {
    const w = this.getWorker();
    if (!w) return Promise.reject(new Error('Worker unavailable'));
    const id = ++this.reqId;
    return new Promise<T>((resolve, reject) => {
      this.pending.set(id, { resolve: resolve as (v: unknown) => void, reject });
      w.postMessage({ id, ...payload }, transfer);
    });
  }

  async load(file: File, maxSide = 2200): Promise<HTMLCanvasElement> {
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise<HTMLImageElement>((res, rej) => {
        const i = new Image();
        i.onload = () => res(i);
        i.onerror = rej;
        i.src = url;
      });
      const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.naturalWidth * scale));
      c.height = Math.max(1, Math.round(img.naturalHeight * scale));
      c.getContext('2d')?.drawImage(img, 0, 0, c.width, c.height);
      return c;
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  preview(c: HTMLCanvasElement, max = 1100, quality = 0.82): string {
    const s = Math.min(1, max / Math.max(c.width, c.height));
    const o = document.createElement('canvas');
    o.width = Math.max(1, Math.round(c.width * s));
    o.height = Math.max(1, Math.round(c.height * s));
    o.getContext('2d')?.drawImage(c, 0, 0, o.width, o.height);
    return o.toDataURL('image/jpeg', quality);
  }

  fullQuad(): QuadCorners {
    return [
      { ...FULL_QUAD[0] },
      { ...FULL_QUAD[1] },
      { ...FULL_QUAD[2] },
      { ...FULL_QUAD[3] },
    ];
  }

  async detect(src: HTMLCanvasElement): Promise<{ corners: QuadCorners; found: boolean }> {
    const scale = 360 / Math.max(src.width, src.height);
    const w = Math.max(8, Math.round(src.width * scale));
    const h = Math.max(8, Math.round(src.height * scale));
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d', { willReadFrequently: true })!;
    ctx.drawImage(src, 0, 0, w, h);
    const data = ctx.getImageData(0, 0, w, h).data;
    const copy = new Uint8ClampedArray(data);
    try {
      return await this.call<{ corners: QuadCorners; found: boolean }>(
        { op: 'detect', buffer: copy.buffer, width: w, height: h },
        [copy.buffer],
      );
    } catch {
      return detectDocumentCornersFromRgba(data, w, h);
    }
  }

  async warp(src: HTMLCanvasElement, corners: QuadCorners): Promise<HTMLCanvasElement> {
    const W = src.width;
    const H = src.height;
    const sd = src.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, W, H).data;
    const copy = new Uint8ClampedArray(sd);
    let res: { width: number; height: number; data: Uint8ClampedArray };
    try {
      const workerRes = await this.call<{ width: number; height: number; buffer: ArrayBuffer }>(
        { op: 'warp', buffer: copy.buffer, width: W, height: H, corners },
        [copy.buffer],
      );
      res = { width: workerRes.width, height: workerRes.height, data: new Uint8ClampedArray(workerRes.buffer) };
    } catch {
      res = warpRgba(sd, W, H, corners);
    }
    const out = document.createElement('canvas');
    out.width = res.width;
    out.height = res.height;
    const ox = out.getContext('2d')!;
    const imgData = ox.createImageData(res.width, res.height);
    imgData.data.set(res.data);
    ox.putImageData(imgData, 0, 0);
    return out;
  }

  rotate(c: HTMLCanvasElement): HTMLCanvasElement {
    const o = document.createElement('canvas');
    o.width = c.height;
    o.height = c.width;
    const x = o.getContext('2d')!;
    x.translate(o.width, 0);
    x.rotate(Math.PI / 2);
    x.drawImage(c, 0, 0);
    return o;
  }

  async filter(src: HTMLCanvasElement, mode: ScanFilterMode): Promise<HTMLCanvasElement> {
    const w = src.width;
    const h = src.height;
    const out = document.createElement('canvas');
    out.width = w;
    out.height = h;
    const ox = out.getContext('2d', { willReadFrequently: true })!;
    ox.drawImage(src, 0, 0);
    if (mode === 'original') return out;

    const srcData = ox.getImageData(0, 0, w, h);
    const sw = Math.max(4, Math.round(w / 28));
    const sh = Math.max(4, Math.round(h / 28));
    const mid = document.createElement('canvas');
    mid.width = Math.max(sw, Math.round(w / 4));
    mid.height = Math.max(sh, Math.round(h / 4));
    mid.getContext('2d')!.drawImage(src, 0, 0, mid.width, mid.height);

    const sc = document.createElement('canvas');
    sc.width = sw;
    sc.height = sh;
    const sx = sc.getContext('2d', { willReadFrequently: true })!;
    sx.drawImage(mid, 0, 0, sw, sh);
    const bgSmall = sx.getImageData(0, 0, sw, sh).data;

    try {
      const srcCopy = new Uint8ClampedArray(srcData.data);
      const bgCopy = new Uint8ClampedArray(bgSmall);
      const workerRes = await this.call<{ buffer: ArrayBuffer }>(
        {
          op: 'filter',
          srcBuffer: srcCopy.buffer,
          bgBuffer: bgCopy.buffer,
          bgW: sw,
          bgH: sh,
          width: w,
          height: h,
          mode,
        },
        [srcCopy.buffer, bgCopy.buffer],
      );
      const imgData = ox.createImageData(w, h);
      imgData.data.set(new Uint8ClampedArray(workerRes.buffer));
      ox.putImageData(imgData, 0, 0);
      return out;
    } catch {
      const sd = sx.getImageData(0, 0, sw, sh);
      dilateRgba(sd.data, sw, sh, 2);
      sx.putImageData(sd, 0, 0);
      const bg = document.createElement('canvas');
      bg.width = w;
      bg.height = h;
      const bx = bg.getContext('2d', { willReadFrequently: true })!;
      bx.imageSmoothingEnabled = true;
      bx.imageSmoothingQuality = 'high';
      bx.drawImage(sc, 0, 0, w, h);
      const fullBg = bx.getImageData(0, 0, w, h).data;
      const res = applyShadowRemovalFilter(srcData.data, fullBg, mode);
      const imgData = ox.createImageData(w, h);
      imgData.data.set(res);
      ox.putImageData(imgData, 0, 0);
      return out;
    }
  }

  /**
   * Composes 1 or 2 ID card sides onto an A4 sheet, with optional AEPD security protection
   * (grayscale conversion + semi-transparent diagonal watermark with purpose and date).
   */
  async composeIdCardA4(
    sides: string[],
    idSize: 'real' | 'big',
    aepd?: AepdProtectionOptions,
  ): Promise<{ dataUrl: string; w: number; h: number }> {
    const imgs = await Promise.all(
      sides.slice(0, 2).map(
        (src) =>
          new Promise<HTMLImageElement>((res, rej) => {
            const i = new Image();
            i.onload = () => res(i);
            i.onerror = rej;
            i.src = src;
          }),
      ),
    );
    const PX = 300 / 25.4;
    const W = Math.round(210 * PX);
    const H = Math.round(297 * PX);
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    const x = c.getContext('2d')!;
    x.fillStyle = '#fff';
    x.fillRect(0, 0, W, H);

    const big = idSize === 'big';
    const cw = (big ? 128 : 85.6) * PX;
    const gap = (big ? 18 : 22) * PX;
    const dims = imgs.map((im) => {
      const land = im.naturalWidth >= im.naturalHeight;
      const ar = land ? im.naturalWidth / im.naturalHeight : im.naturalHeight / im.naturalWidth;
      return { land, w: cw, h: cw / ar };
    });
    const total = dims.reduce((a, d) => a + d.h, 0) + gap * Math.max(0, dims.length - 1);
    let y = big ? (H - total) / 2 : 36 * PX;

    const wmText = aepd?.enabled
      ? `COPIA PROTEGIDA · ${(aepd.reason.trim() || 'USO EXCLUSIVO').toUpperCase()} · ${fmtDate(new Date(), 'short')}`
      : '';

    imgs.forEach((im, k) => {
      const d = dims[k]!;
      const left = Math.round((W - d.w) / 2);
      const topY = Math.round(y);
      const cardW = Math.round(d.w);
      const cardH = Math.round(d.h);
      x.save();
      x.beginPath();
      x.rect(left, topY, cardW, cardH);
      x.clip();
      x.translate(left + cardW / 2, topY + cardH / 2);
      if (!d.land) x.rotate(-Math.PI / 2);
      const dw = d.land ? cardW : cardH;
      const dh = d.land ? cardH : cardW;
      x.drawImage(im, -dw / 2, -dh / 2, dw, dh);
      x.restore();

      // Pixel-exact grayscale conversion (100% compatible with iOS Safari < 18 where ctx.filter is unsupported)
      if (aepd?.enabled) {
        const imgData = x.getImageData(left, topY, cardW, cardH);
        const px = imgData.data;
        for (let i = 0; i < px.length; i += 4) {
          const lum = 0.299 * px[i]! + 0.587 * px[i + 1]! + 0.114 * px[i + 2]!;
          const cVal = Math.max(0, Math.min(255, Math.round((lum - 128) * 1.08 + 128)));
          px[i] = cVal;
          px[i + 1] = cVal;
          px[i + 2] = cVal;
        }
        x.putImageData(imgData, left, topY);
      }

      if (aepd?.enabled && wmText) {
        x.save();
        x.beginPath();
        x.rect(left, topY, cardW, cardH);
        x.clip();
        x.translate(left + cardW / 2, topY + cardH / 2);
        x.rotate((-24 * Math.PI) / 180);
        const fontSize = Math.max(20, Math.round(cardW * 0.036));
        x.font = `700 ${fontSize}px Geist, Helvetica, Arial, sans-serif`;
        x.textAlign = 'center';
        x.textBaseline = 'middle';
        x.fillStyle = 'rgba(22, 22, 21, 0.28)';
        x.strokeStyle = 'rgba(255, 255, 255, 0.35)';
        x.lineWidth = 3;
        const stepY = fontSize * 3.1;
        for (let row = -3; row <= 3; row++) {
          x.strokeText(wmText, 0, row * stepY);
          x.fillText(wmText, 0, row * stepY);
        }
        x.restore();
      }

      x.strokeStyle = 'rgba(0,0,0,.14)';
      x.lineWidth = 2;
      x.strokeRect(left, topY, cardW, cardH);
      y += d.h + gap;
    });

    if (aepd?.enabled && wmText) {
      x.save();
      x.font = '500 28px Geist, Helvetica, Arial, sans-serif';
      x.fillStyle = '#5C5B56';
      x.textAlign = 'center';
      x.fillText(`Protección AEPD · ${wmText}`, W / 2, H - 70);
      x.restore();
    }

    return { dataUrl: c.toDataURL('image/jpeg', 0.9), w: W, h: H };
  }
}

export const scannerClient = new ScannerWorkerClient();
