import type { DocumentRecord } from '../../entities/document/model';
import { KIND_META } from '../../entities/document/model';
import type { SignatureRecord } from '../../entities/signature/model';
import { relTime } from '../../shared/lib/format';

interface HomeTabProps {
  greeting: string;
  initials: string;
  showInstall: boolean;
  onInstall: () => void;
  onOpenAccount: () => void;
  onSignPdf: () => void;
  onScan: () => void;
  onCreateDoc: () => void;
  draftLabel: string | null;
  onResumeDraft: () => void;
  defSig: SignatureRecord | undefined;
  sigSummary: string;
  onGoSigs: () => void;
  onNewSig: () => void;
  recentDocs: DocumentRecord[];
  onGoDocs: () => void;
  onOpenDoc: (doc: DocumentRecord) => void;
}

export function HomeTab({
  greeting,
  initials,
  showInstall,
  onInstall,
  onOpenAccount,
  onSignPdf,
  onScan,
  onCreateDoc,
  draftLabel,
  onResumeDraft,
  defSig,
  sigSummary,
  onGoSigs,
  onNewSig,
  recentDocs,
  onGoDocs,
  onOpenDoc,
}: HomeTabProps) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 28, animation: 'smRise .4s ease' }}>
      <header style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div
            style={{
              width: 34,
              height: 34,
              borderRadius: 10,
              background: 'var(--hero)',
              color: 'var(--heroInk)',
              display: 'grid',
              placeItems: 'center',
              fontFamily: 'var(--font-serif)',
              fontStyle: 'italic',
              fontSize: 24,
              lineHeight: 1,
            }}
          >
            S
          </div>
          <div style={{ fontFamily: 'var(--font-serif)', fontSize: 25, letterSpacing: '-0.01em' }}>
            Scanholu
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {showInstall && (
            <button
              type="button"
              onClick={onInstall}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                height: 34,
                padding: '0 12px',
                borderRadius: 99,
                border: '1px solid var(--line2)',
                background: 'var(--sf)',
                cursor: 'pointer',
                fontSize: 13,
                fontWeight: 500,
              }}
            >
              <span className="ms" style={{ fontSize: 18 }}>
                install_mobile
              </span>
              Instalar
            </button>
          )}
          <button
            type="button"
            onClick={onOpenAccount}
            aria-label="Cuenta de usuario"
            className="tap-avatar"
            style={{
              width: 38,
              height: 38,
              borderRadius: '50%',
              border: 0,
              background: 'oklch(0.52 0.15 264)',
              color: '#fff',
              cursor: 'pointer',
              fontSize: 14,
              fontWeight: 600,
              display: 'grid',
              placeItems: 'center',
              boxShadow: '0 0 0 3px var(--bg), 0 0 0 4px var(--line2)',
              transition: 'transform .15s',
            }}
          >
            {initials}
          </button>
        </div>
      </header>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <div style={{ fontSize: 13, color: 'var(--ink3)', letterSpacing: '.01em' }}>{greeting}</div>
        <h1
          style={{
            margin: 0,
            fontFamily: 'var(--font-serif)',
            fontWeight: 400,
            fontSize: 44,
            lineHeight: 1.02,
            letterSpacing: '-0.02em',
            textWrap: 'balance',
          }}
        >
          Firma sin imprimir. Escanea sin escáner.
        </h1>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <button
          type="button"
          onClick={onSignPdf}
          className="tap-hero"
          style={{
            position: 'relative',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'flex-start',
            gap: 28,
            width: '100%',
            padding: 22,
            border: 0,
            borderRadius: 26,
            background: 'var(--hero)',
            color: 'var(--heroInk)',
            cursor: 'pointer',
            textAlign: 'left',
            transition: 'transform .15s',
            overflow: 'hidden',
          }}
        >
          <div style={{ display: 'flex', width: '100%', justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <div
              style={{
                width: 48,
                height: 48,
                borderRadius: 15,
                background: 'rgba(127,127,127,.18)',
                display: 'grid',
                placeItems: 'center',
              }}
            >
              <span className="ms" style={{ fontSize: 28 }}>
                signature
              </span>
            </div>
            <span className="ms" style={{ fontSize: 24, opacity: 0.7 }}>
              arrow_outward
            </span>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div style={{ fontSize: 22, fontWeight: 600, letterSpacing: '-0.015em' }}>Firmar un PDF</div>
            <div style={{ fontSize: 14, lineHeight: 1.45, color: 'var(--heroMute)', maxWidth: 300 }}>
              Abre cualquier PDF o foto, coloca tu firma, fecha o texto y obtén el PDF firmado al instante.
            </div>
          </div>
        </button>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <button
            type="button"
            onClick={onScan}
            className="tap-card"
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'flex-start',
              gap: 22,
              padding: 18,
              border: '1px solid var(--line)',
              borderRadius: 22,
              background: 'var(--sf)',
              cursor: 'pointer',
              textAlign: 'left',
              boxShadow: 'var(--shadow)',
              transition: 'transform .15s',
            }}
          >
            <div
              style={{
                width: 42,
                height: 42,
                borderRadius: 13,
                background: 'var(--acSoft)',
                color: 'var(--ac)',
                display: 'grid',
                placeItems: 'center',
              }}
            >
              <span className="ms" style={{ fontSize: 24 }}>
                document_scanner
              </span>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
              <div style={{ fontSize: 16, fontWeight: 600 }}>Escanear</div>
              <div style={{ fontSize: 13, color: 'var(--ink2)', lineHeight: 1.35 }}>
                Recorte, DNI AEPD y perspectiva
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={onCreateDoc}
            className="tap-card"
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'flex-start',
              gap: 22,
              padding: 18,
              border: '1px solid var(--line)',
              borderRadius: 22,
              background: 'var(--sf)',
              cursor: 'pointer',
              textAlign: 'left',
              boxShadow: 'var(--shadow)',
              transition: 'transform .15s',
            }}
          >
            <div
              style={{
                width: 42,
                height: 42,
                borderRadius: 13,
                background: 'var(--sf2)',
                color: 'var(--ink)',
                display: 'grid',
                placeItems: 'center',
              }}
            >
              <span className="ms" style={{ fontSize: 24 }}>
                edit_document
              </span>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
              <div style={{ fontSize: 16, fontWeight: 600 }}>Crear documento</div>
              <div style={{ fontSize: 13, color: 'var(--ink2)', lineHeight: 1.35 }}>
                Justificantes, recibos, cartas…
              </div>
            </div>
          </button>
        </div>

        {draftLabel && (
          <button
            type="button"
            onClick={onResumeDraft}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 12,
              padding: '14px 16px',
              border: '1px dashed var(--line2)',
              borderRadius: 18,
              background: 'transparent',
              cursor: 'pointer',
              textAlign: 'left',
            }}
          >
            <span className="ms" style={{ fontSize: 22, color: 'var(--ink2)' }}>
              history_edu
            </span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 14, fontWeight: 600 }}>Continuar borrador</div>
              <div style={{ fontSize: 12.5, color: 'var(--ink3)' }}>{draftLabel}</div>
            </div>
            <span className="ms" style={{ fontSize: 20, color: 'var(--ink3)' }}>
              chevron_right
            </span>
          </button>
        )}
      </div>

      <section style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between' }}>
          <div
            style={{
              fontSize: 13,
              fontWeight: 600,
              letterSpacing: '.06em',
              textTransform: 'uppercase',
              color: 'var(--ink3)',
            }}
          >
            Tu firma
          </div>
          <button
            type="button"
            onClick={onGoSigs}
            style={{
              border: 0,
              background: 'none',
              padding: 0,
              cursor: 'pointer',
              fontSize: 13,
              color: 'var(--ac)',
              fontWeight: 500,
            }}
          >
            Gestionar
          </button>
        </div>
        {defSig ? (
          <button
            type="button"
            onClick={onGoSigs}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 16,
              padding: '14px 16px',
              border: '1px solid var(--line)',
              borderRadius: 20,
              background: 'var(--sf)',
              cursor: 'pointer',
              textAlign: 'left',
              boxShadow: 'var(--shadow)',
            }}
          >
            <div
              style={{
                width: 120,
                height: 56,
                borderRadius: 12,
                background: '#FBFAF7',
                position: 'relative',
                overflow: 'hidden',
                flex: 'none',
              }}
            >
              <img
                src={defSig.dataUrl}
                alt={defSig.label}
                style={{
                  position: 'absolute',
                  left: 6,
                  top: 6,
                  width: 'calc(100% - 12px)',
                  height: 'calc(100% - 12px)',
                  objectFit: 'contain',
                  display: 'block',
                }}
              />
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 15, fontWeight: 600 }}>{defSig.label}</div>
              <div style={{ fontSize: 12.5, color: 'var(--ink3)', marginTop: 2 }}>{sigSummary}</div>
            </div>
            <span className="ms" style={{ fontSize: 20, color: 'var(--ink3)' }}>
              chevron_right
            </span>
          </button>
        ) : (
          <button
            type="button"
            onClick={onNewSig}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 14,
              padding: 16,
              border: '1px dashed var(--line2)',
              borderRadius: 20,
              background: 'transparent',
              cursor: 'pointer',
              textAlign: 'left',
            }}
          >
            <div
              style={{
                width: 44,
                height: 44,
                borderRadius: 14,
                background: 'var(--acSoft)',
                color: 'var(--ac)',
                display: 'grid',
                placeItems: 'center',
                flex: 'none',
              }}
            >
              <span className="ms" style={{ fontSize: 24 }}>
                draw
              </span>
            </div>
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: 15, fontWeight: 600 }}>Crea tu firma en 10 segundos</div>
              <div style={{ fontSize: 13, color: 'var(--ink2)', marginTop: 2 }}>
                Dibújala, escríbela o sube una foto. Se guarda de forma segura en tu dispositivo.
              </div>
            </div>
          </button>
        )}
      </section>

      <section style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between' }}>
          <div
            style={{
              fontSize: 13,
              fontWeight: 600,
              letterSpacing: '.06em',
              textTransform: 'uppercase',
              color: 'var(--ink3)',
            }}
          >
            Recientes
          </div>
          {recentDocs.length > 0 && (
            <button
              type="button"
              onClick={onGoDocs}
              style={{
                border: 0,
                background: 'none',
                padding: 0,
                cursor: 'pointer',
                fontSize: 13,
                color: 'var(--ac)',
                fontWeight: 500,
              }}
            >
              Ver todos
            </button>
          )}
        </div>
        {recentDocs.length > 0 ? (
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              background: 'var(--sf)',
              border: '1px solid var(--line)',
              borderRadius: 20,
              overflow: 'hidden',
              boxShadow: 'var(--shadow)',
            }}
          >
            {recentDocs.map((d, idx) => {
              const meta = KIND_META[d.kind] ?? KIND_META.imported;
              return (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => onOpenDoc(d)}
                  className="tap-row"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 14,
                    padding: '12px 14px',
                    border: 0,
                    borderBottom: idx < recentDocs.length - 1 ? '1px solid var(--line)' : 0,
                    background: 'transparent',
                    cursor: 'pointer',
                    textAlign: 'left',
                    width: '100%',
                  }}
                >
                  <div
                    style={{
                      width: 40,
                      height: 52,
                      borderRadius: 7,
                      background: '#fff',
                      overflow: 'hidden',
                      flex: 'none',
                      boxShadow: '0 0 0 1px var(--line)',
                    }}
                  >
                    {d.thumb && (
                      <img
                        src={d.thumb}
                        alt=""
                        style={{
                          width: '100%',
                          height: '100%',
                          objectFit: 'cover',
                          objectPosition: 'top',
                          display: 'block',
                        }}
                      />
                    )}
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 5,
                        fontSize: 14.5,
                        fontWeight: 550,
                      }}
                    >
                      {d.favorite && (
                        <span
                          className="ms"
                          style={{
                            fontSize: 15,
                            color: 'var(--ac)',
                            fontVariationSettings: "'FILL' 1",
                          }}
                        >
                          star
                        </span>
                      )}
                      <span
                        style={{
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {d.name}
                      </span>
                    </div>
                    <div
                      style={{
                        fontSize: 12.5,
                        color: 'var(--ink3)',
                        marginTop: 3,
                        display: 'flex',
                        gap: 6,
                        alignItems: 'center',
                        flexWrap: 'wrap',
                      }}
                    >
                      <span style={{ color: 'var(--ink2)', fontWeight: 500 }}>{meta.label}</span>
                      {d.folder && (
                        <>
                          <span>·</span>
                          <span>{d.folder}</span>
                        </>
                      )}
                      <span>·</span>
                      <span>
                        {d.pages || 1} pág. · {relTime(d.updatedAt)}
                      </span>
                    </div>
                  </div>
                  <span className="ms" style={{ fontSize: 20, color: 'var(--ink3)' }}>
                    more_horiz
                  </span>
                </button>
              );
            })}
          </div>
        ) : (
          <div
            style={{
              padding: '22px 18px',
              borderRadius: 20,
              background: 'var(--sf2)',
              color: 'var(--ink2)',
              fontSize: 14,
              lineHeight: 1.5,
              textAlign: 'center',
            }}
          >
            Los documentos que firmes, escanees o crees aparecerán aquí. Todo se guarda en tu dispositivo.
          </div>
        )}
      </section>
    </div>
  );
}
