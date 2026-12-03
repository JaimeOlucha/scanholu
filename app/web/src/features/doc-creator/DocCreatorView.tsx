import { useEffect, useRef, useState } from 'react';
import type { SignatureRecord } from '../../entities/signature/model';
import {
  BLOCK_PALETTE,
  DOCUMENT_TEMPLATES,
  type DocBlock,
  type DocBlockType,
  type DocumentTemplate,
  findBlockPlaceholders,
  interpolateTemplateText,
} from '../../entities/template/model';
import type { UserSettings } from '../../entities/user/model';
import { pdfEngine } from '../../shared/adapters/pdf/pdfEngine';
import { fmtDate, relTime, uid } from '../../shared/lib/format';

export interface CreatorDraft {
  tpl: string;
  blocks: DocBlock[];
  at: number;
}

interface DocCreatorViewProps {
  settings: UserSettings;
  sigs: SignatureRecord[];
  draft: CreatorDraft | null;
  initialResume?: boolean;
  onSaveDraft: (draft: CreatorDraft | null) => void;
  onClose: () => void;
  onGoProfile: () => void;
  onNewSig: (onCreated: (sig: SignatureRecord) => void) => void;
  onBusy: (msg: string | null) => void;
  onToast: (msg: string) => void;
  onBuiltPdf: (bytes: Uint8Array, title: string) => Promise<void>;
}

