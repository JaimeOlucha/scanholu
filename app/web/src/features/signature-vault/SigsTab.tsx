import { useEffect, useRef, useState } from 'react';
import {
  SIG_COLORS,
  SIGNATURE_FONTS,
  STAMP_COLORS,
  type SignatureRecord,
  type StampSpec,
} from '../../entities/signature/model';
import type { UserSettings } from '../../entities/user/model';
import { fileToDataUrl } from '../../shared/lib/format';
import {
  SignaturePad,
  type TrimmedPng,
  cleanUploadedSignature,
  renderStamp,
  renderTypedSignature,
} from '../../shared/lib/signatureCanvas';
import { BottomSheet } from '../../widgets/bottom-sheet/BottomSheet';
import { ToggleSwitch } from '../../widgets/toast/Toast';

export function SigsTab({
  sigs,
  onNewSig,
  onSetDefault,
  onDelete,
}: {
  sigs: SignatureRecord[];
  onNewSig: (mode: 'draw' | 'stamp') => void;
  onSetDefault: (sig: SignatureRecord) => void;
  onDelete: (sig: SignatureRecord) => void;
}) {
  const firmas = sigs.filter((s) => s.kind === 'firma');
  const sellos = sigs.filter((s) => s.kind === 'sello');

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 22, animation: 'smRise .35s ease' }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 4, paddingTop: 6 }}>
        <h1
          style={{
            margin: 0,
            fontFamily: 'var(--font-serif)',
            fontWeight: 400,
            fontSize: 40,
            letterSpacing: '-0.02em',
            lineHeight: 1,
          }}
        >
          Firmas y sellos
        </h1>
        <div style={{ fontSize: 13, color: 'var(--ink3)' }}>Solo visibles para tu usuario</div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
        <button
          type="button"
          onClick={() => onNewSig('draw')}
          className="tap-card"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 8,
            height: 50,
            borderRadius: 15,
            border: 0,
            background: 'var(--ink)',
            color: 'var(--bg)',
            cursor: 'pointer',
            fontSize: 14.5,
            fontWeight: 600,
          }}
        >
          <span className="ms" style={{ fontSize: 20 }}>
            draw
          </span>
          Nueva firma
        </button>
        <button
          type="button"
          onClick={() => onNewSig('stamp')}
          className="tap-card"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 8,
            height: 50,
            borderRadius: 15,
            border: '1px solid var(--line2)',
            background: 'var(--sf)',
            cursor: 'pointer',
            fontSize: 14.5,
            fontWeight: 600,
          }}
        >
          <span className="ms" style={{ fontSize: 20 }}>
            approval
          </span>
          Nuevo sello
        </button>
      </div>

      <section style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div
          style={{
            fontSize: 13,
            fontWeight: 600,
            letterSpacing: '.06em',
            textTransform: 'uppercase',
            color: 'var(--ink3)',
          }}
        >
          Firmas
        </div>
        {firmas.length > 0 ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {firmas.map((g) => (
              <div
                key={g.id}
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  borderRadius: 20,
                  background: 'var(--sf)',
                  border: '1px solid var(--line)',
                  overflow: 'hidden',
                  boxShadow: 'var(--shadow)',
                }}
              >
                <div style={{ height: 120, background: '#FBFAF7', position: 'relative', overflow: 'hidden' }}>
                  <img
                    src={g.dataUrl}
                    alt={g.label}
                    style={{
                      position: 'absolute',
                      left: '10%',
                      top: 16,
                      width: '80%',
                      height: 'calc(100% - 32px)',
                      objectFit: 'contain',
                      display: 'block',
                    }}
                  />
                  <div
                    style={{
                      position: 'absolute',
                      left: 24,
                      right: 24,
                      bottom: 26,
                      height: 1,
                      background: 'rgba(22,22,21,.12)',
                    }}
                  />
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 10px 10px 16px' }}>
                  <div style={{ flex: 1, minWidth: 0, fontSize: 14.5, fontWeight: 550 }}>{g.label}</div>
                  {g.isDefault ? (
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 4,
                        height: 28,
                        padding: '0 10px',
                        borderRadius: 99,
                        background: 'var(--acSoft)',
                        color: 'var(--ac)',
                        fontSize: 12,
                        fontWeight: 600,
                      }}
                    >
                      <span className="ms" style={{ fontSize: 15 }}>
                        star
                      </span>
                      Predeterminada
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onSetDefault(g)}
                      style={{
                        height: 32,
                        padding: '0 10px',
                        borderRadius: 10,
                        border: 0,
                        background: 'var(--sf2)',
                        cursor: 'pointer',
                        fontSize: 12.5,
                        fontWeight: 500,
                      }}
                    >
                      Usar por defecto
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onDelete(g)}
                    aria-label="Eliminar firma"
                    style={{
                      width: 36,
                      height: 36,
                      borderRadius: 10,
                      border: 0,
                      background: 'transparent',
                      cursor: 'pointer',
                      color: 'var(--ink3)',
                      display: 'grid',
                      placeItems: 'center',
                    }}
                  >
                    <span className="ms" style={{ fontSize: 20 }}>
                      delete
                    </span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div
            style={{
              padding: 18,
              borderRadius: 18,
              background: 'var(--sf2)',
              color: 'var(--ink2)',
              fontSize: 14,
              lineHeight: 1.5,
            }}
          >
            Aún no tienes firmas. Puedes dibujarla con el dedo, escribirla con una tipografía manuscrita o subir una foto de tu firma en papel.
          </div>
        )}
      </section>

      <section style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div
          style={{
            fontSize: 13,
            fontWeight: 600,
            letterSpacing: '.06em',
            textTransform: 'uppercase',
            color: 'var(--ink3)',
          }}
        >
          Sellos
        </div>
        {sellos.length > 0 ? (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            {sellos.map((g) => (
              <div
                key={g.id}
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  borderRadius: 18,
                  background: 'var(--sf)',
                  border: '1px solid var(--line)',
                  overflow: 'hidden',
                }}
              >
                <div style={{ aspectRatio: '4 / 3', background: '#FBFAF7', position: 'relative', overflow: 'hidden' }}>
                  <img
                    src={g.dataUrl}
                    alt={g.label}
                    style={{
                      position: 'absolute',
                      left: 14,
                      top: 14,
                      width: 'calc(100% - 28px)',
                      height: 'calc(100% - 28px)',
                      objectFit: 'contain',
                      display: 'block',
                    }}
                  />
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 4, padding: '8px 6px 8px 12px' }}>
                  <div
                    style={{
                      flex: 1,
                      minWidth: 0,
                      fontSize: 13,
                      fontWeight: 550,
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {g.label}
                  </div>
                  <button
                    type="button"
                    onClick={() => onDelete(g)}
                    aria-label="Eliminar sello"
                    style={{
                      width: 32,
                      height: 32,
                      borderRadius: 9,
                      border: 0,
                      background: 'transparent',
                      cursor: 'pointer',
                      color: 'var(--ink3)',
                      display: 'grid',
                      placeItems: 'center',
                    }}
                  >
                    <span className="ms" style={{ fontSize: 19 }}>
                      delete
                    </span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div
            style={{
              padding: 18,
              borderRadius: 18,
              background: 'var(--sf2)',
              color: 'var(--ink2)',
              fontSize: 14,
              lineHeight: 1.5,
            }}
          >
            Crea el sello de tu empresa o autónomo con nombre, NIF y ciudad. Rectangular o circular, con acabado de tinta.
          </div>
        )}
      </section>
    </div>
  );
}

