import type { DocBlock } from '../../../entities/template/model';
import type { SignatureRecord } from '../../../entities/signature/model';

export interface RenderedPdfPage {
  img: string;
  w: number;
  h: number;
  index: number;
}

export interface ComposePageSource {
  srcId: string;
  bytes: Uint8Array;
  index: number;
}

export interface EditorOverlayItem {
  id: string;
  pageId: string;
  type: 'img' | 'text';
  sub: 'sig' | 'stamp' | 'check' | 'text' | 'date';
  x: number;
  y: number;
  w?: number;
  ratio?: number;
  src?: string;
  mark?: 'check' | 'cross';
  text?: string;
  size?: number;
  color?: string;
  group?: string;
}

export interface AcroFormFieldInfo {
  name: string;
  kind: 'text' | 'checkbox' | 'dropdown';
  value: string | boolean;
  options?: string[];
}

const WIN_RE =
  /[^\n\x20-\x7E\xA0-\xFF\u20AC\u201A\u0192\u201E\u2026\u2020\u2021\u02C6\u2030\u0160\u2039\u0152\u017D\u2018\u2019\u201C\u201D\u2022\u2013\u2014\u02DC\u2122\u0161\u203A\u0153\u017E\u0178]/g;

const cleanPdfText = (t: string) =>
  String(t || '')
    .replace(/\r\n?/g, '\n')
    .replace(/\t/g, '  ')
    .replace(WIN_RE, '');

const cleanSingleLine = (t: string) => cleanPdfText(t).replace(/\n+/g, ' ').trim();

let pdfjsReady: Promise<typeof import('pdfjs-dist')> | null = null;
async function getPdfJs() {
  if (!pdfjsReady) {
    pdfjsReady = (async () => {
      const [pdfjs, workerUrlMod] = await Promise.all([
        import('pdfjs-dist'),
        import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
      ]);
      pdfjs.GlobalWorkerOptions.workerSrc = workerUrlMod.default;
      return pdfjs;
    })().catch((err) => {
      pdfjsReady = null;
      throw err;
    });
  }
  return pdfjsReady;
}

async function getPdfLib() {
  return import('pdf-lib');
}

