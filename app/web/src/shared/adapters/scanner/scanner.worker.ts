import {
  type QuadCorners,
  type ScanFilterMode,
  applyShadowRemovalFilter,
  detectDocumentCornersFromRgba,
  dilateRgba,
  warpRgba,
} from './algorithms';

type WorkerRequest =
  | { id: number; op: 'detect'; buffer: ArrayBuffer; width: number; height: number }
  | {
      id: number;
      op: 'warp';
      buffer: ArrayBuffer;
      width: number;
      height: number;
      corners: QuadCorners;
    }
  | {
      id: number;
      op: 'filter';
      srcBuffer: ArrayBuffer;
      bgBuffer: ArrayBuffer;
      bgW: number;
      bgH: number;
      width: number;
      height: number;
      mode: Exclude<ScanFilterMode, 'original'>;
    };

function upscaleBilinear(
  src: Uint8ClampedArray,
  sw: number,
  sh: number,
  dw: number,
  dh: number,
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(dw * dh * 4);
  for (let y = 0; y < dh; y++) {
    const sy = (y * (sh - 1)) / Math.max(1, dh - 1);
    const y0 = sy | 0;
    const y1 = Math.min(sh - 1, y0 + 1);
    const fy = sy - y0;
    for (let x = 0; x < dw; x++) {
      const sx = (x * (sw - 1)) / Math.max(1, dw - 1);
      const x0 = sx | 0;
      const x1 = Math.min(sw - 1, x0 + 1);
      const fx = sx - x0;
      const i00 = (y0 * sw + x0) * 4;
      const i10 = (y0 * sw + x1) * 4;
      const i01 = (y1 * sw + x0) * 4;
      const i11 = (y1 * sw + x1) * 4;
      const k = (y * dw + x) * 4;
      for (let c = 0; c < 3; c++) {
        out[k + c] =
          ((src[i00 + c]! * (1 - fx) + src[i10 + c]! * fx) * (1 - fy) +
            (src[i01 + c]! * (1 - fx) + src[i11 + c]! * fx) * fy) |
          0;
      }
      out[k + 3] = 255;
    }
  }
  return out;
}

self.onmessage = (e: MessageEvent<WorkerRequest>) => {
  const msg = e.data;
  if (msg.op === 'detect') {
    const res = detectDocumentCornersFromRgba(new Uint8ClampedArray(msg.buffer), msg.width, msg.height);
    self.postMessage({ id: msg.id, result: res });
    return;
  }
  if (msg.op === 'warp') {
    const res = warpRgba(new Uint8ClampedArray(msg.buffer), msg.width, msg.height, msg.corners);
    const buf = res.data.buffer;
    self.postMessage({ id: msg.id, result: { width: res.width, height: res.height, buffer: buf } }, [
      buf,
    ]);
    return;
  }
  if (msg.op === 'filter') {
    const smallBg = new Uint8ClampedArray(msg.bgBuffer);
    dilateRgba(smallBg, msg.bgW, msg.bgH, 2);
    const fullBg = upscaleBilinear(smallBg, msg.bgW, msg.bgH, msg.width, msg.height);
    const filtered = applyShadowRemovalFilter(new Uint8ClampedArray(msg.srcBuffer), fullBg, msg.mode);
    const buf = filtered.buffer;
    self.postMessage({ id: msg.id, result: { buffer: buf } }, [buf]);
  }
};
