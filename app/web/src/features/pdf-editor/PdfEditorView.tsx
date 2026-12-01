import { useEffect, useMemo, useRef, useState } from 'react';
import {
  type SignatureRecord,
  TEXT_COLORS,
} from '../../entities/signature/model';
import type { UserSettings } from '../../entities/user/model';
import {
  type AcroFormFieldInfo,
  type EditorOverlayItem,
  pdfEngine,
} from '../../shared/adapters/pdf/pdfEngine';
import { scannerClient } from '../../shared/adapters/scanner/scannerClient';
import {
  clamp,
  fmtDate,
  makeThumb,
  safePdfFileName,
  sharePdf,
  uid,
} from '../../shared/lib/format';
import { HistoryStack } from '../../shared/lib/history';
import { SignaturePad, renderMark } from '../../shared/lib/signatureCanvas';
import { BottomSheet } from '../../widgets/bottom-sheet/BottomSheet';
import { ToggleSwitch } from '../../widgets/toast/Toast';

export interface EditorPage {
  id: string;
  srcId: string;
  index: number;
  img: string;
  w: number;
  h: number;
}

interface ActiveTool {
  type: 'img' | 'text';
  sub: 'sig' | 'stamp' | 'check' | 'text' | 'date';
  src?: string;
  ratio?: number;
  mark?: 'check' | 'cross';
  text?: string;
  caption?: string | null;
  label: string;
}

export interface EditorExportResult {
  bytes: Uint8Array;
  name: string;
  pages: number;
  kind: 'signed' | 'scan' | 'created' | 'imported';
  protectedPdf: boolean;
  thumb: string;
}

interface PdfEditorViewProps {
  initialBytes: Uint8Array;
  initialName: string;
  origin: 'imported' | 'scan' | 'created';
  settings: UserSettings;
  sigs: SignatureRecord[];
  onClose: () => void;
  onNewSig: (mode: 'draw' | 'stamp', onCreated: (sig: SignatureRecord) => void) => void;
  onBusy: (msg: string | null) => void;
  onToast: (msg: string, action?: { label: string; run: () => void }) => void;
  onExported: (res: EditorExportResult) => Promise<void>;
}

interface HistorySnapshot {
  items: EditorOverlayItem[];
  pages: EditorPage[];
}

