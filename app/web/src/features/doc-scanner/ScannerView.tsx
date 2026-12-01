import { useEffect, useRef, useState } from 'react';
import {
  type QuadCorners,
  type ScanFilterMode,
} from '../../shared/adapters/scanner/algorithms';
import { scannerClient } from '../../shared/adapters/scanner/scannerClient';
import { pdfEngine } from '../../shared/adapters/pdf/pdfEngine';
import { clamp, fmtDate, makeThumb, uid } from '../../shared/lib/format';
import { ToggleSwitch } from '../../widgets/toast/Toast';

interface ScanPage {
  id: string;
  preview: string;
  corners: QuadCorners;
  found: boolean;
  filter: ScanFilterMode;
  out: string | null;
  ar: number;
  ow?: number;
  oh?: number;
}

const FILTERS: Array<{ id: ScanFilterMode; label: string }> = [
  { id: 'enhanced', label: 'Mejorado' },
  { id: 'original', label: 'Color' },
  { id: 'gray', label: 'Gris' },
  { id: 'bw', label: 'B/N' },
];

export interface ScanSavePayload {
  bytes: Uint8Array;
  name: string;
  pages: number;
  thumb: string;
}

interface ScannerViewProps {
  initialMode: 'doc' | 'id';
  onClose: () => void;
  onBusy: (msg: string | null) => void;
  onToast: (msg: string) => void;
  onSaved: (payload: ScanSavePayload) => Promise<void>;
}