export function NewSigSheet({
  open,
  initialMode,
  settings,
  onClose,
  onSave,
  onToast,
}: {
  open: boolean;
  initialMode: 'draw' | 'type' | 'upload' | 'stamp';
  settings: UserSettings;
  onClose: () => void;
  onSave: (kind: 'firma' | 'sello', label: string, png: TrimmedPng) => Promise<void> | void;
  onToast: (msg: string) => void;
}) {
  const [mode, setMode] = useState<'draw' | 'type' | 'upload' | 'stamp'>(initialMode);
  const [color, setColor] = useState<string>(SIG_COLORS[0]);
  const [label, setLabel] = useState('');
  const [typedText, setTypedText] = useState(settings.name || '');
  const [fontId, setFontId] = useState<string>(SIGNATURE_FONTS[0].id);
  const [uploadRaw, setUploadRaw] = useState<string | null>(null);
  const [uploadPng, setUploadPng] = useState<TrimmedPng | null>(null);
  const [removeBg, setRemoveBg] = useState(true);
  const [padEmpty, setPadEmpty] = useState(true);
  const [stamp, setStamp] = useState<StampSpec>({
    name: settings.company || '',
    sub: settings.dni ? `NIF ${settings.dni}` : '',
    extra: settings.city || '',
    shape: 'rect',
    color: STAMP_COLORS[0],
  });
  const [stampPrev, setStampPrev] = useState<TrimmedPng | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const padRef = useRef<SignaturePad | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setMode(initialMode);
      setLabel('');
      setTypedText(settings.name || '');
      setUploadRaw(null);
      setUploadPng(null);
      setPadEmpty(true);
      setStamp({
        name: settings.company || '',
        sub: settings.dni ? `NIF ${settings.dni}` : '',
        extra: settings.city || '',
        shape: 'rect',
        color: STAMP_COLORS[0],
      });
    }
  }, [open, initialMode, settings]);

  useEffect(() => {
    if (!open || mode !== 'draw') {
      padRef.current?.destroy();
      padRef.current = null;
      return;
    }
    const timer = setTimeout(() => {
      if (canvasRef.current) {
        padRef.current = new SignaturePad(canvasRef.current, {
          color,
          onChange: () => setPadEmpty(padRef.current?.isEmpty() ?? true),
        });
      }
    }, 340);
    return () => {
      clearTimeout(timer);
      padRef.current?.destroy();
      padRef.current = null;
    };
  }, [open, mode]);

  useEffect(() => {
    padRef.current?.setColor(color);
  }, [color]);

  useEffect(() => {
    if (!open || mode !== 'stamp') return;
    const t = setTimeout(() => {
      setStampPrev(renderStamp(stamp));
    }, 100);
    return () => clearTimeout(t);
  }, [open, mode, stamp]);

  const handleUpload = async (file?: File) => {
    if (!file) return;
    const raw = await fileToDataUrl(file);
    setUploadRaw(raw);
    setUploadPng(await cleanUploadedSignature(raw, removeBg));
  };

  const handleToggleRemoveBg = async () => {
    const next = !removeBg;
    setRemoveBg(next);
    if (uploadRaw) setUploadPng(await cleanUploadedSignature(uploadRaw, next));
  };

  const submit = async () => {
    let png: TrimmedPng | null = null;
    if (mode === 'draw') {
      if (!padRef.current || padRef.current.isEmpty()) return onToast('Dibuja tu firma primero');
      png = padRef.current.toPNG();
    } else if (mode === 'type') {
      if (!typedText.trim()) return onToast('Escribe tu nombre');
      png = await renderTypedSignature(typedText.trim(), fontId, color);
    } else if (mode === 'upload') {
      if (!uploadPng) return onToast('Sube una imagen');
      png = uploadPng;
    } else {
      png = stampPrev ?? renderStamp(stamp);
    }
    if (!png) return onToast('No se pudo generar la firma');
    const kind = mode === 'stamp' ? 'sello' : 'firma';
    await onSave(kind, label.trim() || (kind === 'sello' ? stamp.name || 'Sello' : ''), png);
    onClose();
  };

  return (
    <BottomSheet open={open} onClose={onClose} zIndex={85} maxHeight="94dvh">
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        style={{ display: 'none' }}
        onChange={(e) => void handleUpload(e.target.files?.[0])}
      />
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ fontFamily: 'var(--font-serif)', fontSize: 28 }}>
          {mode === 'stamp' ? 'Nuevo sello' : 'Nueva firma'}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar"
          style={{
            width: 40,
            height: 40,
            borderRadius: 12,
            border: 0,
            background: 'var(--sf2)',
            cursor: 'pointer',
            display: 'grid',
            placeItems: 'center',
          }}
        >
          <span className="ms" style={{ fontSize: 21 }}>
            close
          </span>
        </button>
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(4, 1fr)',
          padding: 3,
          borderRadius: 14,
          background: 'var(--sf2)',
          gap: 2,
        }}
      >
        {(
          [
            { id: 'draw', label: 'Dibujar', icon: 'draw' },
            { id: 'type', label: 'Escribir', icon: 'keyboard' },
            { id: 'upload', label: 'Imagen', icon: 'image' },
            { id: 'stamp', label: 'Sello', icon: 'approval' },
          ] as const
        ).map((m) => (
          <button
            key={m.id}
            type="button"
            onClick={() => setMode(m.id)}
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 2,
              height: 52,
              justifyContent: 'center',
              borderRadius: 11,
              border: 0,
              background: mode === m.id ? 'var(--sf)' : 'transparent',
              color: mode === m.id ? 'var(--ink)' : 'var(--ink2)',
              boxShadow: mode === m.id ? '0 1px 3px rgba(0,0,0,.12)' : 'none',
              cursor: 'pointer',
              fontSize: 12,
              fontWeight: 550,
            }}
          >
            <span className="ms" style={{ fontSize: 20 }}>
              {m.icon}
            </span>
            {m.label}
          </button>
        ))}
      </div>

      {mode === 'draw' && (
        <div
          style={{
            position: 'relative',
            height: 220,
            borderRadius: 20,
            background: '#FBFAF7',
            border: '1px solid var(--line)',
            overflow: 'hidden',
          }}
        >
          <canvas
            ref={canvasRef}
            style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', display: 'block', cursor: 'crosshair' }}
          />
          <div
            style={{
              position: 'absolute',
              left: 28,
              right: 28,
              bottom: 52,
              height: 1,
              background: 'rgba(22,22,21,.15)',
              pointerEvents: 'none',
            }}
          />
          <div
            style={{
              position: 'absolute',
              left: 28,
              bottom: 58,
              fontSize: 18,
              color: 'rgba(22,22,21,.3)',
              pointerEvents: 'none',
            }}
          >
            ✕
          </div>
          {padEmpty && (
            <div
              style={{
                position: 'absolute',
                inset: 0,
                display: 'grid',
                placeItems: 'center',
                pointerEvents: 'none',
                fontFamily: 'var(--font-serif)',
                fontStyle: 'italic',
                fontSize: 24,
                color: 'rgba(22,22,21,.3)',
              }}
            >
              Firma aquí con el dedo
            </div>
          )}
          <div style={{ position: 'absolute', right: 8, top: 8, display: 'flex', gap: 4 }}>
            <button
              type="button"
              onClick={() => padRef.current?.undo()}
              aria-label="Deshacer trazo"
              style={{
                width: 38,
                height: 38,
                borderRadius: 11,
                border: 0,
                background: 'rgba(22,22,21,.06)',
                color: '#161615',
                cursor: 'pointer',
                display: 'grid',
                placeItems: 'center',
              }}
            >
              <span className="ms" style={{ fontSize: 20 }}>
                undo
              </span>
            </button>
            <button
              type="button"
              onClick={() => padRef.current?.clear()}
              aria-label="Borrar lienzo"
              style={{
                width: 38,
                height: 38,
                borderRadius: 11,
                border: 0,
                background: 'rgba(22,22,21,.06)',
                color: '#161615',
                cursor: 'pointer',
                display: 'grid',
                placeItems: 'center',
              }}
            >
              <span className="ms" style={{ fontSize: 20 }}>
                ink_eraser
              </span>
            </button>
          </div>
        </div>
      )}

      {mode === 'type' && (
        <>
          <input
            value={typedText}
            onChange={(e) => setTypedText(e.target.value)}
            placeholder="Tu nombre"
            autoComplete="name"
            style={{
              height: 52,
              padding: '0 16px',
              borderRadius: 15,
              border: '1px solid var(--line2)',
              background: 'var(--sf)',
              fontSize: 16,
            }}
          />
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {SIGNATURE_FONTS.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFontId(f.id)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                  height: 66,
                  padding: '0 16px',
                  borderRadius: 15,
                  border: fontId === f.id ? '2px solid var(--ac)' : '1px solid var(--line)',
                  background: '#FBFAF7',
                  cursor: 'pointer',
                  overflow: 'hidden',
                }}
              >
                <span
                  style={{
                    fontFamily: `'${f.id}', cursive`,
                    fontSize: 30,
                    color,
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    minWidth: 0,
                  }}
                >
                  {typedText || 'Tu firma'}
                </span>
                <span style={{ fontSize: 11.5, color: '#8E8D87', flex: 'none' }}>{f.label}</span>
              </button>
            ))}
          </div>
        </>
      )}

      {mode === 'upload' &&
        (!uploadPng ? (
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 8,
              height: 190,
              borderRadius: 20,
              border: '1.5px dashed var(--line2)',
              background: 'var(--sf)',
              cursor: 'pointer',
              color: 'var(--ink2)',
              textAlign: 'center',
              padding: 20,
            }}
          >
            <span className="ms" style={{ fontSize: 32 }}>
              add_photo_alternate
            </span>
            <span style={{ fontSize: 15, fontWeight: 600, color: 'var(--ink)' }}>
              Sube una foto de tu firma
            </span>
            <span style={{ fontSize: 13 }}>
              Firma en un papel blanco y hazle una foto. Quitamos el fondo por ti.
            </span>
          </button>
        ) : (
          <>
            <div
              style={{
                height: 190,
                borderRadius: 20,
                border: '1px solid var(--line)',
                background: 'repeating-conic-gradient(#EEEDE8 0 25%, #FBFAF7 0 50%) 0 0/18px 18px',
                position: 'relative',
                overflow: 'hidden',
              }}
            >
              <img
                src={uploadPng.dataUrl}
                alt="Vista previa firma"
                style={{
                  position: 'absolute',
                  left: 16,
                  top: 16,
                  width: 'calc(100% - 32px)',
                  height: 'calc(100% - 32px)',
                  objectFit: 'contain',
                  display: 'block',
                }}
              />
            </div>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <div
                style={{
                  flex: 1,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  height: 46,
                  padding: '0 14px',
                  borderRadius: 14,
                  background: 'var(--sf)',
                  fontSize: 14,
                }}
              >
                <span>Quitar fondo</span>
                <ToggleSwitch
                  compact
                  checked={removeBg}
                  onToggle={() => void handleToggleRemoveBg()}
                  ariaLabel="Quitar fondo"
                />
              </div>
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                style={{
                  height: 46,
                  padding: '0 14px',
                  borderRadius: 14,
                  border: 0,
                  background: 'var(--sf)',
                  cursor: 'pointer',
                  fontSize: 14,
                }}
              >
                Cambiar
              </button>
            </div>
          </>
        ))}

      {mode === 'stamp' && (
        <>
          <div
            style={{
              height: 180,
              borderRadius: 20,
              background: '#FBFAF7',
              border: '1px solid var(--line)',
              position: 'relative',
              overflow: 'hidden',
            }}
          >
            {stampPrev && (
              <img
                src={stampPrev.dataUrl}
                alt="Vista previa sello"
                style={{
                  position: 'absolute',
                  left: 18,
                  top: 18,
                  width: 'calc(100% - 36px)',
                  height: 'calc(100% - 36px)',
                  objectFit: 'contain',
                  display: 'block',
                }}
              />
            )}
          </div>
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              background: 'var(--sf)',
              border: '1px solid var(--line)',
              borderRadius: 16,
              overflow: 'hidden',
            }}
          >
            <input
              value={stamp.name}
              onChange={(e) => setStamp((s) => ({ ...s, name: e.target.value }))}
              placeholder="Nombre de la empresa"
              style={{
                height: 50,
                padding: '0 16px',
                border: 0,
                borderBottom: '1px solid var(--line)',
                background: 'transparent',
                fontSize: 15,
              }}
            />
            <input
              value={stamp.sub}
              onChange={(e) => setStamp((s) => ({ ...s, sub: e.target.value }))}
              placeholder="NIF / CIF"
              style={{
                height: 50,
                padding: '0 16px',
                border: 0,
                borderBottom: '1px solid var(--line)',
                background: 'transparent',
                fontSize: 15,
              }}
            />
            <input
              value={stamp.extra}
              onChange={(e) => setStamp((s) => ({ ...s, extra: e.target.value }))}
              placeholder="Ciudad, teléfono o texto central"
              style={{
                height: 50,
                padding: '0 16px',
                border: 0,
                background: 'transparent',
                fontSize: 15,
              }}
            />
          </div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
            <div style={{ display: 'flex', padding: 3, borderRadius: 12, background: 'var(--sf2)', gap: 2 }}>
              {(
                [
                  { id: 'rect', label: 'Rectangular' },
                  { id: 'round', label: 'Circular' },
                ] as const
              ).map((sh) => (
                <button
                  key={sh.id}
                  type="button"
                  onClick={() => setStamp((s) => ({ ...s, shape: sh.id }))}
                  style={{
                    height: 34,
                    padding: '0 12px',
                    borderRadius: 9,
                    border: 0,
                    background: stamp.shape === sh.id ? 'var(--sf)' : 'transparent',
                    color: stamp.shape === sh.id ? 'var(--ink)' : 'var(--ink2)',
                    boxShadow: stamp.shape === sh.id ? '0 1px 3px rgba(0,0,0,.12)' : 'none',
                    cursor: 'pointer',
                    fontSize: 13,
                    fontWeight: 500,
                  }}
                >
                  {sh.label}
                </button>
              ))}
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              {STAMP_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setStamp((s) => ({ ...s, color: c }))}
                  aria-label="Color de sello"
                  style={{
                    width: 34,
                    height: 34,
                    borderRadius: '50%',
                    border: `2px solid ${stamp.color === c ? 'var(--ink)' : 'transparent'}`,
                    padding: 3,
                    background: 'transparent',
                    cursor: 'pointer',
                  }}
                >
                  <span style={{ display: 'block', width: '100%', height: '100%', borderRadius: '50%', background: c }} />
                </button>
              ))}
            </div>
          </div>
        </>
      )}

      {mode !== 'stamp' && (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <span style={{ fontSize: 14, color: 'var(--ink2)' }}>Color de tinta</span>
          <div style={{ display: 'flex', gap: 8 }}>
            {SIG_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setColor(c)}
                aria-label="Color de tinta"
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: '50%',
                  border: `2px solid ${color === c ? 'var(--ink)' : 'transparent'}`,
                  padding: 3,
                  background: 'transparent',
                  cursor: 'pointer',
                }}
              >
                <span style={{ display: 'block', width: '100%', height: '100%', borderRadius: '50%', background: c }} />
              </button>
            ))}
          </div>
        </div>
      )}

      <input
        value={label}
        onChange={(e) => setLabel(e.target.value)}
        placeholder="Nombre (opcional): Firma completa, Rúbrica…"
        style={{
          height: 48,
          padding: '0 16px',
          borderRadius: 14,
          border: '1px solid var(--line)',
          background: 'var(--sf)',
          fontSize: 14.5,
        }}
      />
      <button
        type="button"
        onClick={() => void submit()}
        className="tap-cta"
        style={{
          height: 54,
          borderRadius: 16,
          border: 0,
          background: 'var(--ink)',
          color: 'var(--bg)',
          cursor: 'pointer',
          fontSize: 16,
          fontWeight: 600,
        }}
      >
        Guardar
      </button>
    </BottomSheet>
  );
}