export function PdfEditorView({
  initialBytes,
  initialName,
  origin,
  settings,
  sigs,
  onClose,
  onNewSig,
  onBusy,
  onToast,
  onExported,
}: PdfEditorViewProps) {
  const [name, setName] = useState(initialName);
  const [pages, setPages] = useState<EditorPage[]>([]);
  const [items, setItems] = useState<EditorOverlayItem[]>([]);
  const [sel, setSel] = useState<string | null>(null);
  const [tool, setTool] = useState<ActiveTool | null>(null);
  const [dirty, setDirty] = useState(false);
  const [winW, setWinW] = useState(() => (typeof window !== 'undefined' ? window.innerWidth : 390));

  // History Undo / Redo state flags
  const histRef = useRef(new HistoryStack<HistorySnapshot>(60, 700));
  const [histRev, setHistRev] = useState(0);

  // AcroForm fillable fields support
  const [acroFields, setAcroFields] = useState<AcroFormFieldInfo[]>([]);
  const [acroValues, setAcroValues] = useState<Record<string, string | boolean>>({});

  // Sheets
  const [sheet, setSheet] = useState<
    null | 'pickSig' | 'text' | 'pages' | 'export' | 'request' | 'inperson' | 'leave' | 'acro'
  >(null);
  const [txtDraft, setTxtDraft] = useState<{ id: string; value: string; isNew?: boolean } | null>(
    null,
  );
  const [exportCfg, setExportCfg] = useState({ name: initialName, protect: false, pw: '', showPw: false });
  const [reqReady, setReqReady] = useState(false);
  const [ipName, setIpName] = useState('');
  const [ipCaption, setIpCaption] = useState(true);

  const srcMapRef = useRef<Record<string, Uint8Array>>({});
  const primarySrcIdRef = useRef<string>('');
  const reqBytesRef = useRef<Uint8Array | null>(null);
  const clipRef = useRef<{ item: EditorOverlayItem; pasteN: number } | null>(null);
  const dragRef = useRef<{
    id: string;
    mode: 'move' | 'resize';
    sx: number;
    sy: number;
    orig: EditorOverlayItem;
    rect: DOMRect;
    moved: boolean;
  } | null>(null);
  const mergeInRef = useRef<HTMLInputElement | null>(null);
  const ipCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const ipPadRef = useRef<SignaturePad | null>(null);

  const marks = useMemo(() => ({ check: renderMark('check'), cross: renderMark('cross') }), []);
  const firmas = sigs.filter((s) => s.kind === 'firma');
  const sellos = sigs.filter((s) => s.kind === 'sello');

  const edW = Math.min(winW, 860) - 32;

  useEffect(() => {
    const onResize = () => setWinW(window.innerWidth);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Load initial PDF + inspect AcroForm
  useEffect(() => {
    let cancelled = false;
    (async () => {
      onBusy('Preparando páginas…');
      try {
        const srcId = uid();
        primarySrcIdRef.current = srcId;
        srcMapRef.current = { [srcId]: initialBytes };
        const [rendered, fields] = await Promise.all([
          pdfEngine.render(initialBytes),
          pdfEngine.inspectAcroForm(initialBytes),
        ]);
        if (cancelled) return;
        setPages(
          rendered.map((p) => ({
            id: uid(),
            srcId,
            index: p.index,
            img: p.img,
            w: p.w,
            h: p.h,
          })),
        );
        setAcroFields(fields);
        const initVals: Record<string, string | boolean> = {};
        for (const f of fields) initVals[f.name] = f.value;
        setAcroValues(initVals);
        if (fields.length > 0) {
          onToast(`Formulario detectado (${fields.length} campos rellenables)`);
        }
      } catch (e) {
        if (!cancelled) {
          const msg =
            e instanceof Error && e.name === 'PasswordException'
              ? 'Este PDF está protegido con contraseña'
              : 'No se pudo leer el PDF';
          onToast(msg);
          onClose();
        }
      } finally {
        if (!cancelled) onBusy(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [initialBytes]);

  // Mount in-person signature pad
  useEffect(() => {
    if (sheet !== 'inperson') {
      ipPadRef.current?.destroy();
      ipPadRef.current = null;
      return;
    }
    const t = setTimeout(() => {
      if (ipCanvasRef.current) {
        ipPadRef.current = new SignaturePad(ipCanvasRef.current, { color: '#1D3A8F' });
      }
    }, 340);
    return () => {
      clearTimeout(t);
      ipPadRef.current?.destroy();
      ipPadRef.current = null;
    };
  }, [sheet]);

  const snap = (merge = false) => {
    histRef.current.push({ items, pages }, { merge });
    setHistRev((n) => n + 1);
  };

  const undo = () => {
    const prev = histRef.current.undo({ items, pages });
    if (!prev) return onToast('Nada que deshacer');
    setItems(prev.items);
    setPages(prev.pages);
    setSel(null);
    setDirty(true);
    setHistRev((n) => n + 1);
  };

  const redo = () => {
    const next = histRef.current.redo({ items, pages });
    if (!next) return onToast('Nada que rehacer');
    setItems(next.items);
    setPages(next.pages);
    setSel(null);
    setDirty(true);
    setHistRev((n) => n + 1);
  };

  const patchItem = (id: string, patch: Partial<EditorOverlayItem>) => {
    setItems((prev) => prev.map((it) => (it.id === id ? { ...it, ...patch } : it)));
    setDirty(true);
  };

  const delItem = (id: string, quiet = false) => {
    if (!quiet) snap();
    setItems((prev) => prev.filter((it) => it.id !== id));
    setSel(null);
    setDirty(true);
  };

  const delGroup = (id: string) => {
    const it = items.find((i) => i.id === id);
    if (!it?.group) return delItem(id);
    const n = items.filter((i) => i.group === it.group).length;
    snap();
    setItems((prev) => prev.filter((i) => i.group !== it.group));
    setSel(null);
    setDirty(true);
    onToast(`Eliminado de ${n} páginas`, { label: 'Deshacer', run: () => undo() });
  };

  const dupItem = (id: string) => {
    const it = items.find((i) => i.id === id);
    if (!it) return;
    snap();
    const nid = uid();
    setItems((prev) => [
      ...prev,
      { ...it, id: nid, group: undefined, x: Math.min(0.9, it.x + 0.03), y: Math.min(0.95, it.y + 0.03) },
    ]);
    setSel(nid);
    setDirty(true);
  };

  const toAllPages = (id: string) => {
    const it = items.find((i) => i.id === id);
    if (!it) return;
    const group = it.group ?? uid();
    const has = new Set(items.filter((i) => i.group && i.group === it.group).map((i) => i.pageId));
    const add = pages
      .filter((p) => p.id !== it.pageId && !has.has(p.id))
      .map((p) => ({ ...it, id: uid(), pageId: p.id, group }));
    if (!add.length) return onToast('Ya está en todas las páginas');
    snap();
    setItems((prev) => [...prev.map((i) => (i.id === id ? { ...i, group } : i)), ...add]);
    setDirty(true);
    onToast(`Añadido en ${add.length} página${add.length === 1 ? '' : 's'} más`, {
      label: 'Deshacer',
      run: () => undo(),
    });
  };

  // Drag & resize listeners
  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const d = dragRef.current;
      if (!d) return;
      e.preventDefault();
      const dx = (e.clientX - d.sx) / d.rect.width;
      const dy = (e.clientY - d.sy) / d.rect.height;
      if (!d.moved && Math.abs(e.clientX - d.sx) + Math.abs(e.clientY - d.sy) > 3) {
        d.moved = true;
        snap();
      }
      if (!d.moved) return;
      if (d.mode === 'move') {
        patchItem(d.id, {
          x: clamp(d.orig.x + dx, -0.05, 0.99),
          y: clamp(d.orig.y + dy, -0.02, 0.99),
        });
      } else if (d.orig.type === 'img') {
        patchItem(d.id, { w: clamp((d.orig.w ?? 0.25) + dx, 0.025, 1) });
      } else {
        patchItem(d.id, { size: clamp((d.orig.size ?? 11) + dx * d.rect.width * 0.09, 5, 80) });
      }
    };
    const onUp = () => {
      dragRef.current = null;
    };
    window.addEventListener('pointermove', onMove, { passive: false });
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  });

  // Keyboard shortcuts (Ctrl+Z, Ctrl+Shift+Z, C/X/V/D, Arrows, Del, Esc, Enter)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (sheet) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      const mod = e.ctrlKey || e.metaKey;
      const k = e.key.toLowerCase();
      if (mod && k === 'z' && e.shiftKey) {
        e.preventDefault();
        return redo();
      }
      if (mod && k === 'y') {
        e.preventDefault();
        return redo();
      }
      if (mod && k === 'z') {
        e.preventDefault();
        return undo();
      }
      if (mod && k === 'c' && sel) {
        const it = items.find((i) => i.id === sel);
        if (it) {
          e.preventDefault();
          clipRef.current = { item: { ...it }, pasteN: 0 };
          onToast('Copiado');
        }
        return;
      }
      if (mod && k === 'x' && sel) {
        const it = items.find((i) => i.id === sel);
        if (it) {
          e.preventDefault();
          clipRef.current = { item: { ...it }, pasteN: 0 };
          delItem(sel);
        }
        return;
      }
      if (mod && k === 'v' && clipRef.current) {
        e.preventDefault();
        clipRef.current.pasteN += 1;
        const c = clipRef.current.item;
        const o = 0.02 * clipRef.current.pasteN;
        const curSel = items.find((i) => i.id === sel);
        const pageId = curSel?.pageId ?? pages[0]?.id ?? c.pageId;
        const nid = uid();
        snap();
        setItems((prev) => [
          ...prev,
          { ...c, id: nid, pageId, group: undefined, x: Math.min(0.95, c.x + o), y: Math.min(0.97, c.y + o) },
        ]);
        setSel(nid);
        setDirty(true);
        return;
      }
      if (mod && k === 'd' && sel) {
        e.preventDefault();
        return dupItem(sel);
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && sel) {
        e.preventDefault();
        return delItem(sel);
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        setSel(null);
        setTool(null);
        return;
      }
      if (e.key === 'Enter' && sel) {
        const it = items.find((i) => i.id === sel);
        if (it?.type === 'text') {
          e.preventDefault();
          setTxtDraft({ id: it.id, value: it.text ?? '' });
          setSheet('text');
        }
        return;
      }
      const step = e.shiftKey ? 0.01 : 0.002;
      const map: Record<string, [number, number]> = {
        ArrowLeft: [-step, 0],
        ArrowRight: [step, 0],
        ArrowUp: [0, -step],
        ArrowDown: [0, step],
      };
      const delta = map[e.key];
      if (delta && sel) {
        const it = items.find((i) => i.id === sel);
        if (it) {
          e.preventDefault();
          snap(true);
          patchItem(it.id, { x: clamp(it.x + delta[0], -0.05, 0.99), y: clamp(it.y + delta[1], -0.02, 0.99) });
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const placeOnPage = (page: EditorPage, fx: number, fy: number) => {
    if (!tool) return;
    const id = uid();
    const pr = page.w / page.h;
    const created: EditorOverlayItem[] = [];
    if (tool.type === 'img') {
      const w = tool.sub === 'check' ? 0.04 : tool.sub === 'stamp' ? 0.24 : 0.3;
      const ratio = tool.ratio ?? 1;
      const hf = (w / ratio) * pr;
      const main: EditorOverlayItem = {
        id,
        pageId: page.id,
        type: 'img',
        sub: tool.sub,
        src: tool.src,
        ratio,
        mark: tool.mark,
        w,
        x: clamp(fx - w / 2, 0, 1 - w),
        y: clamp(fy - hf / 2, 0, 1 - hf),
      };
      created.push(main);
      if (tool.caption) {
        created.push({
          id: uid(),
          pageId: page.id,
          type: 'text',
          sub: 'text',
          text: tool.caption,
          size: 7.5,
          color: '#444444',
          x: main.x,
          y: Math.min(0.98, main.y + hf + 0.004),
        });
      }
    } else {
      const size = 11;
      created.push({
        id,
        pageId: page.id,
        type: 'text',
        sub: tool.sub,
        text: tool.text ?? '',
        size,
        color: '#111111',
        x: clamp(fx - 0.01, 0, 0.95),
        y: clamp(fy - (size * 0.6) / page.h, 0, 0.98),
      });
    }
    snap();
    setItems((prev) => [...prev, ...created]);
    setSel(id);
    setTool(null);
    setDirty(true);
    if (tool.type === 'text' && !tool.text) {
      setTxtDraft({ id, value: '', isNew: true });
      setSheet('text');
    }
  };

  const composeBytes = async () => {
    return pdfEngine.compose(
      pages.map((p) => ({ srcId: p.srcId, bytes: srcMapRef.current[p.srcId]!, index: p.index })),
      pages.map((p) => items.filter((i) => i.pageId === p.id)),
      { title: name },
    );
  };

  const applyAcroForm = async () => {
    const srcId = primarySrcIdRef.current;
    const origBytes = srcMapRef.current[srcId];
    if (!origBytes) return;
    onBusy('Aplicando campos del formulario…');
    try {
      const filled = await pdfEngine.fillAndFlattenAcroForm(origBytes, acroValues);
      srcMapRef.current[srcId] = filled;
      const rendered = await pdfEngine.render(filled);
      snap();
      setPages((prev) =>
        prev.map((p) => {
          if (p.srcId !== srcId) return p;
          const match = rendered[p.index];
          return match ? { ...p, img: match.img, w: match.w, h: match.h } : p;
        }),
      );
      setAcroFields([]);
      setDirty(true);
      setSheet(null);
      onToast('Campos del formulario aplicados');
    } catch {
      onToast('No se pudieron aplicar los campos');
    } finally {
      onBusy(null);
    }
  };

  const mergeFiles = async (fileList: FileList | null) => {
    const files = [...(fileList ?? [])];
    if (!files.length) return;
    onBusy('Añadiendo páginas…');
    try {
      const imgs = files.filter((f) => /^image\//.test(f.type));
      const pdfs = files.filter((f) => /pdf$/i.test(f.type) || /\.pdf$/i.test(f.name));
      const added: EditorPage[] = [];
      for (const f of pdfs) {
        const b = new Uint8Array(await f.arrayBuffer());
        const sid = uid();
        srcMapRef.current[sid] = b;
        (await pdfEngine.render(b)).forEach((p) =>
          added.push({ id: uid(), srcId: sid, index: p.index, img: p.img, w: p.w, h: p.h }),
        );
      }
      if (imgs.length) {
        const list: Array<{ dataUrl: string; w: number; h: number }> = [];
        for (const f of imgs) {
          const c = await scannerClient.load(f, 2400);
          list.push({ dataUrl: c.toDataURL('image/jpeg', 0.9), w: c.width, h: c.height });
        }
        const b = await pdfEngine.fromImages(list);
        const sid = uid();
        srcMapRef.current[sid] = b;
        (await pdfEngine.render(b)).forEach((p) =>
          added.push({ id: uid(), srcId: sid, index: p.index, img: p.img, w: p.w, h: p.h }),
        );
      }
      snap();
      setPages((prev) => [...prev, ...added]);
      setDirty(true);
      onToast(`${added.length} página${added.length === 1 ? '' : 's'} añadida${added.length === 1 ? '' : 's'}`);
    } catch {
      onToast('No se pudieron añadir las páginas');
    } finally {
      onBusy(null);
    }
  };

  const openExport = () => {
    const signed = items.some((i) => i.sub === 'sig' || i.sub === 'stamp');
    const suggested =
      signed && origin === 'imported' && !/firmad/i.test(name) ? `${name} (firmado)` : name;
    setSel(null);
    setTool(null);
    setExportCfg({ name: suggested, protect: false, pw: '', showPw: false });
    setSheet('export');
  };

  const doExport = async () => {
    if (exportCfg.protect && exportCfg.pw.length < 4) {
      return onToast('La contraseña debe tener al menos 4 caracteres');
    }
    onBusy(exportCfg.protect ? 'Cifrando documento…' : 'Creando PDF…');
    try {
      let bytes = await composeBytes();
      if (exportCfg.protect) bytes = await pdfEngine.protect(bytes, exportCfg.pw);
      const signed = items.some((i) => i.sub === 'sig' || i.sub === 'stamp');
      const kind = signed ? 'signed' : origin;
      const thumb = pages[0] ? await makeThumb(pages[0].img) : '';
      await onExported({
        bytes,
        name: exportCfg.name.trim() || name,
        pages: pages.length,
        kind,
        protectedPdf: exportCfg.protect,
        thumb,
      });
    } catch {
      onToast('No se pudo crear el PDF');
    } finally {
      onBusy(null);
    }
  };

  const openRequest = () => {
    reqBytesRef.current = null;
    setReqReady(false);
    setSheet('request');
    void composeBytes()
      .then((b) => {
        reqBytesRef.current = b;
        setReqReady(true);
      })
      .catch(() => {});
  };

  const sendForSign = async () => {
    if (!reqBytesRef.current) return;
    const r = await sharePdf(
      reqBytesRef.current,
      safePdfFileName(name),
      `Hola, ¿puedes firmar «${name}»? Ábrelo con Scanholu, firma y devuélvemelo.`,
    );
    setSheet(null);
    if (r === 'downloaded') onToast('PDF descargado · envíalo para que lo firmen');
  };

  const acceptInPerson = () => {
    if (!ipPadRef.current || ipPadRef.current.isEmpty()) return onToast('Falta la firma');
    const png = ipPadRef.current.toPNG();
    if (!png) return onToast('No se pudo capturar la firma');
    const nm = ipName.trim();
    const caption = ipCaption ? `${nm || 'Firmante'} · ${fmtDate(new Date(), settings.dateFmt)}` : null;
    setTool({
      type: 'img',
      sub: 'sig',
      src: png.dataUrl,
      ratio: png.ratio,
      caption,
      label: nm ? `la firma de ${nm}` : 'la firma',
    });
    setSheet(null);
  };

  const useSig = (sig: SignatureRecord) => {
    setTool({
      type: 'img',
      sub: sig.kind === 'sello' ? 'stamp' : 'sig',
      src: sig.dataUrl,
      ratio: sig.ratio,
      label: sig.kind === 'sello' ? 'el sello' : 'la firma',
    });
    setSel(null);
    setSheet(null);
  };

  const canUndo = histRev >= 0 && histRef.current.canUndo();
  const canRedo = histRev >= 0 && histRef.current.canRedo();
  const quickFills = [settings.name, settings.dni && `DNI ${settings.dni}`, settings.city, settings.company].filter(
    Boolean,
  ) as string[];

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 30, background: 'var(--desk)', display: 'flex', flexDirection: 'column' }}>
      <input
        ref={mergeInRef}
        type="file"
        accept="application/pdf,image/*"
        multiple
        style={{ display: 'none' }}
        onChange={(e) => {
          void mergeFiles(e.target.files);
          e.target.value = '';
        }}
      />

      {/* Top Bar with tactile Undo & Redo */}
      <header
        style={{
          flex: 'none',
          display: 'flex',
          alignItems: 'center',
          gap: 6,
          padding: 'calc(env(safe-area-inset-top) + 10px) 12px 10px',
          background: 'color-mix(in oklch, var(--bg) 92%, transparent)',
          backdropFilter: 'blur(16px)',
          WebkitBackdropFilter: 'blur(16px)',
          borderBottom: '1px solid var(--line)',
        }}
      >
        <button
          type="button"
          onClick={() => (dirty ? setSheet('leave') : onClose())}
          aria-label="Volver"
          style={{ width: 42, height: 42, borderRadius: 14, border: 0, background: 'transparent', cursor: 'pointer', display: 'grid', placeItems: 'center', flex: 'none' }}
        >
          <span className="ms" style={{ fontSize: 24 }}>
            arrow_back
          </span>
        </button>

        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            aria-label="Nombre del documento"
            style={{ border: 0, background: 'transparent', fontSize: 15, fontWeight: 600, minWidth: 0, padding: 0 }}
          />
          <span style={{ fontSize: 12, color: 'var(--ink3)' }}>{pages.length} pág.</span>
        </div>

        {/* Tactile Undo / Redo buttons (approved mobile v1 enhancement) */}
        <div style={{ display: 'flex', gap: 2, flex: 'none' }}>
          <button
            type="button"
            disabled={!canUndo}
            onClick={undo}
            aria-label="Deshacer"
            title="Deshacer (Ctrl+Z)"
            style={{
              width: 38,
              height: 38,
              borderRadius: 12,
              border: 0,
              background: 'transparent',
              color: 'var(--ink)',
              opacity: canUndo ? 1 : 0.3,
              cursor: canUndo ? 'pointer' : 'default',
              display: 'grid',
              placeItems: 'center',
            }}
          >
            <span className="ms" style={{ fontSize: 21 }}>
              undo
            </span>
          </button>
          <button
            type="button"
            disabled={!canRedo}
            onClick={redo}
            aria-label="Rehacer"
            title="Rehacer (Ctrl+Shift+Z)"
            style={{
              width: 38,
              height: 38,
              borderRadius: 12,
              border: 0,
              background: 'transparent',
              color: 'var(--ink)',
              opacity: canRedo ? 1 : 0.3,
              cursor: canRedo ? 'pointer' : 'default',
              display: 'grid',
              placeItems: 'center',
            }}
          >
            <span className="ms" style={{ fontSize: 21 }}>
              redo
            </span>
          </button>
        </div>

        <button
          type="button"
          onClick={openExport}
          className="tap-cta"
          style={{
            height: 42,
            padding: '0 16px',
            borderRadius: 14,
            border: 0,
            background: 'var(--ac)',
            color: 'var(--acInk)',
            cursor: 'pointer',
            fontSize: 14.5,
            fontWeight: 600,
            display: 'flex',
            alignItems: 'center',
            gap: 5,
            flex: 'none',
          }}
        >
          Terminar
          <span className="ms" style={{ fontSize: 19 }}>
            check
          </span>
        </button>
      </header>

      {/* AcroForm non-intrusive banner if PDF has fillable form fields */}
      {acroFields.length > 0 && (
        <div
          style={{
            flex: 'none',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '8px 12px 0',
          }}
        >
          <button
            type="button"
            onClick={() => setSheet('acro')}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              height: 36,
              padding: '0 14px',
              borderRadius: 99,
              border: '1px solid var(--line)',
              background: 'var(--acSoft)',
              color: 'var(--ac)',
              cursor: 'pointer',
              fontSize: 13,
              fontWeight: 600,
            }}
          >
            <span className="ms" style={{ fontSize: 18 }}>
              fact_check
            </span>
            Rellenar formulario del PDF ({acroFields.length} campos)
          </button>
        </div>
      )}

      {/* Pages canvas */}
      <div style={{ flex: 1, overflow: 'auto', WebkitOverflowScrolling: 'touch', padding: '18px 16px 140px' }}>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 22, margin: '0 auto' }}>
          {pages.map((p, pi) => (
            <div key={p.id} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
              <div
                data-page="1"
                onClick={(e) => {
                  if ((e.target as HTMLElement).closest('[data-item]')) return;
                  if (!tool) {
                    if (sel) setSel(null);
                    return;
                  }
                  const r = e.currentTarget.getBoundingClientRect();
                  placeOnPage(p, (e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height);
                }}
                style={{
                  position: 'relative',
                  width: edW,
                  maxWidth: '100%',
                  aspectRatio: `${p.w} / ${p.h}`,
                  background: '#fff',
                  boxShadow: '0 1px 2px rgba(0,0,0,.08), 0 10px 30px rgba(0,0,0,.1)',
                  cursor: tool ? 'crosshair' : 'default',
                  userSelect: 'none',
                }}
              >
                <img src={p.img} alt="" draggable={false} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', display: 'block', pointerEvents: 'none' }} />
                {items
                  .filter((it) => it.pageId === p.id)
                  .map((it) => {
                    const isSel = sel === it.id;
                    const isImg = it.type === 'img';
                    const grouped = Boolean(it.group && items.some((o) => o.group === it.group && o.id !== it.id));
                    const actions = isImg
                      ? [
                          ...(it.sub === 'check'
                            ? [
                                {
                                  icon: 'swap_horiz',
                                  title: 'Cambiar ✓ / ✗',
                                  run: () => {
                                    const nextM = it.mark === 'cross' ? 'check' : 'cross';
                                    const mk = marks[nextM];
                                    snap();
                                    patchItem(it.id, { mark: nextM, src: mk.dataUrl, ratio: mk.ratio });
                                  },
                                },
                              ]
                            : []),
                          { icon: 'content_copy', title: 'Duplicar', run: () => dupItem(it.id) },
                          ...(pages.length > 1
                            ? [{ icon: 'library_add', title: 'Copiar en todas', run: () => toAllPages(it.id) }]
                            : []),
                          { icon: 'delete', title: 'Eliminar', run: () => delItem(it.id) },
                          ...(grouped
                            ? [{ icon: 'delete_sweep', title: 'Eliminar en todas', run: () => delGroup(it.id) }]
                            : []),
                        ]
                      : [
                          {
                            icon: 'edit',
                            title: 'Editar texto',
                            run: () => {
                              setTxtDraft({ id: it.id, value: it.text ?? '' });
                              setSheet('text');
                            },
                          },
                          {
                            icon: 'text_decrease',
                            title: 'Más pequeño',
                            run: () => {
                              snap(true);
                              patchItem(it.id, { size: Math.max(5, (it.size ?? 11) - 1) });
                            },
                          },
                          {
                            icon: 'text_increase',
                            title: 'Más grande',
                            run: () => {
                              snap(true);
                              patchItem(it.id, { size: Math.min(80, (it.size ?? 11) + 1) });
                            },
                          },
                          {
                            icon: 'palette',
                            title: 'Color',
                            run: () => {
                              snap();
                              const idx = TEXT_COLORS.indexOf((it.color as (typeof TEXT_COLORS)[number]) ?? TEXT_COLORS[0]);
                              patchItem(it.id, { color: TEXT_COLORS[(idx + 1) % TEXT_COLORS.length] });
                            },
                          },
                          ...(pages.length > 1
                            ? [{ icon: 'library_add', title: 'Copiar en todas', run: () => toAllPages(it.id) }]
                            : []),
                          { icon: 'delete', title: 'Eliminar', run: () => delItem(it.id) },
                        ];

                    return (
                      <div
                        key={it.id}
                        data-item="1"
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          try {
                            (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
                          } catch {
                            // ignore
                          }
                          const pageEl = (e.currentTarget as HTMLElement).closest('[data-page]');
                          if (!pageEl) return;
                          dragRef.current = {
                            id: it.id,
                            mode: 'move',
                            sx: e.clientX,
                            sy: e.clientY,
                            orig: { ...it },
                            rect: pageEl.getBoundingClientRect(),
                            moved: false,
                          };
                          if (sel !== it.id) setSel(it.id);
                        }}
                        onDoubleClick={() => {
                          if (!isImg) {
                            setTxtDraft({ id: it.id, value: it.text ?? '' });
                            setSheet('text');
                          }
                        }}
                        style={{
                          position: 'absolute',
                          left: `${it.x * 100}%`,
                          top: `${it.y * 100}%`,
                          width: isImg ? `${(it.w ?? 0.25) * 100}%` : 'auto',
                          outline: isSel
                            ? '2px solid var(--ac)'
                            : isImg
                              ? '0 solid transparent'
                              : '1px dashed rgba(36,70,199,.35)',
                          outlineOffset: 3,
                          borderRadius: 2,
                          touchAction: 'none',
                          cursor: 'move',
                        }}
                      >
                        {isImg ? (
                          <img src={it.src} alt="" draggable={false} style={{ width: '100%', display: 'block', pointerEvents: 'none' }} />
                        ) : (
                          <div
                            style={{
                              fontFamily: 'Helvetica, Arial, sans-serif',
                              fontSize: `${((it.size ?? 11) * edW) / p.w}px`,
                              lineHeight: 1.2,
                              color: it.color ?? '#111111',
                              whiteSpace: 'pre',
                              pointerEvents: 'none',
                            }}
                          >
                            {it.text}
                          </div>
                        )}

                        {isSel && (
                          <>
                            <div
                              style={{
                                position: 'absolute',
                                bottom: '100%',
                                left: '50%',
                                transform: 'translateX(-50%)',
                                marginBottom: 12,
                                display: 'flex',
                                gap: 2,
                                padding: 4,
                                borderRadius: 14,
                                background: '#161615',
                                boxShadow: '0 8px 24px rgba(0,0,0,.25)',
                                zIndex: 5,
                                animation: 'smFade .15s',
                              }}
                            >
                              {actions.map((a) => (
                                <button
                                  key={a.title}
                                  type="button"
                                  onPointerDown={(e) => e.stopPropagation()}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    a.run();
                                  }}
                                  title={a.title}
                                  aria-label={a.title}
                                  style={{
                                    width: 40,
                                    height: 40,
                                    borderRadius: 10,
                                    border: 0,
                                    background: 'transparent',
                                    color: '#F5F4F0',
                                    cursor: 'pointer',
                                    display: 'grid',
                                    placeItems: 'center',
                                  }}
                                >
                                  <span className="ms" style={{ fontSize: 20 }}>
                                    {a.icon}
                                  </span>
                                </button>
                              ))}
                            </div>
                            <div
                              onPointerDown={(e) => {
                                e.stopPropagation();
                                try {
                                  (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
                                } catch {
                                  // ignore
                                }
                                const pageEl = (e.currentTarget as HTMLElement).closest('[data-page]');
                                if (!pageEl) return;
                                dragRef.current = {
                                  id: it.id,
                                  mode: 'resize',
                                  sx: e.clientX,
                                  sy: e.clientY,
                                  orig: { ...it },
                                  rect: pageEl.getBoundingClientRect(),
                                  moved: false,
                                };
                              }}
                              style={{
                                position: 'absolute',
                                right: -16,
                                bottom: -16,
                                width: 32,
                                height: 32,
                                display: 'grid',
                                placeItems: 'center',
                                touchAction: 'none',
                                cursor: 'nwse-resize',
                              }}
                            >
                              <div
                                style={{
                                  width: 16,
                                  height: 16,
                                  borderRadius: '50%',
                                  background: 'var(--ac)',
                                  border: '2.5px solid #fff',
                                  boxShadow: '0 1px 4px rgba(0,0,0,.3)',
                                }}
                              />
                            </div>
                          </>
                        )}
                      </div>
                    );
                  })}
              </div>
              <div style={{ fontSize: 11.5, color: 'var(--ink3)', fontVariantNumeric: 'tabular-nums' }}>
                {pi + 1} / {pages.length}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Bottom floating toolbar */}
      <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10, padding: '0 12px calc(env(safe-area-inset-bottom) + 12px)', pointerEvents: 'none' }}>
        {tool && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, height: 42, padding: '0 6px 0 16px', borderRadius: 99, background: 'var(--ac)', color: 'var(--acInk)', fontSize: 13.5, fontWeight: 500, boxShadow: '0 8px 20px rgba(0,0,0,.2)', pointerEvents: 'auto', animation: 'smRise .25s' }}>
            Toca la página para colocar {tool.label}
            <button type="button" onClick={() => setTool(null)} style={{ height: 30, padding: '0 12px', borderRadius: 99, border: 0, background: 'rgba(255,255,255,.2)', color: 'inherit', cursor: 'pointer', fontSize: 12.5, fontWeight: 600 }}>
              Cancelar
            </button>
          </div>
        )}
        {!items.length && !tool && (
          <div style={{ padding: '9px 14px', borderRadius: 12, background: 'var(--sf)', color: 'var(--ink2)', fontSize: 13, boxShadow: 'var(--shadow)', border: '1px solid var(--line)' }}>
            Elige una herramienta y toca donde quieras colocarla
          </div>
        )}
        <div style={{ width: '100%', maxWidth: 560, display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', padding: 6, borderRadius: 22, background: 'color-mix(in oklch, var(--sf) 92%, transparent)', backdropFilter: 'blur(18px)', WebkitBackdropFilter: 'blur(18px)', boxShadow: '0 0 0 1px var(--line), 0 10px 30px rgba(0,0,0,.14)', pointerEvents: 'auto' }}>
          {[
            { icon: 'signature', label: 'Firma', active: tool?.sub === 'sig' || tool?.sub === 'stamp', run: () => setSheet('pickSig') },
            { icon: 'text_fields', label: 'Texto', active: tool?.sub === 'text', run: () => { setSel(null); setTool({ type: 'text', sub: 'text', label: 'el texto' }); } },
            { icon: 'calendar_today', label: 'Fecha', active: tool?.sub === 'date', run: () => { setSel(null); setTool({ type: 'text', sub: 'date', text: fmtDate(new Date(), settings.dateFmt), label: 'la fecha' }); } },
            { icon: 'check_box', label: 'Casilla', active: tool?.sub === 'check', run: () => { setSel(null); setTool({ type: 'img', sub: 'check', mark: 'check', src: marks.check.dataUrl, ratio: marks.check.ratio, label: 'la marca' }); } },
            { icon: 'layers', label: 'Páginas', active: false, run: () => setSheet('pages') },
            { icon: 'person_add', label: 'Pedir firma', active: false, run: openRequest },
          ].map((t) => (
            <button
              key={t.label}
              type="button"
              onClick={t.run}
              className="tap-row"
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 3,
                height: 58,
                borderRadius: 16,
                border: 0,
                background: 'transparent',
                cursor: 'pointer',
                color: t.active ? 'var(--ac)' : 'var(--ink)',
              }}
            >
              <span className="ms" style={{ fontSize: 23 }}>
                {t.icon}
              </span>
              <span style={{ fontSize: 10.5, fontWeight: 550, whiteSpace: 'nowrap' }}>{t.label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Sheet: Pick signature / stamp */}
      <BottomSheet open={sheet === 'pickSig'} onClose={() => setSheet(null)}>
        <div style={{ fontFamily: 'var(--font-serif)', fontSize: 28 }}>Elige firma o sello</div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
          {[...firmas, ...sellos].map((g) => (
            <button
              key={g.id}
              type="button"
              onClick={() => useSig(g)}
              className="tap-card"
              style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: 10, borderRadius: 16, border: '1px solid var(--line)', background: 'var(--sf)', cursor: 'pointer', textAlign: 'left' }}
            >
              <div style={{ height: 70, borderRadius: 10, background: '#FBFAF7', position: 'relative', overflow: 'hidden' }}>
                <img src={g.dataUrl} alt={g.label} style={{ position: 'absolute', left: 8, top: 8, width: 'calc(100% - 16px)', height: 'calc(100% - 16px)', objectFit: 'contain', display: 'block' }} />
              </div>
              <div style={{ fontSize: 13, fontWeight: 550, padding: '0 2px' }}>{g.label}</div>
            </button>
          ))}
          <button
            type="button"
            onClick={() => { setSheet(null); onNewSig('draw', (created) => useSig(created)); }}
            style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 112, borderRadius: 16, border: '1.5px dashed var(--line2)', background: 'transparent', cursor: 'pointer', color: 'var(--ink2)', fontSize: 13, fontWeight: 550 }}
          >
            <span className="ms" style={{ fontSize: 26 }}>draw</span>Nueva firma
          </button>
          <button
            type="button"
            onClick={() => { setSheet(null); onNewSig('stamp', (created) => useSig(created)); }}
            style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 112, borderRadius: 16, border: '1.5px dashed var(--line2)', background: 'transparent', cursor: 'pointer', color: 'var(--ink2)', fontSize: 13, fontWeight: 550 }}
          >
            <span className="ms" style={{ fontSize: 26 }}>approval</span>Nuevo sello
          </button>
        </div>
      </BottomSheet>

      {/* Sheet: AcroForm fillable fields */}
      <BottomSheet open={sheet === 'acro'} onClose={() => setSheet(null)}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          <div style={{ fontFamily: 'var(--font-serif)', fontSize: 28 }}>Campos del PDF</div>
          <div style={{ fontSize: 13, color: 'var(--ink2)' }}>
            Rellena los campos interactivos detectados. Se fijarán de forma limpia sobre el documento.
          </div>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {acroFields.map((f) => (
            <div key={f.name} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              {f.kind === 'checkbox' ? (
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 14px', borderRadius: 14, background: 'var(--sf)', border: '1px solid var(--line)' }}>
                  <span style={{ fontSize: 14, fontWeight: 500 }}>{f.name}</span>
                  <ToggleSwitch
                    compact
                    checked={Boolean(acroValues[f.name])}
                    onToggle={() => setAcroValues((v) => ({ ...v, [f.name]: !v[f.name] }))}
                    ariaLabel={f.name}
                  />
                </div>
              ) : f.kind === 'dropdown' ? (
                <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <span style={{ fontSize: 12.5, color: 'var(--ink2)', padding: '0 4px' }}>{f.name}</span>
                  <select
                    value={String(acroValues[f.name] ?? '')}
                    onChange={(e) => setAcroValues((v) => ({ ...v, [f.name]: e.target.value }))}
                    style={{ height: 46, padding: '0 14px', borderRadius: 14, border: '1px solid var(--line2)', background: 'var(--sf)', fontSize: 15 }}
                  >
                    <option value="">Selecciona…</option>
                    {(f.options ?? []).map((opt) => (
                      <option key={opt} value={opt}>{opt}</option>
                    ))}
                  </select>
                </label>
              ) : (
                <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <span style={{ fontSize: 12.5, color: 'var(--ink2)', padding: '0 4px' }}>{f.name}</span>
                  <input
                    value={String(acroValues[f.name] ?? '')}
                    onChange={(e) => setAcroValues((v) => ({ ...v, [f.name]: e.target.value }))}
                    style={{ height: 46, padding: '0 14px', borderRadius: 14, border: '1px solid var(--line2)', background: 'var(--sf)', fontSize: 15 }}
                  />
                </label>
              )}
            </div>
          ))}
        </div>
        <button
          type="button"
          onClick={() => void applyAcroForm()}
          className="tap-cta"
          style={{ height: 52, borderRadius: 16, border: 0, background: 'var(--ac)', color: 'var(--acInk)', cursor: 'pointer', fontSize: 15.5, fontWeight: 600 }}
        >
          Aplicar campos al PDF
        </button>
      </BottomSheet>

      {/* Sheet: Text edit */}
      <BottomSheet
        open={sheet === 'text' && Boolean(txtDraft)}
        onClose={() => {
          if (txtDraft?.isNew && !txtDraft.value.trim()) delItem(txtDraft.id, true);
          setSheet(null);
          setTxtDraft(null);
        }}
      >
        <div style={{ fontFamily: 'var(--font-serif)', fontSize: 28 }}>
          {txtDraft?.isNew ? 'Añadir texto' : 'Editar texto'}
        </div>
        <textarea
          value={txtDraft?.value ?? ''}
          onChange={(e) => setTxtDraft((d) => (d ? { ...d, value: e.target.value } : null))}
          autoFocus
          rows={3}
          placeholder="Escribe aquí…"
          style={{ width: '100%', padding: '14px 16px', borderRadius: 16, border: '1px solid var(--line2)', background: 'var(--sf)', fontSize: 16, lineHeight: 1.4, resize: 'none' }}
        />
        {quickFills.length > 0 && (
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {quickFills.map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => setTxtDraft((d) => (d ? { ...d, value: d.value ? `${d.value} ${v}` : v } : null))}
                style={{ height: 34, padding: '0 12px', borderRadius: 99, border: '1px solid var(--line2)', background: 'transparent', cursor: 'pointer', fontSize: 13 }}
              >
                {v}
              </button>
            ))}
          </div>
        )}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: 10 }}>
          <button
            type="button"
            onClick={() => {
              if (txtDraft?.isNew && !txtDraft.value.trim()) delItem(txtDraft.id, true);
              setSheet(null);
              setTxtDraft(null);
            }}
            style={{ height: 52, borderRadius: 16, border: 0, background: 'var(--sf2)', cursor: 'pointer', fontSize: 15, fontWeight: 500 }}
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={() => {
              if (!txtDraft) return;
              snap();
              if (!txtDraft.value.trim()) delItem(txtDraft.id, true);
              else patchItem(txtDraft.id, { text: txtDraft.value });
              setSheet(null);
              setTxtDraft(null);
            }}
            style={{ height: 52, borderRadius: 16, border: 0, background: 'var(--ink)', color: 'var(--bg)', cursor: 'pointer', fontSize: 15, fontWeight: 600 }}
          >
            Listo
          </button>
        </div>
      </BottomSheet>

      {/* Sheet: Pages manager */}
      <BottomSheet open={sheet === 'pages'} onClose={() => setSheet(null)}>
        <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between' }}>
          <div style={{ fontFamily: 'var(--font-serif)', fontSize: 28 }}>Páginas</div>
          <div style={{ fontSize: 13, color: 'var(--ink3)' }}>{pages.length} pág.</div>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {pages.map((p, i) => {
            const cnt = items.filter((x) => x.pageId === p.id).length;
            return (
              <div key={p.id} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '8px 8px 8px 10px', borderRadius: 16, background: 'var(--sf)', border: '1px solid var(--line)' }}>
                <div style={{ width: 44, height: 58, borderRadius: 6, overflow: 'hidden', background: '#fff', flex: 'none', boxShadow: '0 0 0 1px var(--line)' }}>
                  <img src={p.img} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: 'top', display: 'block' }} />
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 14.5, fontWeight: 600 }}>Página {i + 1}</div>
                  {cnt > 0 && <div style={{ fontSize: 12, color: 'var(--ac)', marginTop: 2 }}>{cnt} elemento(s)</div>}
                </div>
                <button
                  type="button"
                  disabled={i === 0}
                  onClick={() => {
                    snap();
                    setPages((prev) => {
                      const a = [...prev];
                      [a[i], a[i - 1]] = [a[i - 1]!, a[i]!];
                      return a;
                    });
                    setDirty(true);
                  }}
                  aria-label="Subir"
                  style={{ width: 40, height: 40, borderRadius: 11, border: 0, background: 'var(--sf2)', cursor: 'pointer', display: 'grid', placeItems: 'center', opacity: i === 0 ? 0.3 : 1 }}
                >
                  <span className="ms" style={{ fontSize: 20 }}>arrow_upward</span>
                </button>
                <button
                  type="button"
                  disabled={i === pages.length - 1}
                  onClick={() => {
                    snap();
                    setPages((prev) => {
                      const a = [...prev];
                      [a[i], a[i + 1]] = [a[i + 1]!, a[i]!];
                      return a;
                    });
                    setDirty(true);
                  }}
                  aria-label="Bajar"
                  style={{ width: 40, height: 40, borderRadius: 11, border: 0, background: 'var(--sf2)', cursor: 'pointer', display: 'grid', placeItems: 'center', opacity: i === pages.length - 1 ? 0.3 : 1 }}
                >
                  <span className="ms" style={{ fontSize: 20 }}>arrow_downward</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (pages.length < 2) return onToast('El documento necesita al menos una página');
                    snap();
                    setPages((prev) => prev.filter((x) => x.id !== p.id));
                    setItems((prev) => prev.filter((x) => x.pageId !== p.id));
                    setDirty(true);
                  }}
                  aria-label="Eliminar página"
                  style={{ width: 40, height: 40, borderRadius: 11, border: 0, background: 'transparent', color: 'var(--bad)', cursor: 'pointer', display: 'grid', placeItems: 'center' }}
                >
                  <span className="ms" style={{ fontSize: 20 }}>delete</span>
                </button>
              </div>
            );
          })}
        </div>
        <button
          type="button"
          onClick={() => mergeInRef.current?.click()}
          style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, height: 52, borderRadius: 16, border: '1.5px dashed var(--line2)', background: 'transparent', cursor: 'pointer', fontSize: 15, fontWeight: 550 }}
        >
          <span className="ms" style={{ fontSize: 21 }}>note_stack_add</span>
          Unir otro PDF o imágenes
        </button>
      </BottomSheet>

      {/* Sheet: Export PDF */}
      <BottomSheet open={sheet === 'export'} onClose={() => setSheet(null)}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          <div style={{ fontFamily: 'var(--font-serif)', fontSize: 28 }}>Guardar PDF</div>
          <div style={{ fontSize: 13, color: 'var(--ink3)' }}>
            {pages.length} página{pages.length === 1 ? '' : 's'} · {items.length} elemento{items.length === 1 ? '' : 's'} añadido{items.length === 1 ? '' : 's'}
          </div>
        </div>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <span style={{ fontSize: 13, color: 'var(--ink2)', padding: '0 4px' }}>Nombre del archivo</span>
          <input
            value={exportCfg.name}
            onChange={(e) => setExportCfg((c) => ({ ...c, name: e.target.value }))}
            style={{ height: 52, padding: '0 16px', borderRadius: 15, border: '1px solid var(--line2)', background: 'var(--sf)', fontSize: 16 }}
          />
        </label>
        <div style={{ display: 'flex', flexDirection: 'column', background: 'var(--sf)', border: '1px solid var(--line)', borderRadius: 16, overflow: 'hidden' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '14px 16px' }}>
            <span className="ms" style={{ fontSize: 22, color: 'var(--ink2)' }}>encrypted</span>
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: 15 }}>Proteger con contraseña</div>
              <div style={{ fontSize: 12.5, color: 'var(--ink3)', marginTop: 2 }}>Se pedirá para abrir el PDF</div>
            </div>
            <ToggleSwitch
              checked={exportCfg.protect}
              onToggle={() => setExportCfg((c) => ({ ...c, protect: !c.protect }))}
              ariaLabel="Proteger con contraseña"
            />
          </div>
          {exportCfg.protect && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '0 8px 0 16px', borderTop: '1px solid var(--line)', height: 54 }}>
              <input
                type={exportCfg.showPw ? 'text' : 'password'}
                value={exportCfg.pw}
                onChange={(e) => setExportCfg((c) => ({ ...c, pw: e.target.value }))}
                placeholder="Contraseña (mín. 4)"
                autoComplete="new-password"
                style={{ flex: 1, minWidth: 0, border: 0, background: 'transparent', fontSize: 15 }}
              />
              <button type="button" onClick={() => setExportCfg((c) => ({ ...c, showPw: !c.showPw }))} aria-label="Mostrar" style={{ width: 40, height: 40, borderRadius: 10, border: 0, background: 'transparent', cursor: 'pointer', color: 'var(--ink3)', display: 'grid', placeItems: 'center' }}>
                <span className="ms" style={{ fontSize: 20 }}>{exportCfg.showPw ? 'visibility_off' : 'visibility'}</span>
              </button>
            </div>
          )}
        </div>
        <button
          type="button"
          onClick={() => void doExport()}
          className="tap-cta"
          style={{ height: 56, borderRadius: 17, border: 0, background: 'var(--ac)', color: 'var(--acInk)', cursor: 'pointer', fontSize: 16, fontWeight: 600, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}
        >
          <span className="ms" style={{ fontSize: 21 }}>picture_as_pdf</span>
          Crear PDF
        </button>
      </BottomSheet>

      {/* Sheet: Request signature */}
      <BottomSheet open={sheet === 'request'} onClose={() => setSheet(null)}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <div style={{ fontFamily: 'var(--font-serif)', fontSize: 28 }}>Pedir firma</div>
          <div style={{ fontSize: 13.5, color: 'var(--ink2)', lineHeight: 1.45 }}>
            ¿La otra persona está contigo o a distancia?
          </div>
        </div>
        <button
          type="button"
          onClick={() => { setIpName(''); setIpCaption(true); setSheet('inperson'); }}
          style={{ display: 'flex', alignItems: 'center', gap: 14, padding: 16, borderRadius: 18, border: 0, background: 'var(--sf)', cursor: 'pointer', textAlign: 'left' }}
        >
          <div style={{ width: 46, height: 46, borderRadius: 14, background: 'var(--acSoft)', color: 'var(--ac)', display: 'grid', placeItems: 'center', flex: 'none' }}>
            <span className="ms" style={{ fontSize: 24 }}>front_hand</span>
          </div>
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 15.5, fontWeight: 600 }}>Firmar aquí, en persona</div>
            <div style={{ fontSize: 13, color: 'var(--ink2)', marginTop: 2 }}>Pásale el móvil. Su firma se añade con nombre y fecha.</div>
          </div>
        </button>
        <button
          type="button"
          disabled={!reqReady}
          onClick={() => void sendForSign()}
          style={{ display: 'flex', alignItems: 'center', gap: 14, padding: 16, borderRadius: 18, border: 0, background: 'var(--sf)', cursor: 'pointer', textAlign: 'left', opacity: reqReady ? 1 : 0.5 }}
        >
          <div style={{ width: 46, height: 46, borderRadius: 14, background: 'var(--sf2)', display: 'grid', placeItems: 'center', flex: 'none' }}>
            <span className="ms" style={{ fontSize: 24 }}>send</span>
          </div>
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 15.5, fontWeight: 600 }}>Enviar para firmar</div>
            <div style={{ fontSize: 13, color: 'var(--ink2)', marginTop: 2 }}>Envía el PDF actual por WhatsApp o email con instrucciones.</div>
          </div>
        </button>
      </BottomSheet>

      {/* Sheet: In-person signer */}
      <BottomSheet open={sheet === 'inperson'} onClose={() => setSheet(null)} maxHeight="94dvh">
        <div style={{ fontFamily: 'var(--font-serif)', fontSize: 28 }}>Firma del otro firmante</div>
        <input
          value={ipName}
          onChange={(e) => setIpName(e.target.value)}
          placeholder="Nombre del firmante"
          style={{ height: 52, padding: '0 16px', borderRadius: 15, border: '1px solid var(--line2)', background: 'var(--sf)', fontSize: 16 }}
        />
        <div style={{ position: 'relative', height: 220, borderRadius: 20, background: '#FBFAF7', border: '1px solid var(--line)', overflow: 'hidden' }}>
          <canvas ref={ipCanvasRef} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', display: 'block', cursor: 'crosshair' }} />
          <div style={{ position: 'absolute', left: 28, right: 28, bottom: 52, height: 1, background: 'rgba(22,22,21,.15)', pointerEvents: 'none' }} />
          <button type="button" onClick={() => ipPadRef.current?.clear()} aria-label="Borrar" style={{ position: 'absolute', right: 8, top: 8, width: 38, height: 38, borderRadius: 11, border: 0, background: 'rgba(22,22,21,.06)', color: '#161615', cursor: 'pointer', display: 'grid', placeItems: 'center' }}>
            <span className="ms" style={{ fontSize: 20 }}>ink_eraser</span>
          </button>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', height: 48, padding: '0 14px', borderRadius: 14, background: 'var(--sf)', fontSize: 14 }}>
          <span>Añadir nombre y fecha bajo la firma</span>
          <ToggleSwitch compact checked={ipCaption} onToggle={() => setIpCaption((v) => !v)} ariaLabel="Añadir nombre y fecha" />
        </div>
        <button type="button" onClick={acceptInPerson} style={{ height: 54, borderRadius: 16, border: 0, background: 'var(--ink)', color: 'var(--bg)', cursor: 'pointer', fontSize: 16, fontWeight: 600 }}>
          Colocar en el documento
        </button>
      </BottomSheet>

      {/* Sheet: Leave without saving */}
      <BottomSheet open={sheet === 'leave'} onClose={() => setSheet(null)}>
        <div style={{ fontFamily: 'var(--font-serif)', fontSize: 28 }}>¿Salir sin guardar?</div>
        <div style={{ fontSize: 14, color: 'var(--ink2)', lineHeight: 1.5 }}>
          Perderás las firmas y cambios que has añadido a este documento.
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
          <button type="button" onClick={() => { setSheet(null); onClose(); }} style={{ height: 52, borderRadius: 16, border: 0, background: 'var(--sf2)', color: 'var(--bad)', cursor: 'pointer', fontSize: 15, fontWeight: 550 }}>
            Descartar
          </button>
          <button type="button" onClick={openExport} style={{ height: 52, borderRadius: 16, border: 0, background: 'var(--ink)', color: 'var(--bg)', cursor: 'pointer', fontSize: 15, fontWeight: 600 }}>
            Guardar PDF
          </button>
        </div>
      </BottomSheet>
    </div>
  );
}
