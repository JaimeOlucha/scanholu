const MONTHS = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
];

const pad2 = (n: number) => String(n).padStart(2, '0');

export function uid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return Date.now().toString(36) + Math.random().toString(36).slice(2);
}

export function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function fmtDate(d: Date = new Date(), format: 'short' | 'long' | 'iso' = 'short'): string {
  if (format === 'long') return `${d.getDate()} de ${MONTHS[d.getMonth()]} de ${d.getFullYear()}`;
  if (format === 'iso') return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  return `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}/${d.getFullYear()}`;
}

export function relTime(ts: number, now = new Date()): string {
  const d = new Date(ts);
  const diff = (now.getTime() - d.getTime()) / 1000;
  if (diff < 60) return 'Ahora';
  if (diff < 3600) return `Hace ${Math.floor(diff / 60)} min`;
  if (d.toDateString() === now.toDateString()) {
    return `Hoy, ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  }
  const y = new Date(now);
  y.setDate(now.getDate() - 1);
  if (d.toDateString() === y.toDateString()) return 'Ayer';
  return `${d.getDate()} ${MONTHS[d.getMonth()]?.slice(0, 3) ?? ''}${
    d.getFullYear() !== now.getFullYear() ? ` ${d.getFullYear()}` : ''
  }`;
}

export function fmtSize(bytes: number): string {
  if (bytes > 1048576) return `${(bytes / 1048576).toFixed(1).replace('.', ',')} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export function safePdfFileName(name: string): string {
  const clean = String(name || 'documento')
    .replace(/[\\/:*?"<>|]+/g, '')
    .trim();
  return `${clean || 'documento'}.pdf`;
}

export function downloadPdf(bytes: Uint8Array, fileName: string): void {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const url = URL.createObjectURL(new Blob([copy], { type: 'application/pdf' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function canShareFiles(): boolean {
  try {
    return Boolean(
      navigator.canShare &&
        navigator.canShare({
          files: [new File([new Uint8Array(1)], 'a.pdf', { type: 'application/pdf' })],
        }),
    );
  } catch {
    return false;
  }
}

export async function sharePdf(
  bytes: Uint8Array,
  fileName: string,
  text?: string,
): Promise<'shared' | 'downloaded' | 'cancel'> {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const file = new File([copy], fileName, { type: 'application/pdf' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: fileName, text });
      return 'shared';
    } catch (e) {
      if (e instanceof Error && e.name === 'AbortError') return 'cancel';
    }
  }
  downloadPdf(bytes, fileName);
  return 'downloaded';
}

export function fileToDataUrl(file: File): Promise<string> {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result || ''));
    r.onerror = rej;
    r.readAsDataURL(file);
  });
}

export function makeThumb(dataUrl: string, width = 220): Promise<string> {
  return new Promise((res) => {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = width;
      c.height = Math.max(1, Math.round((width * img.naturalHeight) / img.naturalWidth));
      c.getContext('2d')?.drawImage(img, 0, 0, c.width, c.height);
      res(c.toDataURL('image/jpeg', 0.7));
    };
    img.onerror = () => res('');
    img.src = dataUrl;
  });
}