export function DocCreatorView({
  settings,
  sigs,
  draft,
  initialResume = false,
  onSaveDraft,
  onClose,
  onGoProfile,
  onNewSig,
  onBusy,
  onToast,
  onBuiltPdf,
}: DocCreatorViewProps) {
  const [stage, setStage] = useState<'pick' | 'edit'>(initialResume && draft ? 'edit' : 'pick');
  const [tplName, setTplName] = useState(draft?.tpl ?? 'Documento');
  const [blocks, setBlocks] = useState<DocBlock[]>(draft?.blocks ?? []);
  const [sel, setSel] = useState<string | null>(null);
  const blockElsRef = useRef<Record<string, HTMLTextAreaElement | null>>({});
  const lastHitRef = useRef<{ blockIndex: number; start: number } | null>(null);
  const saveTimerRef = useRef<number | null>(null);

  const firmas = sigs.filter((s) => s.kind === 'firma');
  const defSig = firmas.find((s) => s.isDefault) ?? firmas[0];

  useEffect(() => {
    if (stage !== 'edit') return;
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = window.setTimeout(() => {
      onSaveDraft({ tpl: tplName, blocks, at: Date.now() });
    }, 500);
    return () => {
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    };
  }, [stage, tplName, blocks]);

  const fill = (text: string) =>
    interpolateTemplateText(text, settings, fmtDate(new Date(), 'long'));

  const pickTemplate = (t: DocumentTemplate) => {
    const nextBlocks: DocBlock[] = t.blocks.map((b) => ({
      id: uid(),
      type: b.type,
      text: fill(b.text),
      align: b.align ?? 'left',
      sigId: (b.type === 'sign' || b.type === 'sign2') && defSig ? defSig.id : null,
    }));
    setTplName(t.name);
    setBlocks(nextBlocks);
    setSel(null);
    setStage('edit');
  };

  const updBlock = (id: string, patch: Partial<DocBlock>) => {
    setBlocks((prev) => prev.map((b) => (b.id === id ? { ...b, ...patch } : b)));
  };

  const moveBlock = (id: string, d: number) => {
    setBlocks((prev) => {
      const a = [...prev];
      const i = a.findIndex((b) => b.id === id);
      const j = i + d;
      if (i < 0 || j < 0 || j >= a.length) return prev;
      [a[i], a[j]] = [a[j]!, a[i]!];
      return a;
    });
  };

  const delBlock = (id: string) => {
    setBlocks((prev) => prev.filter((b) => b.id !== id));
    setSel(null);
  };

  const addBlock = (type: DocBlockType) => {
    const textMap: Partial<Record<DocBlockType, string>> = {
      meta: fill('En {ciudad}, a {fecha}'),
      sign: fill('Fdo.: {nombre}'),
      sign2: fill('{nombre}|[nombre]'),
    };
    const b: DocBlock = {
      id: uid(),
      type,
      text: textMap[type] ?? '',
      align: type === 'meta' ? 'right' : 'left',
      sigId: (type === 'sign' || type === 'sign2') && defSig ? defSig.id : null,
    };
    setBlocks((prev) => {
      const a = [...prev];
      const idx = a.findIndex((x) => x.id === sel);
      a.splice(idx < 0 ? a.length : idx + 1, 0, b);
      return a;
    });
    setSel(b.id);
    setTimeout(() => blockElsRef.current[b.id]?.focus(), 60);
  };

  const hits = findBlockPlaceholders(blocks);

  const nextField = () => {
    if (!hits.length) return onToast('No quedan campos por completar');
    const last = lastHitRef.current;
    const hit =
      hits.find((x) => last && (x.blockIndex > last.blockIndex || (x.blockIndex === last.blockIndex && x.start > last.start))) ??
      hits[0]!;
    lastHitRef.current = { blockIndex: hit.blockIndex, start: hit.start };
    const el = blockElsRef.current[hit.blockId];
    if (el) {
      el.focus();
      try {
        el.setSelectionRange(hit.start, hit.end);
      } catch {
        // ignore
      }
    }
  };

  const buildDoc = async () => {
    const sigMap: Record<string, SignatureRecord> = {};
    sigs.forEach((s) => {
      sigMap[s.id] = s;
    });
    const rawTitle = (blocks.find((b) => b.type === 'title' && b.text.trim())?.text || tplName || 'Documento')
      .replace(/\s+/g, ' ')
      .trim();
    const title =
      rawTitle.length > 3 && rawTitle === rawTitle.toUpperCase()
        ? rawTitle.charAt(0) + rawTitle.slice(1).toLowerCase()
        : rawTitle;
    onSaveDraft({ tpl: tplName, blocks, at: Date.now() });
    onBusy('Maquetando documento…');
    try {
      const bytes = await pdfEngine.buildDocument(blocks, { sigs: sigMap, title });
      await onBuiltPdf(bytes, title);
    } catch {
      onToast('No se pudo crear el documento');
    } finally {
      onBusy(null);
    }
  };

  const paperW = Math.min(typeof window !== 'undefined' ? window.innerWidth : 390, 720) - 32;
  const rowsFor = (text: string, fs: number) => {
    const cpl = Math.max(18, Math.floor((paperW - 64) / (fs * 0.5)));
    return Math.max(
      1,
      String(text || '')
        .split('\n')
        .reduce((a, l) => a + Math.max(1, Math.ceil(l.length / cpl)), 0),
    );
  };

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 30, background: 'var(--bg)', display: 'flex', flexDirection: 'column' }}>
      {stage === 'pick' ? (
        <>
          <div style={{ flex: 'none', display: 'flex', alignItems: 'center', gap: 8, padding: 'calc(env(safe-area-inset-top) + 10px) 12px 4px' }}>
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar"
              style={{ width: 44, height: 44, borderRadius: 14, border: 0, background: 'transparent', cursor: 'pointer', display: 'grid', placeItems: 'center' }}
            >
              <span className="ms" style={{ fontSize: 24 }}>
                close
              </span>
            </button>
          </div>
          <div style={{ flex: 1, overflow: 'auto', padding: '6px 20px calc(env(safe-area-inset-bottom) + 28px)' }}>
            <div style={{ maxWidth: 560, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 20 }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <h1 style={{ margin: 0, fontFamily: 'var(--font-serif)', fontWeight: 400, fontSize: 40, letterSpacing: '-0.02em', lineHeight: 1.02 }}>
                  Crear documento
                </h1>
                <div style={{ fontSize: 14, color: 'var(--ink2)', lineHeight: 1.45 }}>
                  Elige una plantilla. Tus datos y la fecha de hoy se rellenan solos; los campos entre [corchetes] son para completar.
                </div>
              </div>

              {!settings.name && (
                <button
                  type="button"
                  onClick={onGoProfile}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 12,
                    padding: '12px 14px',
                    borderRadius: 16,
                    border: 0,
                    background: 'var(--acSoft)',
                    color: 'var(--ink)',
                    cursor: 'pointer',
                    textAlign: 'left',
                  }}
                >
                  <span className="ms" style={{ fontSize: 22, color: 'var(--ac)' }}>
                    badge
                  </span>
                  <div style={{ flex: 1, fontSize: 13.5, lineHeight: 1.4 }}>
                    Añade tu nombre, DNI y ciudad en Ajustes para que se rellenen automáticamente.
                  </div>
                  <span className="ms" style={{ fontSize: 20, color: 'var(--ac)' }}>
                    chevron_right
                  </span>
                </button>
              )}

              {draft && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 12px 12px 16px', borderRadius: 18, border: '1px dashed var(--line2)' }}>
                  <span className="ms" style={{ fontSize: 22, color: 'var(--ink2)' }}>
                    history_edu
                  </span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 14, fontWeight: 600 }}>Borrador guardado</div>
                    <div style={{ fontSize: 12.5, color: 'var(--ink3)' }}>
                      {draft.tpl} · {relTime(draft.at)}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onSaveDraft(null)}
                    style={{ height: 36, padding: '0 10px', borderRadius: 10, border: 0, background: 'transparent', color: 'var(--ink3)', cursor: 'pointer', fontSize: 13 }}
                  >
                    Descartar
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setTplName(draft.tpl);
                      setBlocks(draft.blocks);
                      setStage('edit');
                    }}
                    style={{ height: 36, padding: '0 14px', borderRadius: 10, border: 0, background: 'var(--ink)', color: 'var(--bg)', cursor: 'pointer', fontSize: 13, fontWeight: 600 }}
                  >
                    Continuar
                  </button>
                </div>
              )}

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 12 }}>
                {DOCUMENT_TEMPLATES.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => pickTemplate(t)}
                    className="tap-card"
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'flex-start',
                      gap: 18,
                      padding: 16,
                      borderRadius: 20,
                      border: '1px solid var(--line)',
                      background: 'var(--sf)',
                      cursor: 'pointer',
                      textAlign: 'left',
                      boxShadow: 'var(--shadow)',
                      transition: 'transform .15s',
                    }}
                  >
                    <div style={{ width: 40, height: 40, borderRadius: 12, background: 'var(--sf2)', display: 'grid', placeItems: 'center' }}>
                      <span className="ms" style={{ fontSize: 22 }}>
                        {t.icon}
                      </span>
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                      <div style={{ fontSize: 15, fontWeight: 600 }}>{t.name}</div>
                      <div style={{ fontSize: 12.5, color: 'var(--ink2)', lineHeight: 1.35 }}>{t.desc}</div>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </>
      ) : (
        <>
          <div style={{ flex: 'none', display: 'flex', alignItems: 'center', gap: 8, padding: 'calc(env(safe-area-inset-top) + 10px) 12px 10px', borderBottom: '1px solid var(--line)' }}>
            <button
              type="button"
              onClick={() => setStage('pick')}
              aria-label="Plantillas"
              style={{ width: 44, height: 44, borderRadius: 14, border: 0, background: 'transparent', cursor: 'pointer', display: 'grid', placeItems: 'center' }}
            >
              <span className="ms" style={{ fontSize: 24 }}>
                arrow_back
              </span>
            </button>
            <div style={{ flex: 1, minWidth: 0 }}>
              {hits.length > 0 ? (
                <button
                  type="button"
                  onClick={nextField}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                    height: 34,
                    padding: '0 12px',
                    borderRadius: 99,
                    border: 0,
                    background: 'oklch(0.93 0.06 85)',
                    color: 'oklch(0.38 0.08 70)',
                    cursor: 'pointer',
                    fontSize: 12.5,
                    fontWeight: 600,
                  }}
                >
                  <span className="ms" style={{ fontSize: 17 }}>
                    edit_note
                  </span>
                  {hits.length} campo{hits.length === 1 ? '' : 's'} por completar
                </button>
              ) : (
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5, color: 'var(--ok)', fontWeight: 600 }}>
                  <span className="ms" style={{ fontSize: 17 }}>
                    check_circle
                  </span>
                  Todo completo
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => void buildDoc()}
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
                gap: 6,
              }}
            >
              Crear PDF
              <span className="ms" style={{ fontSize: 19 }}>
                arrow_forward
              </span>
            </button>
          </div>

          <div
            onClick={(e) => {
              if (e.target === e.currentTarget) setSel(null);
            }}
            style={{ flex: 1, overflow: 'auto', background: 'var(--desk)', padding: '18px 16px 150px' }}
          >
            <div
              onClick={(e) => {
                if (e.target === e.currentTarget) setSel(null);
              }}
              style={{
                maxWidth: 720,
                margin: '0 auto',
                background: '#FFFFFF',
                color: '#161615',
                padding: '36px 24px 48px',
                boxShadow: '0 1px 2px rgba(0,0,0,.08), 0 10px 30px rgba(0,0,0,.08)',
                minHeight: '70vh',
                display: 'flex',
                flexDirection: 'column',
                gap: 2,
                colorScheme: 'light',
              }}
            >
              {blocks.map((b) => {
                const isSel = sel === b.id;
                const sig = sigs.find((s) => s.id === b.sigId);
                const [la = '', lb = ''] = b.text.split('|');
                const alignIcon =
                  b.align === 'right'
                    ? 'format_align_right'
                    : b.align === 'center'
                      ? 'format_align_center'
                      : 'format_align_left';

                return (
                  <div
                    key={b.id}
                    onClick={() => sel !== b.id && setSel(b.id)}
                    style={{
                      position: 'relative',
                      borderRadius: 8,
                      padding: '6px 8px',
                      margin: '0 -8px',
                      boxShadow: `inset 0 0 0 1.5px ${isSel ? 'var(--ac)' : 'transparent'}`,
                      transition: 'box-shadow .15s',
                    }}
                  >
                    {b.type === 'title' && (
                      <textarea
                        ref={(el) => {
                          blockElsRef.current[b.id] = el;
                        }}
                        value={b.text}
                        onChange={(e) => updBlock(b.id, { text: e.target.value })}
                        rows={rowsFor(b.text, 20)}
                        placeholder="Título"
                        style={{ width: '100%', border: 0, resize: 'none', background: 'transparent', fontFamily: 'Helvetica, Arial, sans-serif', fontWeight: 700, fontSize: 20, lineHeight: 1.35, textAlign: b.align ?? 'left', color: '#161615', padding: 0, display: 'block' }}
                      />
                    )}
                    {b.type === 'heading' && (
                      <textarea
                        ref={(el) => {
                          blockElsRef.current[b.id] = el;
                        }}
                        value={b.text}
                        onChange={(e) => updBlock(b.id, { text: e.target.value })}
                        rows={rowsFor(b.text, 13.5)}
                        placeholder="Encabezado"
                        style={{ width: '100%', border: 0, resize: 'none', background: 'transparent', fontFamily: 'Helvetica, Arial, sans-serif', fontWeight: 700, fontSize: 13.5, lineHeight: 1.5, textAlign: b.align ?? 'left', color: '#161615', padding: '6px 0 0', display: 'block' }}
                      />
                    )}
                    {(b.type === 'para' || b.type === 'meta') && (
                      <textarea
                        ref={(el) => {
                          blockElsRef.current[b.id] = el;
                        }}
                        value={b.text}
                        onChange={(e) => updBlock(b.id, { text: e.target.value })}
                        rows={rowsFor(b.text, 14.5)}
                        placeholder={b.type === 'meta' ? 'En [ciudad], a [fecha]' : 'Escribe un párrafo…'}
                        style={{ width: '100%', border: 0, resize: 'none', background: 'transparent', fontFamily: 'Helvetica, Arial, sans-serif', fontSize: 14.5, lineHeight: 1.5, textAlign: b.align ?? 'left', color: '#161615', padding: 0, display: 'block' }}
                      />
                    )}
                    {b.type === 'list' && (
                      <div style={{ display: 'flex', gap: 10 }}>
                        <span style={{ fontSize: 14.5, lineHeight: 1.5 }}>•</span>
                        <textarea
                          ref={(el) => {
                            blockElsRef.current[b.id] = el;
                          }}
                          value={b.text}
                          onChange={(e) => updBlock(b.id, { text: e.target.value })}
                          rows={rowsFor(b.text, 14.5)}
                          placeholder="Un punto por línea"
                          style={{ flex: 1, border: 0, resize: 'none', background: 'transparent', fontFamily: 'Helvetica, Arial, sans-serif', fontSize: 14.5, lineHeight: 1.5, color: '#161615', padding: 0, display: 'block' }}
                        />
                      </div>
                    )}
                    {b.type === 'divider' && <div style={{ height: 1, background: '#BDBDBD', margin: '12px 0' }} />}
                    {b.type === 'spacer' && <div style={{ height: 28, border: '1px dashed rgba(0,0,0,.08)', borderRadius: 6 }} />}
                    {b.type === 'sign' && (
                      <div style={{ display: 'flex', justifyContent: b.align === 'right' ? 'flex-end' : b.align === 'center' ? 'center' : 'flex-start', paddingTop: 14 }}>
                        <div style={{ width: 220, display: 'flex', flexDirection: 'column', gap: 4 }}>
                          <div style={{ height: 72, display: 'flex', alignItems: 'flex-end', padding: '0 4px 4px' }}>
                            {sig ? (
                              <img src={sig.dataUrl} alt="" style={{ maxWidth: '100%', maxHeight: 68, display: 'block' }} />
                            ) : (
                              <div style={{ fontSize: 12, color: '#9A9A95', fontStyle: 'italic' }}>Firma pendiente</div>
                            )}
                          </div>
                          <div style={{ height: 1, background: '#B8B8B8' }} />
                          <input value={b.text} onChange={(e) => updBlock(b.id, { text: e.target.value })} placeholder="Fdo.:" style={{ border: 0, background: 'transparent', fontFamily: 'Helvetica, Arial, sans-serif', fontSize: 12, color: '#6B6B6B', padding: 0 }} />
                        </div>
                      </div>
                    )}
                    {b.type === 'sign2' && (
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 28, paddingTop: 14 }}>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 }}>
                          <div style={{ height: 72, display: 'flex', alignItems: 'flex-end', padding: '0 4px 4px' }}>
                            {sig ? <img src={sig.dataUrl} alt="" style={{ maxWidth: '100%', maxHeight: 68, display: 'block' }} /> : <div style={{ fontSize: 12, color: '#9A9A95', fontStyle: 'italic' }}>Firma pendiente</div>}
                          </div>
                          <div style={{ height: 1, background: '#B8B8B8' }} />
                          <input value={la} onChange={(e) => updBlock(b.id, { text: `${e.target.value}|${lb}` })} style={{ border: 0, background: 'transparent', fontFamily: 'Helvetica, Arial, sans-serif', fontSize: 12, color: '#6B6B6B', padding: 0, minWidth: 0 }} />
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 }}>
                          <div style={{ height: 72, display: 'flex', alignItems: 'flex-end', padding: '0 4px 4px' }}>
                            <div style={{ fontSize: 12, color: '#9A9A95', fontStyle: 'italic' }}>Firma en el PDF</div>
                          </div>
                          <div style={{ height: 1, background: '#B8B8B8' }} />
                          <input value={lb} onChange={(e) => updBlock(b.id, { text: `${la}|${e.target.value}` })} style={{ border: 0, background: 'transparent', fontFamily: 'Helvetica, Arial, sans-serif', fontSize: 12, color: '#6B6B6B', padding: 0, minWidth: 0 }} />
                        </div>
                      </div>
                    )}

                    {isSel && (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 10 }}>
                        {(b.type === 'sign' || b.type === 'sign2') && (
                          <div className="no-scrollbar" style={{ display: 'flex', gap: 6, overflowX: 'auto', alignItems: 'center' }}>
                            {firmas.map((f) => (
                              <button
                                key={f.id}
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  updBlock(b.id, { sigId: f.id });
                                }}
                                style={{
                                  flex: 'none',
                                  height: 44,
                                  minWidth: 64,
                                  padding: '0 10px',
                                  borderRadius: 10,
                                  border: `1.5px solid ${b.sigId === f.id ? 'var(--ac)' : 'var(--line)'}`,
                                  background: '#FBFAF7',
                                  cursor: 'pointer',
                                  display: 'grid',
                                  placeItems: 'center',
                                }}
                              >
                                <img src={f.dataUrl} alt="" style={{ maxHeight: 32, maxWidth: 90, display: 'block' }} />
                              </button>
                            ))}
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                updBlock(b.id, { sigId: null });
                              }}
                              style={{
                                flex: 'none',
                                height: 44,
                                padding: '0 10px',
                                borderRadius: 10,
                                border: `1.5px solid ${!b.sigId ? 'var(--ac)' : 'var(--line)'}`,
                                background: '#FBFAF7',
                                cursor: 'pointer',
                                color: '#5C5B56',
                                fontSize: 12,
                              }}
                            >
                              Firmar después
                            </button>
                            {b.type === 'sign' && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onNewSig((created) => updBlock(b.id, { sigId: created.id }));
                                }}
                                style={{
                                  flex: 'none',
                                  height: 44,
                                  padding: '0 12px',
                                  borderRadius: 10,
                                  border: '1.5px dashed #C9C8C2',
                                  background: 'transparent',
                                  cursor: 'pointer',
                                  color: '#5C5B56',
                                  fontSize: 12.5,
                                  display: 'flex',
                                  alignItems: 'center',
                                  gap: 4,
                                }}
                              >
                                <span className="ms" style={{ fontSize: 18 }}>
                                  add
                                </span>
                                Nueva
                              </button>
                            )}
                          </div>
                        )}
                        <div style={{ display: 'flex', gap: 4, justifyContent: 'flex-end' }}>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              const order: Array<'left' | 'center' | 'right'> = ['left', 'center', 'right'];
                              const next = order[(order.indexOf(b.align ?? 'left') + 1) % 3]!;
                              updBlock(b.id, { align: next });
                            }}
                            aria-label="Alinear"
                            style={{ width: 36, height: 36, borderRadius: 10, border: 0, background: '#F0EFEA', color: '#161615', cursor: 'pointer', display: 'grid', placeItems: 'center' }}
                          >
                            <span className="ms" style={{ fontSize: 19 }}>
                              {alignIcon}
                            </span>
                          </button>
                          <button type="button" onClick={(e) => { e.stopPropagation(); moveBlock(b.id, -1); }} aria-label="Subir" style={{ width: 36, height: 36, borderRadius: 10, border: 0, background: '#F0EFEA', color: '#161615', cursor: 'pointer', display: 'grid', placeItems: 'center' }}><span className="ms" style={{ fontSize: 19 }}>arrow_upward</span></button>
                          <button type="button" onClick={(e) => { e.stopPropagation(); moveBlock(b.id, 1); }} aria-label="Bajar" style={{ width: 36, height: 36, borderRadius: 10, border: 0, background: '#F0EFEA', color: '#161615', cursor: 'pointer', display: 'grid', placeItems: 'center' }}><span className="ms" style={{ fontSize: 19 }}>arrow_downward</span></button>
                          <button type="button" onClick={(e) => { e.stopPropagation(); delBlock(b.id); }} aria-label="Eliminar bloque" style={{ width: 36, height: 36, borderRadius: 10, border: 0, background: '#FBEAE8', color: '#B3261E', cursor: 'pointer', display: 'grid', placeItems: 'center' }}><span className="ms" style={{ fontSize: 19 }}>delete</span></button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, padding: '0 12px calc(env(safe-area-inset-bottom) + 12px)', pointerEvents: 'none' }}>
            <div style={{ maxWidth: 720, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 6, padding: '10px 6px 6px', borderRadius: 22, background: 'color-mix(in oklch, var(--sf) 92%, transparent)', backdropFilter: 'blur(18px)', WebkitBackdropFilter: 'blur(18px)', boxShadow: '0 0 0 1px var(--line), 0 10px 30px rgba(0,0,0,.14)', pointerEvents: 'auto' }}>
              <div style={{ fontSize: 11, fontWeight: 600, letterSpacing: '.06em', textTransform: 'uppercase', color: 'var(--ink3)', padding: '0 10px' }}>
                Añadir bloque
              </div>
              <div className="no-scrollbar" style={{ display: 'flex', gap: 4, overflowX: 'auto', padding: '0 4px' }}>
                {BLOCK_PALETTE.map((a) => (
                  <button
                    key={a.type}
                    type="button"
                    onClick={() => addBlock(a.type)}
                    className="tap-row"
                    style={{ flex: 'none', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 3, width: 68, height: 56, borderRadius: 14, border: 0, background: 'transparent', cursor: 'pointer' }}
                  >
                    <span className="ms" style={{ fontSize: 22 }}>
                      {a.icon}
                    </span>
                    <span style={{ fontSize: 10.5, fontWeight: 550, whiteSpace: 'nowrap' }}>{a.label}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