export function ScannerView({
  initialMode,
  onClose,
  onBusy,
  onToast,
  onSaved,
}: ScannerViewProps) {
  const [mode, setMode] = useState<'doc' | 'id'>(initialMode);
  const [stage, setStage] = useState<'capture' | 'crop' | 'review'>('capture');
  const [pages, setPages] = useState<ScanPage[]>([]);
  const [curId, setCurId] = useState<string | null>(null);
  const [applyAll, setApplyAll] = useState(false);
  const [idSize, setIdSize] = useState<'real' | 'big'>('real');
  const [lastFilter, setLastFilter] = useState<ScanFilterMode>('enhanced');
  const [loupe, setLoupe] = useState<{ x: number; y: number; w: number; h: number } | null>(null);

  // Protección DNI / Carné modo AEPD
  const [aepdEnabled, setAepdEnabled] = useState(false);
  const [aepdReason, setAepdReason] = useState('');

  const rawRef = useRef<Record<string, HTMLCanvasElement>>({});
  const warpRef = useRef<Record<string, HTMLCanvasElement>>({});
  const cropBoxRef = useRef<HTMLDivElement | null>(null);
  const cropDragRef = useRef<{ i: number; rect: DOMRect } | null>(null);
  const camRef = useRef<HTMLInputElement | null>(null);
  const galRef = useRef<HTMLInputElement | null>(null);
  const idOneRef = useRef(false);

  const curPage = pages.find((p) => p.id === curId) ?? null;
  const donePages = pages.filter((p) => p.out);

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const drag = cropDragRef.current;
      if (!drag) return;
      e.preventDefault();
      const x = clamp((e.clientX - drag.rect.left) / drag.rect.width, 0, 1);
      const y = clamp((e.clientY - drag.rect.top) / drag.rect.height, 0, 1);
      setPages((prev) =>
        prev.map((p) => {
          if (p.id !== curId) return p;
          const nextCorners = [...p.corners] as QuadCorners;
          nextCorners[drag.i] = { x, y };
          return { ...p, corners: nextCorners };
        }),
      );
      setLoupe({ x, y, w: drag.rect.width, h: drag.rect.height });
    };
    const onUp = () => {
      if (cropDragRef.current) {
        cropDragRef.current = null;
        setLoupe(null);
      }
    };
    window.addEventListener('pointermove', onMove, { passive: false });
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, [curId]);

  const processPage = async (p: ScanPage): Promise<ScanPage> => {
    const raw = rawRef.current[p.id];
    if (!raw) return p;
    const warped = await scannerClient.warp(raw, p.corners);
    warpRef.current[p.id] = warped;
    const filtered = await scannerClient.filter(warped, p.filter);
    return {
      ...p,
      out: filtered.toDataURL('image/jpeg', 0.86),
      ow: warped.width,
      oh: warped.height,
    };
  };

  const addFiles = async (fileList: FileList | null) => {
    let files = [...(fileList ?? [])].filter((f) => /^image\//.test(f.type));
    if (!files.length) return;
    if (mode === 'id') {
      const left = 2 - donePages.length;
      if (left <= 0) return onToast('Ya tienes las dos caras');
      files = files.slice(0, left);
    }
    try {
      onBusy(files.length > 1 ? `Procesando ${files.length} páginas…` : 'Detectando bordes…');
      const added: ScanPage[] = [];
      for (const f of files) {
        const raw = await scannerClient.load(f);
        const id = uid();
        rawRef.current[id] = raw;
        const det = await scannerClient.detect(raw);
        added.push({
          id,
          preview: scannerClient.preview(raw, 1200),
          corners: det.corners,
          found: det.found,
          filter: lastFilter,
          out: null,
          ar: raw.width / raw.height,
        });
      }
      if (added.length === 1) {
        setPages((prev) => [...prev, added[0]!]);
        setCurId(added[0]!.id);
        setStage('crop');
        onBusy(null);
        return;
      }
      const processed: ScanPage[] = [];
      for (const p of added) {
        processed.push(await processPage(p));
      }
      setPages((prev) => {
        const next = [...prev, ...processed];
        setStage(mode === 'id' && next.filter((x) => x.out).length < 2 ? 'capture' : 'review');
        return next;
      });
      setCurId(processed[0]!.id);
      onBusy(null);
    } catch {
      onBusy(null);
      onToast('No se pudo procesar la imagen');
    }
  };

  const applyCrop = async () => {
    if (!curPage) return;
    onBusy('Corrigiendo perspectiva…');
    try {
      const processed = await processPage(curPage);
      const nextPages = pages.map((x) => (x.id === processed.id ? processed : x));
      setPages(nextPages);
      const needBack = mode === 'id' && nextPages.filter((x) => x.out).length < 2;
      setStage(needBack ? 'capture' : 'review');
      if (needBack) onToast('Cara delantera lista · ahora el reverso');
    } catch {
      onToast('No se pudo recortar');
    } finally {
      onBusy(null);
    }
  };

  const cancelCrop = () => {
    const nextPages = curPage && !curPage.out ? pages.filter((x) => x.id !== curPage.id) : pages;
    setPages(nextPages);
    setStage(nextPages.length ? 'review' : 'capture');
    setCurId(nextPages.length ? (curPage?.out ? curPage.id : nextPages[nextPages.length - 1]!.id) : null);
  };

  const setFilter = async (f: ScanFilterMode) => {
    setLastFilter(f);
    onBusy('Aplicando filtro…');
    try {
      const next: ScanPage[] = [];
      for (const p of pages) {
        if ((applyAll || p.id === curId) && warpRef.current[p.id]) {
          const filtered = await scannerClient.filter(warpRef.current[p.id]!, f);
          next.push({ ...p, filter: f, out: filtered.toDataURL('image/jpeg', 0.86) });
        } else {
          next.push(p);
        }
      }
      setPages(next);
    } finally {
      onBusy(null);
    }
  };

  const rotateCurrent = async () => {
    if (!curPage || !warpRef.current[curPage.id]) return;
    onBusy('Girando…');
    try {
      const w = scannerClient.rotate(warpRef.current[curPage.id]!);
      warpRef.current[curPage.id] = w;
      const filtered = await scannerClient.filter(w, curPage.filter);
      setPages((prev) =>
        prev.map((x) =>
          x.id === curPage.id
            ? { ...x, ow: w.width, oh: w.height, out: filtered.toDataURL('image/jpeg', 0.86) }
            : x,
        ),
      );
    } finally {
      onBusy(null);
    }
  };

  const moveCurrent = (delta: number) => {
    if (mode === 'id') {
      setPages((prev) => [...prev].reverse());
      return;
    }
    setPages((prev) => {
      const a = [...prev];
      const i = a.findIndex((p) => p.id === curId);
      const j = i + delta;
      if (i < 0 || j < 0 || j >= a.length) return prev;
      [a[i], a[j]] = [a[j]!, a[i]!];
      return a;
    });
  };

  const deleteCurrent = () => {
    if (!curPage) return;
    const next = pages.filter((x) => x.id !== curPage.id);
    setPages(next);
    setCurId(next.length ? next[next.length - 1]!.id : null);
    setStage(mode === 'id' ? 'capture' : next.length ? 'review' : 'capture');
  };

  const saveScan = async () => {
    const ready = pages.filter((p) => p.out);
    if (!ready.length) return;
    const isId = mode === 'id';
    if (isId && ready.length < 2 && !idOneRef.current) {
      idOneRef.current = true;
      setTimeout(() => {
        idOneRef.current = false;
      }, 4000);
      onToast('Falta el reverso. Pulsa otra vez para guardar solo una cara.');
      return;
    }
    onBusy('Creando PDF…');
    try {
      const sheet = isId
        ? await scannerClient.composeIdCardA4(
            ready.map((p) => p.out!),
            idSize,
            { enabled: aepdEnabled, reason: aepdReason },
          )
        : null;
      const bytes = await pdfEngine.fromImages(
        sheet
          ? [sheet]
          : ready.map((p) => ({ dataUrl: p.out!, w: p.ow ?? 1200, h: p.oh ?? 1600 })),
      );
      const d = new Date();
      const stamp = `${fmtDate(d, 'short').replace(/\//g, '-')} ${String(d.getHours()).padStart(2, '0')}.${String(d.getMinutes()).padStart(2, '0')}`;
      const prefix = isId ? (aepdEnabled ? 'Carné AEPD' : 'Carné') : 'Escaneo';
      const name = `${prefix} ${stamp}`;
      const thumb = await makeThumb(sheet ? sheet.dataUrl : ready[0]!.out!);
      await onSaved({ bytes, name, pages: isId ? 1 : ready.length, thumb });
    } catch {
      onToast('No se pudo crear el PDF');
    } finally {
      onBusy(null);
    }
  };

  const pts = curPage
    ? curPage.corners.map((c) => `${(c.x * 100).toFixed(2)},${(c.y * 100).toFixed(2)}`)
    : [];
  const scanPoly = pts.join(' ');
  const scanMask = pts.length === 4 ? `M0 0H100V100H0Z M${pts.join(' L')} Z` : '';

  const aepdPreviewText = `COPIA PROTEGIDA · ${(aepdReason.trim() || 'USO EXCLUSIVO').toUpperCase()} · ${fmtDate(new Date(), 'short')}`;

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 30,
        background: '#0B0B0A',
        color: '#F3F2EE',
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      <input
        ref={camRef}
        type="file"
        accept="image/*"
        capture="environment"
        style={{ display: 'none' }}
        onChange={(e) => {
          void addFiles(e.target.files);
          e.target.value = '';
        }}
      />
      <input
        ref={galRef}
        type="file"
        accept="image/*"
        multiple
        style={{ display: 'none' }}
        onChange={(e) => {
          void addFiles(e.target.files);
          e.target.value = '';
        }}
      />

      <header
        style={{
          flex: 'none',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
          padding: 'calc(env(safe-area-inset-top) + 10px) 12px 10px',
        }}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar escáner"
          style={{
            width: 44,
            height: 44,
            borderRadius: 14,
            border: 0,
            background: 'rgba(255,255,255,.08)',
            color: 'inherit',
            cursor: 'pointer',
            display: 'grid',
            placeItems: 'center',
          }}
        >
          <span className="ms" style={{ fontSize: 24 }}>
            close
          </span>
        </button>
        <div style={{ fontSize: 15, fontWeight: 600 }}>Escanear</div>
        {stage === 'review' ? (
          <button
            type="button"
            onClick={() => void saveScan()}
            style={{
              height: 42,
              padding: '0 16px',
              borderRadius: 14,
              border: 0,
              background: '#F3F2EE',
              color: '#0B0B0A',
              cursor: 'pointer',
              fontSize: 14,
              fontWeight: 600,
              opacity: donePages.length ? 1 : 0.4,
            }}
          >
            {mode === 'id' ? 'Guardar' : 'Guardar PDF'}
          </button>
        ) : (
          <div style={{ width: 44 }} />
        )}
      </header>

      {stage === 'capture' && (
        <div
          style={{
            flex: 1,
            minHeight: 0,
            overflowY: 'auto',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 'clamp(16px, 3dvh, 28px)',
            padding: '12px 24px calc(env(safe-area-inset-bottom) + 20px)',
          }}
        >
          {donePages.length === 0 && (
            <div style={{ display: 'flex', padding: 3, borderRadius: 14, background: 'rgba(255,255,255,.08)', gap: 2 }}>
              {(
                [
                  { id: 'doc', label: 'Documento', icon: 'description' },
                  { id: 'id', label: 'Carné / tarjeta', icon: 'badge' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    setMode(m.id);
                    setPages([]);
                    setCurId(null);
                  }}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                    height: 38,
                    padding: '0 14px',
                    borderRadius: 11,
                    border: 0,
                    background: mode === m.id ? '#F3F2EE' : 'transparent',
                    color: mode === m.id ? '#0B0B0A' : 'rgba(243,242,238,.75)',
                    cursor: 'pointer',
                    fontSize: 13.5,
                    fontWeight: 550,
                  }}
                >
                  <span className="ms" style={{ fontSize: 18 }}>
                    {m.icon}
                  </span>
                  {m.label}
                </button>
              ))}
            </div>
          )}

          {mode === 'doc' ? (
            <>
              <div style={{ position: 'relative', width: 'min(64vw, 260px)', aspectRatio: '1 / 1.414', borderRadius: 10 }}>
                <div style={{ position: 'absolute', left: 0, top: 0, width: 34, height: 34, borderLeft: '3px solid #F3F2EE', borderTop: '3px solid #F3F2EE', borderTopLeftRadius: 10 }} />
                <div style={{ position: 'absolute', right: 0, top: 0, width: 34, height: 34, borderRight: '3px solid #F3F2EE', borderTop: '3px solid #F3F2EE', borderTopRightRadius: 10 }} />
                <div style={{ position: 'absolute', left: 0, bottom: 0, width: 34, height: 34, borderLeft: '3px solid #F3F2EE', borderBottom: '3px solid #F3F2EE', borderBottomLeftRadius: 10 }} />
                <div style={{ position: 'absolute', right: 0, bottom: 0, width: 34, height: 34, borderRight: '3px solid #F3F2EE', borderBottom: '3px solid #F3F2EE', borderBottomRightRadius: 10 }} />
                <div
                  style={{
                    position: 'absolute',
                    inset: 0,
                    display: 'grid',
                    placeItems: 'center',
                    textAlign: 'center',
                    padding: 24,
                    fontFamily: 'var(--font-serif)',
                    fontSize: 26,
                    lineHeight: 1.15,
                    color: 'rgba(243,242,238,.85)',
                  }}
                >
                  Coloca el documento sobre una superficie oscura
                </div>
              </div>
              <div style={{ fontSize: 14, lineHeight: 1.5, color: 'rgba(243,242,238,.6)', textAlign: 'center', maxWidth: 300 }}>
                Detectamos los bordes, corregimos la perspectiva y limpiamos sombras automáticamente.
              </div>
            </>
          ) : (
            <>
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 14 }}>
                <div style={{ display: 'flex', gap: 6 }}>
                  {[0, 1].map((i) => (
                    <span
                      key={i}
                      style={{
                        width: 28,
                        height: 4,
                        borderRadius: 99,
                        background:
                          i < donePages.length
                            ? '#8EA6FF'
                            : i === donePages.length
                              ? '#F3F2EE'
                              : 'rgba(243,242,238,.2)',
                      }}
                    />
                  ))}
                </div>
                <div style={{ fontSize: 12, fontWeight: 600, letterSpacing: '.08em', textTransform: 'uppercase', color: 'rgba(243,242,238,.55)' }}>
                  Paso {Math.min(2, donePages.length + 1)} de 2
                </div>
              </div>
              <div style={{ position: 'relative', width: 'min(78vw, 340px)', aspectRatio: '85.6 / 54' }}>
                <div style={{ position: 'absolute', left: 0, top: 0, width: 28, height: 28, borderLeft: '3px solid #F3F2EE', borderTop: '3px solid #F3F2EE', borderTopLeftRadius: 14 }} />
                <div style={{ position: 'absolute', right: 0, top: 0, width: 28, height: 28, borderRight: '3px solid #F3F2EE', borderTop: '3px solid #F3F2EE', borderTopRightRadius: 14 }} />
                <div style={{ position: 'absolute', left: 0, bottom: 0, width: 28, height: 28, borderLeft: '3px solid #F3F2EE', borderBottom: '3px solid #F3F2EE', borderBottomLeftRadius: 14 }} />
                <div style={{ position: 'absolute', right: 0, bottom: 0, width: 28, height: 28, borderRight: '3px solid #F3F2EE', borderBottom: '3px solid #F3F2EE', borderBottomRightRadius: 14 }} />
                {donePages[0]?.out && (
                  <img
                    src={donePages[0].out}
                    alt=""
                    style={{
                      position: 'absolute',
                      left: '12%',
                      top: '14%',
                      width: '30%',
                      borderRadius: 6,
                      opacity: 0.55,
                      transform: 'rotate(-6deg)',
                      boxShadow: '0 6px 18px rgba(0,0,0,.5)',
                    }}
                  />
                )}
                <div
                  style={{
                    position: 'absolute',
                    inset: 0,
                    display: 'grid',
                    placeItems: 'center',
                    textAlign: 'center',
                    padding: 20,
                    fontFamily: 'var(--font-serif)',
                    fontSize: 30,
                    lineHeight: 1.1,
                  }}
                >
                  {donePages.length ? 'Reverso' : 'Cara delantera'}
                </div>
              </div>
              <div style={{ fontSize: 14, lineHeight: 1.5, color: 'rgba(243,242,238,.6)', textAlign: 'center', maxWidth: 300 }}>
                {donePages.length
                  ? 'Dale la vuelta a la tarjeta y haz la foto del reverso.'
                  : 'DNI, tarjeta SIP, carné de conducir… Ambas caras en una hoja con protección AEPD opcional.'}
              </div>
            </>
          )}

          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 16 }}>
            <button
              type="button"
              onClick={() => camRef.current?.click()}
              aria-label="Hacer foto"
              className="tap-fab"
              style={{
                width: 78,
                height: 78,
                borderRadius: '50%',
                border: '4px solid #F3F2EE',
                background: 'transparent',
                cursor: 'pointer',
                display: 'grid',
                placeItems: 'center',
                transition: 'transform .15s',
              }}
            >
              <span
                style={{
                  width: 60,
                  height: 60,
                  borderRadius: '50%',
                  background: '#F3F2EE',
                  display: 'grid',
                  placeItems: 'center',
                  color: '#0B0B0A',
                }}
              >
                <span className="ms" style={{ fontSize: 28 }}>
                  photo_camera
                </span>
              </span>
            </button>
            <button
              type="button"
              onClick={() => galRef.current?.click()}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                height: 42,
                padding: '0 16px',
                borderRadius: 99,
                border: 0,
                background: 'rgba(255,255,255,.1)',
                color: 'inherit',
                cursor: 'pointer',
                fontSize: 14,
                fontWeight: 500,
              }}
            >
              <span className="ms" style={{ fontSize: 20 }}>
                photo_library
              </span>
              Elegir de la galería
            </button>
          </div>
        </div>
      )}

      {stage === 'crop' && curPage && (
        <>
          <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '12px 24px' }}>
            <div
              ref={cropBoxRef}
              style={{
                position: 'relative',
                width: `min(100%, calc((100dvh - 270px) * ${curPage.ar}))`,
                aspectRatio: `${curPage.ar}`,
                touchAction: 'none',
                userSelect: 'none',
              }}
            >
              <img
                src={curPage.preview}
                alt=""
                draggable={false}
                style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', display: 'block', pointerEvents: 'none' }}
              />
              <svg
                viewBox="0 0 100 100"
                preserveAspectRatio="none"
                style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none', overflow: 'visible' }}
              >
                <path d={scanMask} fill="rgba(0,0,0,.55)" fillRule="evenodd" />
                <polygon points={scanPoly} fill="rgba(110,140,255,.12)" stroke="#8EA6FF" strokeWidth="2" vectorEffect="non-scaling-stroke" />
              </svg>
              {curPage.corners.map((c, i) => (
                <div
                  key={i}
                  onPointerDown={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    try {
                      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
                    } catch {
                      // ignore
                    }
                    if (!cropBoxRef.current) return;
                    cropDragRef.current = { i, rect: cropBoxRef.current.getBoundingClientRect() };
                  }}
                  style={{
                    position: 'absolute',
                    left: `${c.x * 100}%`,
                    top: `${c.y * 100}%`,
                    width: 48,
                    height: 48,
                    margin: '-24px 0 0 -24px',
                    display: 'grid',
                    placeItems: 'center',
                    touchAction: 'none',
                    cursor: 'grab',
                  }}
                >
                  <div
                    style={{
                      width: 22,
                      height: 22,
                      borderRadius: '50%',
                      background: '#fff',
                      border: '3px solid #8EA6FF',
                      boxShadow: '0 2px 8px rgba(0,0,0,.4)',
                    }}
                  />
                </div>
              ))}
              {loupe && (
                <div
                  style={{
                    position: 'absolute',
                    left: `${loupe.x * 100}%`,
                    top: `${loupe.y * 100}%`,
                    width: 96,
                    height: 96,
                    margin: '-140px 0 0 -48px',
                    borderRadius: '50%',
                    border: '3px solid #fff',
                    boxShadow: '0 6px 20px rgba(0,0,0,.5)',
                    backgroundImage: `url(${curPage.preview})`,
                    backgroundSize: `${loupe.w * 2.5}px ${loupe.h * 2.5}px`,
                    backgroundPosition: `${-(loupe.x * loupe.w * 2.5 - 48)}px ${-(loupe.y * loupe.h * 2.5 - 48)}px`,
                    backgroundRepeat: 'no-repeat',
                    pointerEvents: 'none',
                  }}
                >
                  <div
                    style={{
                      position: 'absolute',
                      left: '50%',
                      top: '50%',
                      width: 14,
                      height: 14,
                      margin: '-7px 0 0 -7px',
                      borderRadius: '50%',
                      border: '2px solid #8EA6FF',
                    }}
                  />
                </div>
              )}
            </div>
            <div style={{ marginTop: 14, fontSize: 13, color: 'rgba(243,242,238,.65)', textAlign: 'center' }}>
              {curPage.found
                ? 'Bordes detectados. Arrastra las esquinas para afinar.'
                : 'No hemos encontrado bordes claros. Ajusta las esquinas.'}
            </div>
          </div>

          <div style={{ flex: 'none', display: 'flex', flexDirection: 'column', gap: 12, padding: '8px 16px calc(env(safe-area-inset-bottom) + 16px)' }}>
            <div style={{ display: 'flex', gap: 8, justifyContent: 'center' }}>
              <button
                type="button"
                onClick={async () => {
                  const raw = rawRef.current[curPage.id];
                  if (!raw) return;
                  const det = await scannerClient.detect(raw);
                  setPages((prev) => prev.map((x) => (x.id === curPage.id ? { ...x, corners: det.corners, found: det.found } : x)));
                  onToast(det.found ? 'Bordes detectados' : 'No se detectaron bordes');
                }}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  height: 38,
                  padding: '0 14px',
                  borderRadius: 99,
                  border: 0,
                  background: 'rgba(255,255,255,.1)',
                  color: 'inherit',
                  cursor: 'pointer',
                  fontSize: 13,
                  fontWeight: 500,
                }}
              >
                <span className="ms" style={{ fontSize: 18 }}>
                  auto_fix_high
                </span>
                Auto
              </button>
              <button
                type="button"
                onClick={() =>
                  setPages((prev) =>
                    prev.map((x) => (x.id === curPage.id ? { ...x, corners: scannerClient.fullQuad() } : x)),
                  )
                }
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  height: 38,
                  padding: '0 14px',
                  borderRadius: 99,
                  border: 0,
                  background: 'rgba(255,255,255,.1)',
                  color: 'inherit',
                  cursor: 'pointer',
                  fontSize: 13,
                  fontWeight: 500,
                }}
              >
                <span className="ms" style={{ fontSize: 18 }}>
                  fullscreen
                </span>
                Imagen completa
              </button>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: 10 }}>
              <button
                type="button"
                onClick={cancelCrop}
                style={{
                  height: 52,
                  borderRadius: 16,
                  border: 0,
                  background: 'rgba(255,255,255,.1)',
                  color: 'inherit',
                  cursor: 'pointer',
                  fontSize: 15,
                  fontWeight: 500,
                }}
              >
                Descartar
              </button>
              <button
                type="button"
                onClick={() => void applyCrop()}
                style={{
                  height: 52,
                  borderRadius: 16,
                  border: 0,
                  background: '#F3F2EE',
                  color: '#0B0B0A',
                  cursor: 'pointer',
                  fontSize: 15,
                  fontWeight: 600,
                }}
              >
                Recortar
              </button>
            </div>
          </div>
        </>
      )}

      {stage === 'review' && curPage && mode === 'id' && (
        <>
          <div style={{ flex: 1, minHeight: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '8px 24px' }}>
            <div
              style={{
                height: '100%',
                maxHeight: 460,
                aspectRatio: '210 / 297',
                maxWidth: '100%',
                background: '#fff',
                boxShadow: '0 10px 40px rgba(0,0,0,.6)',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: idSize === 'big' ? 'center' : 'flex-start',
                gap: '7%',
                padding: '12% 0',
                animation: 'smFade .25s',
                position: 'relative',
              }}
            >
              {donePages.map((p, idx) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setCurId(p.id)}
                  aria-label={idx === 0 ? 'Cara delantera' : 'Reverso'}
                  style={{
                    position: 'relative',
                    width: idSize === 'big' ? '61%' : '41%',
                    padding: 0,
                    border: 0,
                    background: 'none',
                    cursor: 'pointer',
                    outline: `2px solid ${p.id === curId ? '#8EA6FF' : 'transparent'}`,
                    outlineOffset: 3,
                    borderRadius: 2,
                    overflow: 'hidden',
                  }}
                >
                  <img
                    src={p.out!}
                    alt=""
                    style={{
                      width: '100%',
                      display: 'block',
                      boxShadow: '0 0 0 1px rgba(0,0,0,.12)',
                      filter: aepdEnabled ? 'grayscale(100%) contrast(1.06)' : 'none',
                    }}
                  />
                  {aepdEnabled && (
                    <div
                      aria-hidden="true"
                      style={{
                        position: 'absolute',
                        inset: 0,
                        display: 'grid',
                        placeItems: 'center',
                        pointerEvents: 'none',
                        overflow: 'hidden',
                      }}
                    >
                      <span
                        style={{
                          transform: 'rotate(-24deg)',
                          fontSize: 7,
                          fontWeight: 700,
                          color: 'rgba(22,22,21,.45)',
                          background: 'rgba(255,255,255,.35)',
                          padding: '2px 6px',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {aepdPreviewText}
                      </span>
                    </div>
                  )}
                </button>
              ))}
              {donePages.length < 2 && (
                <button
                  type="button"
                  onClick={() => setStage('capture')}
                  style={{
                    width: idSize === 'big' ? '61%' : '41%',
                    aspectRatio: '85.6 / 54',
                    border: '1.5px dashed #BDBCB6',
                    borderRadius: 6,
                    background: 'transparent',
                    cursor: 'pointer',
                    color: '#5C5B56',
                    fontSize: 12,
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 4,
                  }}
                >
                  <span className="ms" style={{ fontSize: 22 }}>
                    add_a_photo
                  </span>
                  Añadir reverso
                </button>
              )}
            </div>
          </div>

          <div
            style={{
              flex: 'none',
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
              padding: '10px 16px calc(env(safe-area-inset-bottom) + 14px)',
              maxWidth: 520,
              width: '100%',
              margin: '0 auto',
            }}
          >
            {/* Protección DNI modo AEPD */}
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
                padding: '10px 12px',
                borderRadius: 14,
                background: aepdEnabled ? 'rgba(142,166,255,.16)' : 'rgba(255,255,255,.07)',
                border: `1px solid ${aepdEnabled ? 'rgba(142,166,255,.45)' : 'rgba(255,255,255,.08)'}`,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span className="ms" style={{ fontSize: 20, color: aepdEnabled ? '#8EA6FF' : 'rgba(243,242,238,.75)' }}>
                  shield
                </span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 13.5, fontWeight: 600 }}>Proteger copia (modo AEPD)</div>
                  <div style={{ fontSize: 11.5, color: 'rgba(243,242,238,.6)' }}>
                    Blanco y negro + marca de agua con motivo y fecha
                  </div>
                </div>
                <ToggleSwitch
                  compact
                  checked={aepdEnabled}
                  onToggle={() => setAepdEnabled((v) => !v)}
                  ariaLabel="Proteger copia modo AEPD"
                />
              </div>
              {aepdEnabled && (
                <input
                  value={aepdReason}
                  onChange={(e) => setAepdReason(e.target.value)}
                  placeholder="Motivo (ej. Solo para hotel, alquiler piso…)"
                  style={{
                    height: 38,
                    padding: '0 12px',
                    borderRadius: 10,
                    border: '1px solid rgba(255,255,255,.18)',
                    background: 'rgba(0,0,0,.35)',
                    color: '#F3F2EE',
                    fontSize: 13.5,
                  }}
                />
              )}
            </div>

            <div style={{ display: 'flex', gap: 6 }}>
              {(
                [
                  { id: 'real', label: 'Tamaño real' },
                  { id: 'big', label: 'Ampliado' },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setIdSize(t.id)}
                  style={{
                    flex: 1,
                    height: 36,
                    borderRadius: 12,
                    border: 0,
                    background: idSize === t.id ? '#F3F2EE' : 'rgba(255,255,255,.08)',
                    color: idSize === t.id ? '#0B0B0A' : '#F3F2EE',
                    cursor: 'pointer',
                    fontSize: 13,
                    fontWeight: 550,
                  }}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <div style={{ display: 'flex', gap: 6 }}>
              {FILTERS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => void setFilter(f.id)}
                  style={{
                    flex: 1,
                    height: 36,
                    borderRadius: 12,
                    border: 0,
                    background: curPage.filter === f.id ? '#F3F2EE' : 'rgba(255,255,255,.08)',
                    color: curPage.filter === f.id ? '#0F0F0E' : '#F3F2EE',
                    cursor: 'pointer',
                    fontSize: 13,
                    fontWeight: 550,
                  }}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <div style={{ fontSize: 12.5, color: 'rgba(243,242,238,.6)' }}>Toca una cara para editarla</div>
              <div style={{ display: 'flex', gap: 4 }}>
                <button type="button" onClick={() => setStage('crop')} aria-label="Recortar" style={{ width: 40, height: 40, borderRadius: 12, border: 0, background: 'rgba(255,255,255,.08)', color: 'inherit', cursor: 'pointer', display: 'grid', placeItems: 'center' }}><span className="ms" style={{ fontSize: 20 }}>crop</span></button>
                <button type="button" onClick={() => void rotateCurrent()} aria-label="Girar" style={{ width: 40, height: 40, borderRadius: 12, border: 0, background: 'rgba(255,255,255,.08)', color: 'inherit', cursor: 'pointer', display: 'grid', placeItems: 'center' }}><span className="ms" style={{ fontSize: 20 }}>rotate_right</span></button>
                <button type="button" onClick={() => moveCurrent(1)} aria-label="Intercambiar caras" style={{ width: 40, height: 40, borderRadius: 12, border: 0, background: 'rgba(255,255,255,.08)', color: 'inherit', cursor: 'pointer', display: 'grid', placeItems: 'center' }}><span className="ms" style={{ fontSize: 20 }}>swap_vert</span></button>
                <button type="button" onClick={deleteCurrent} aria-label="Repetir cara" style={{ width: 40, height: 40, borderRadius: 12, border: 0, background: 'rgba(255,255,255,.08)', color: '#FF8A80', cursor: 'pointer', display: 'grid', placeItems: 'center' }}><span className="ms" style={{ fontSize: 20 }}>delete</span></button>
              </div>
            </div>
          </div>
        </>
      )}

      {stage === 'review' && curPage && mode === 'doc' && (
        <>
          <div style={{ flex: 1, minHeight: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '8px 24px' }}>
            {curPage.out && (
              <img
                src={curPage.out}
                alt=""
                style={{ maxWidth: '100%', maxHeight: '100%', display: 'block', background: '#fff', boxShadow: '0 10px 40px rgba(0,0,0,.6)', animation: 'smFade .25s' }}
              />
            )}
          </div>
          <div style={{ flex: 'none', display: 'flex', flexDirection: 'column', gap: 14, padding: '10px 0 calc(env(safe-area-inset-bottom) + 14px)', maxWidth: 560, width: '100%', margin: '0 auto' }}>
            <div className="no-scrollbar" style={{ display: 'flex', gap: 10, overflowX: 'auto', padding: '4px 16px', alignItems: 'center' }}>
              {donePages.map((p, idx) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setCurId(p.id)}
                  style={{
                    position: 'relative',
                    flex: 'none',
                    width: 48,
                    height: 64,
                    padding: 0,
                    borderRadius: 8,
                    border: `2px solid ${p.id === curId ? '#F3F2EE' : 'transparent'}`,
                    background: '#fff',
                    overflow: 'hidden',
                    cursor: 'pointer',
                  }}
                >
                  <img src={p.out!} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
                  <span style={{ position: 'absolute', right: 2, bottom: 2, minWidth: 16, height: 16, borderRadius: 5, background: 'rgba(0,0,0,.7)', color: '#fff', fontSize: 10, fontWeight: 600, display: 'grid', placeItems: 'center' }}>
                    {idx + 1}
                  </span>
                </button>
              ))}
              <button type="button" onClick={() => camRef.current?.click()} aria-label="Añadir página con cámara" style={{ flex: 'none', width: 48, height: 64, borderRadius: 8, border: '1.5px dashed rgba(243,242,238,.4)', background: 'transparent', color: 'inherit', cursor: 'pointer', display: 'grid', placeItems: 'center' }}><span className="ms" style={{ fontSize: 22 }}>add_a_photo</span></button>
              <button type="button" onClick={() => galRef.current?.click()} aria-label="Añadir desde galería" style={{ flex: 'none', width: 48, height: 64, borderRadius: 8, border: '1.5px dashed rgba(243,242,238,.4)', background: 'transparent', color: 'inherit', cursor: 'pointer', display: 'grid', placeItems: 'center' }}><span className="ms" style={{ fontSize: 22 }}>add_photo_alternate</span></button>
            </div>
            <div style={{ display: 'flex', gap: 6, padding: '0 16px' }}>
              {FILTERS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => void setFilter(f.id)}
                  style={{
                    flex: 1,
                    height: 38,
                    borderRadius: 12,
                    border: 0,
                    background: curPage.filter === f.id ? '#F3F2EE' : 'rgba(255,255,255,.08)',
                    color: curPage.filter === f.id ? '#0F0F0E' : '#F3F2EE',
                    cursor: 'pointer',
                    fontSize: 13,
                    fontWeight: 550,
                  }}
                >
                  {f.label}
                </button>
              ))}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 16px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, color: 'rgba(243,242,238,.75)' }}>
                <ToggleSwitch compact checked={applyAll} onToggle={() => setApplyAll((v) => !v)} ariaLabel="Filtro en todas" />
                Filtro en todas
              </div>
              <div style={{ display: 'flex', gap: 4 }}>
                <button type="button" onClick={() => moveCurrent(-1)} aria-label="Mover a la izquierda" style={{ width: 40, height: 40, borderRadius: 12, border: 0, background: 'rgba(255,255,255,.08)', color: 'inherit', cursor: 'pointer', display: 'grid', placeItems: 'center' }}><span className="ms" style={{ fontSize: 20 }}>chevron_left</span></button>
                <button type="button" onClick={() => moveCurrent(1)} aria-label="Mover a la derecha" style={{ width: 40, height: 40, borderRadius: 12, border: 0, background: 'rgba(255,255,255,.08)', color: 'inherit', cursor: 'pointer', display: 'grid', placeItems: 'center' }}><span className="ms" style={{ fontSize: 20 }}>chevron_right</span></button>
                <button type="button" onClick={() => setStage('crop')} aria-label="Recortar" style={{ width: 40, height: 40, borderRadius: 12, border: 0, background: 'rgba(255,255,255,.08)', color: 'inherit', cursor: 'pointer', display: 'grid', placeItems: 'center' }}><span className="ms" style={{ fontSize: 20 }}>crop</span></button>
                <button type="button" onClick={() => void rotateCurrent()} aria-label="Girar" style={{ width: 40, height: 40, borderRadius: 12, border: 0, background: 'rgba(255,255,255,.08)', color: 'inherit', cursor: 'pointer', display: 'grid', placeItems: 'center' }}><span className="ms" style={{ fontSize: 20 }}>rotate_right</span></button>
                <button type="button" onClick={deleteCurrent} aria-label="Eliminar página" style={{ width: 40, height: 40, borderRadius: 12, border: 0, background: 'rgba(255,255,255,.08)', color: '#FF8A80', cursor: 'pointer', display: 'grid', placeItems: 'center' }}><span className="ms" style={{ fontSize: 20 }}>delete</span></button>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