function dataUrlToBytes(src: string): Uint8Array | string {
  const comma = src.indexOf(',');
  if (!src.startsWith('data:') || comma === -1) return src;
  const meta = src.slice(0, comma);
  const raw = src.slice(comma + 1);
  if (!/;base64$/i.test(meta)) return src;
  const bin = atob(raw);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

async function embedImage(
  doc: import('pdf-lib').PDFDocument,
  src: string,
): Promise<import('pdf-lib').PDFImage> {
  const payload = dataUrlToBytes(src);
  return src.startsWith('data:image/png') ? doc.embedPng(payload) : doc.embedJpg(payload);
}

export const pdfEngine = {
  async render(
    bytes: Uint8Array,
    opts: { maxW?: number; quality?: number } = {},
  ): Promise<RenderedPdfPage[]> {
    const { maxW = 1100, quality = 0.82 } = opts;
    const pdfjs = await getPdfJs();
    const doc = await pdfjs.getDocument({ data: bytes.slice(0) }).promise;
    const out: RenderedPdfPage[] = [];
    for (let i = 1; i <= doc.numPages; i++) {
      const p = await doc.getPage(i);
      const vp1 = p.getViewport({ scale: 1 });
      const vp = p.getViewport({ scale: Math.min(2.5, maxW / vp1.width) });
      const c = document.createElement('canvas');
      c.width = Math.round(vp.width);
      c.height = Math.round(vp.height);
      const ctx = c.getContext('2d')!;
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, c.width, c.height);
      await p.render({ canvasContext: ctx, viewport: vp }).promise;
      out.push({ img: c.toDataURL('image/jpeg', quality), w: vp1.width, h: vp1.height, index: i - 1 });
      p.cleanup();
    }
    await doc.destroy();
    return out;
  },

  async inspectAcroForm(bytes: Uint8Array): Promise<AcroFormFieldInfo[]> {
    try {
      const { PDFDocument, PDFTextField, PDFCheckBox, PDFDropdown } = await getPdfLib();
      const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
      const form = doc.getForm();
      const fields = form.getFields();
      const out: AcroFormFieldInfo[] = [];
      for (const f of fields) {
        if (f instanceof PDFTextField) {
          out.push({ name: f.getName(), kind: 'text', value: f.getText() ?? '' });
        } else if (f instanceof PDFCheckBox) {
          out.push({ name: f.getName(), kind: 'checkbox', value: f.isChecked() });
        } else if (f instanceof PDFDropdown) {
          out.push({
            name: f.getName(),
            kind: 'dropdown',
            value: f.getSelected()[0] ?? '',
            options: f.getOptions(),
          });
        }
      }
      return out;
    } catch {
      return [];
    }
  },

  async fillAndFlattenAcroForm(
    bytes: Uint8Array,
    values: Record<string, string | boolean>,
  ): Promise<Uint8Array> {
    const { PDFDocument, PDFTextField, PDFCheckBox, PDFDropdown } = await getPdfLib();
    const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
    const form = doc.getForm();
    for (const [name, val] of Object.entries(values)) {
      try {
        const f = form.getField(name);
        if (f instanceof PDFTextField && typeof val === 'string') {
          f.setText(cleanPdfText(val));
        } else if (f instanceof PDFCheckBox && typeof val === 'boolean') {
          if (val) f.check();
          else f.uncheck();
        } else if (f instanceof PDFDropdown && typeof val === 'string' && val) {
          f.select(val);
        }
      } catch {
        // ignore missing or read-only field
      }
    }
    try {
      form.flatten();
    } catch {
      // keep filled fields if flatten unsupported
    }
    doc.setProducer('Scanholu');
    doc.setCreator('Scanholu');
    return doc.save();
  },

  async fromImages(imgs: Array<{ dataUrl: string; w: number; h: number }>): Promise<Uint8Array> {
    const { PDFDocument } = await getPdfLib();
    const d = await PDFDocument.create();
    for (const im of imgs) {
      const e = await embedImage(d, im.dataUrl);
      const W = 595.28;
      const H = (W * im.h) / im.w;
      d.addPage([W, H]).drawImage(e, { x: 0, y: 0, width: W, height: H });
    }
    d.setProducer('Scanholu');
    d.setCreator('Scanholu');
    return d.save();
  },

  async compose(
    pages: ComposePageSource[],
    itemsByPage: EditorOverlayItem[][],
    opts: { title?: string } = {},
  ): Promise<Uint8Array> {
    const { PDFDocument, StandardFonts, rgb } = await getPdfLib();
    const hexRgb = (h?: string) => {
      const n = parseInt((h || '#111111').slice(1), 16);
      return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
    };

    const out = await PDFDocument.create();
    const cache = new Map<string, import('pdf-lib').PDFDocument>();
    for (const p of pages) {
      let src = cache.get(p.srcId);
      if (!src) {
        src = await PDFDocument.load(p.bytes, { ignoreEncryption: true });
        cache.set(p.srcId, src);
      }
      const [cp] = await out.copyPages(src, [p.index]);
      out.addPage(cp);
    }

    const font = await out.embedFont(StandardFonts.Helvetica);
    const imgs = new Map<string, import('pdf-lib').PDFImage>();
    const pgs = out.getPages();

    for (let i = 0; i < pgs.length; i++) {
      const pg = pgs[i]!;
      const { width: W, height: H } = pg.getSize();
      for (const it of itemsByPage[i] ?? []) {
        if (it.type === 'text') {
          const s = it.size ?? 11;
          String(it.text || '')
            .split('\n')
            .forEach((ln, k) => {
              const t = cleanPdfText(ln);
              if (!t) return;
              pg.drawText(t, {
                x: it.x * W,
                y: H - it.y * H - s * (0.93 + k * 1.2),
                size: s,
                font,
                color: hexRgb(it.color),
              });
            });
        } else if (it.src) {
          let img = imgs.get(it.src);
          if (!img) {
            img = await embedImage(out, it.src);
            imgs.set(it.src, img);
          }
          const w = (it.w ?? 0.25) * W;
          const h = w / (it.ratio || 1);
          pg.drawImage(img, { x: it.x * W, y: H - it.y * H - h, width: w, height: h });
        }
      }
    }

    if (opts.title) out.setTitle(cleanSingleLine(opts.title));
    out.setProducer('Scanholu');
    out.setCreator('Scanholu');
    out.setModificationDate(new Date());
    return out.save();
  },

  async protect(bytes: Uint8Array, password: string): Promise<Uint8Array> {
    const pages = await pdfEngine.render(bytes, { maxW: 1650, quality: 0.86 });
    const { jsPDF } = await import('jspdf');
    const f = pages[0]!;
    const doc = new jsPDF({
      unit: 'pt',
      format: [f.w, f.h],
      orientation: f.w > f.h ? 'landscape' : 'portrait',
      compress: true,
      encryption: {
        userPassword: password,
        ownerPassword: `${password}#scanholu-owner`,
        userPermissions: ['print', 'copy'],
      },
    });
    pages.forEach((p, i) => {
      if (i) doc.addPage([p.w, p.h], p.w > p.h ? 'landscape' : 'portrait');
      doc.addImage(p.img, 'JPEG', 0, 0, p.w, p.h, undefined, 'FAST');
    });
    return new Uint8Array(doc.output('arraybuffer'));
  },

  async buildDocument(
    blocks: DocBlock[],
    opts: { sigs?: Record<string, SignatureRecord>; title?: string } = {},
  ): Promise<Uint8Array> {
    const { PDFDocument, StandardFonts, rgb } = await getPdfLib();
    const d = await PDFDocument.create();
    const F = await d.embedFont(StandardFonts.Helvetica);
    const B = await d.embedFont(StandardFonts.HelveticaBold);
    const W = 595.28;
    const H = 841.89;
    const M = 70;
    const CW = W - 2 * M;
    const ink = rgb(0.07, 0.07, 0.07);
    const mute = rgb(0.42, 0.42, 0.42);
    const rule = rgb(0.72, 0.72, 0.72);
    let pg = d.addPage([W, H]);
    let y = H - M;

    const need = (h: number) => {
      if (y - h < M) {
        pg = d.addPage([W, H]);
        y = H - M;
      }
    };

    const wrap = (t: string, f: typeof F, s: number, mw: number) => {
      const out: string[] = [];
      for (const para of t.split('\n')) {
        const ws = para.split(/\s+/).filter(Boolean);
        if (!ws.length) {
          out.push('');
          continue;
        }
        let line = '';
        for (const w of ws) {
          const tt = line ? `${line} ${w}` : w;
          if (f.widthOfTextAtSize(tt, s) > mw && line) {
            out.push(line);
            line = w;
          } else {
            line = tt;
          }
        }
        out.push(line);
      }
      return out;
    };

    const drawTextBlock = (
      t: string,
      o: {
        f?: typeof F;
        s?: number;
        lh?: number;
        align?: 'left' | 'center' | 'right';
        color?: typeof ink;
        indent?: number;
        after?: number;
      } = {},
    ) => {
      const f = o.f ?? F;
      const s = o.s ?? 11;
      const lh = o.lh ?? s * 1.5;
      const align = o.align ?? 'left';
      const color = o.color ?? ink;
      const indent = o.indent ?? 0;
      const after = o.after ?? 0;
      for (const ln of wrap(cleanPdfText(t), f, s, CW - indent)) {
        need(lh);
        y -= lh;
        const tw = f.widthOfTextAtSize(ln, s);
        const x =
          align === 'center' ? M + (CW - tw) / 2 : align === 'right' ? M + CW - tw : M + indent;
        if (ln) pg.drawText(ln, { x, y: y + lh * 0.3, size: s, font: f, color });
      }
      y -= after;
    };

    const sigImgs: Record<string, import('pdf-lib').PDFImage> = {};
    const sigBox = async (
      sig: SignatureRecord | undefined,
      x0: number,
      w: number,
      label: string,
    ) => {
      if (sig) {
        const img = sigImgs[sig.id] ?? (sigImgs[sig.id] = await embedImage(d, sig.dataUrl));
        let iw = Math.min(w - 10, 62 * sig.ratio);
        let ih = iw / sig.ratio;
        if (ih > 62) {
          ih = 62;
          iw = ih * sig.ratio;
        }
        pg.drawImage(img, { x: x0 + 4, y: y + 4, width: iw, height: ih });
      }
      pg.drawLine({ start: { x: x0, y }, end: { x: x0 + w, y }, thickness: 0.7, color: rule });
      const lab = cleanSingleLine(label);
      if (lab) pg.drawText(lab, { x: x0, y: y - 14, size: 9.5, font: F, color: mute });
    };

    const sigMap = opts.sigs ?? {};
    for (const b of blocks) {
      const t = b.text || '';
      const al = b.align || 'left';
      if (b.type === 'title') drawTextBlock(t, { f: B, s: 18, lh: 25, align: al, after: 14 });
      else if (b.type === 'heading') {
        y -= 6;
        drawTextBlock(t, { f: B, s: 11.5, lh: 18, align: al, after: 6 });
      } else if (b.type === 'para') drawTextBlock(t, { s: 11, lh: 16.5, align: al, after: 9 });
      else if (b.type === 'meta') drawTextBlock(t, { s: 11, lh: 16.5, align: al, after: 12 });
      else if (b.type === 'list') {
        for (const li of t.split('\n').filter((s) => s.trim())) {
          need(16.5);
          const yy = y;
          pg.drawText('•', { x: M + 2, y: yy - 16.5 + 16.5 * 0.3, size: 11, font: F, color: ink });
          drawTextBlock(li, { s: 11, lh: 16.5, indent: 16 });
          y -= 4;
        }
        y -= 6;
      } else if (b.type === 'divider') {
        need(20);
        y -= 10;
        pg.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 0.6, color: rule });
        y -= 10;
      } else if (b.type === 'spacer') {
        y -= 22;
      } else if (b.type === 'sign') {
        need(110);
        y -= 82;
        const w = 200;
        const x0 = al === 'right' ? M + CW - w : al === 'center' ? M + (CW - w) / 2 : M;
        await sigBox(b.sigId ? sigMap[b.sigId] : undefined, x0, w, t);
        y -= 24;
      } else if (b.type === 'sign2') {
        need(110);
        y -= 82;
        const [la = '', lb = ''] = t.split('|');
        const w = (CW - 40) / 2;
        await sigBox(b.sigId ? sigMap[b.sigId] : undefined, M, w, la);
        await sigBox(undefined, M + w + 40, w, lb);
        y -= 24;
      }
    }

    if (opts.title) d.setTitle(cleanSingleLine(opts.title));
    d.setProducer('Scanholu');
    d.setCreator('Scanholu');
    return d.save();
  },
};
