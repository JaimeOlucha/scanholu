import { useState } from 'react';
import {
  type DocumentFilter,
  type DocumentRecord,
  KIND_META,
  collectFolders,
  filterDocuments,
} from '../../entities/document/model';
import { fmtSize, relTime } from '../../shared/lib/format';
import { BottomSheet } from '../../widgets/bottom-sheet/BottomSheet';

interface DocsTabProps {
  docs: DocumentRecord[];
  onOpenDoc: (doc: DocumentRecord) => void;
  onSignPdf: () => void;
  onScan: () => void;
}

export function DocsTab({ docs, onOpenDoc, onSignPdf, onScan }: DocsTabProps) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<DocumentFilter>('all');
  const [folder, setFolder] = useState<string | null>(null);

  const folders = collectFolders(docs);
  const filtered = filterDocuments(docs, { filter, folder, query });
  const favCount = docs.filter((d) => d.favorite).length;

  const filterChips: Array<{ id: DocumentFilter; label: string; count: number; icon?: string }> = [
    { id: 'all', label: 'Todos', count: docs.length },
    { id: 'favorites', label: 'Favoritos', count: favCount, icon: 'star' },
    { id: 'signed', label: 'Firmados', count: docs.filter((d) => d.kind === 'signed').length },
    { id: 'scan', label: 'Escaneados', count: docs.filter((d) => d.kind === 'scan').length },
    { id: 'created', label: 'Creados', count: docs.filter((d) => d.kind === 'created').length },
    { id: 'imported', label: 'PDF', count: docs.filter((d) => d.kind === 'imported').length },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16, animation: 'smRise .35s ease' }}>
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
          Documentos
        </h1>
        <div style={{ fontSize: 13, color: 'var(--ink3)' }}>
          {docs.length} documento{docs.length === 1 ? '' : 's'}
        </div>
      </div>

      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          height: 48,
          padding: '0 14px',
          borderRadius: 15,
          background: 'var(--sf)',
          border: '1px solid var(--line)',
        }}
      >
        <span className="ms" style={{ fontSize: 21, color: 'var(--ink3)' }}>
          search
        </span>
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Buscar por nombre o carpeta"
          style={{ flex: 1, minWidth: 0, border: 0, background: 'transparent', fontSize: 15 }}
        />
        {query && (
          <button
            type="button"
            onClick={() => setQuery('')}
            aria-label="Limpiar búsqueda"
            style={{
              border: 0,
              background: 'none',
              cursor: 'pointer',
              padding: 0,
              color: 'var(--ink3)',
              display: 'grid',
            }}
          >
            <span className="ms" style={{ fontSize: 20 }}>
              cancel
            </span>
          </button>
        )}
      </div>

      <div
        className="no-scrollbar"
        style={{ display: 'flex', gap: 8, overflowX: 'auto', margin: '0 -20px', padding: '0 20px' }}
      >
        {filterChips.map((f) => {
          const active = filter === f.id;
          return (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilter(f.id)}
              style={{
                flex: 'none',
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                height: 36,
                padding: '0 14px',
                borderRadius: 99,
                border: '1px solid var(--line)',
                background: active ? 'var(--ink)' : 'var(--sf)',
                color: active ? 'var(--bg)' : 'var(--ink2)',
                cursor: 'pointer',
                fontSize: 13.5,
                fontWeight: 500,
              }}
            >
              {f.icon && (
                <span
                  className="ms"
                  style={{ fontSize: 15, fontVariationSettings: active ? "'FILL' 1" : "'FILL' 0" }}
                >
                  {f.icon}
                </span>
              )}
              {f.label}
              <span style={{ opacity: 0.6, fontSize: 12 }}>{f.count}</span>
            </button>
          );
        })}
      </div>

      {/* Lightweight folder/tag filter row */}
      <div
        className="no-scrollbar"
        style={{ display: 'flex', gap: 6, overflowX: 'auto', margin: '-6px -20px 0', padding: '0 20px' }}
      >
        <button
          type="button"
          onClick={() => setFolder(null)}
          style={{
            flex: 'none',
            display: 'flex',
            alignItems: 'center',
            gap: 4,
            height: 30,
            padding: '0 11px',
            borderRadius: 99,
            border: '1px solid var(--line)',
            background: folder === null ? 'var(--acSoft)' : 'transparent',
            color: folder === null ? 'var(--ac)' : 'var(--ink3)',
            cursor: 'pointer',
            fontSize: 12,
            fontWeight: 550,
          }}
        >
          <span className="ms" style={{ fontSize: 14 }}>
            folder
          </span>
          Todas las carpetas
        </button>
        {folders.map((name) => {
          const active = folder === name;
          const cnt = docs.filter((d) => d.folder === name).length;
          return (
            <button
              key={name}
              type="button"
              onClick={() => setFolder(active ? null : name)}
              style={{
                flex: 'none',
                display: 'flex',
                alignItems: 'center',
                gap: 5,
                height: 30,
                padding: '0 11px',
                borderRadius: 99,
                border: '1px solid var(--line)',
                background: active ? 'var(--acSoft)' : 'transparent',
                color: active ? 'var(--ac)' : 'var(--ink2)',
                cursor: 'pointer',
                fontSize: 12,
                fontWeight: 500,
              }}
            >
              {name}
              {cnt > 0 && <span style={{ opacity: 0.65 }}>{cnt}</span>}
            </button>
          );
        })}
      </div>

      {filtered.length > 0 ? (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))',
            gap: 14,
          }}
        >
          {filtered.map((d) => {
            const meta = KIND_META[d.kind] ?? KIND_META.imported;
            return (
              <button
                key={d.id}
                type="button"
                onClick={() => onOpenDoc(d)}
                className="tap-card"
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10,
                  padding: 0,
                  border: 0,
                  background: 'none',
                  cursor: 'pointer',
                  textAlign: 'left',
                  transition: 'transform .15s',
                  minWidth: 0,
                }}
              >
                <div
                  style={{
                    position: 'relative',
                    width: '100%',
                    aspectRatio: '3 / 4',
                    borderRadius: 14,
                    background: '#fff',
                    overflow: 'hidden',
                    boxShadow: '0 0 0 1px var(--line), var(--shadow)',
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
                  {d.favorite && (
                    <div
                      style={{
                        position: 'absolute',
                        right: 8,
                        top: 8,
                        width: 26,
                        height: 26,
                        borderRadius: '50%',
                        background: 'rgba(22,22,21,.78)',
                        color: '#F5F4F0',
                        display: 'grid',
                        placeItems: 'center',
                      }}
                    >
                      <span
                        className="ms"
                        style={{ fontSize: 15, fontVariationSettings: "'FILL' 1" }}
                      >
                        star
                      </span>
                    </div>
                  )}
                  <div
                    style={{
                      position: 'absolute',
                      left: 8,
                      bottom: 8,
                      display: 'flex',
                      alignItems: 'center',
                      gap: 4,
                      height: 24,
                      padding: '0 8px',
                      borderRadius: 99,
                      background: 'rgba(22,22,21,.82)',
                      color: '#F5F4F0',
                      fontSize: 11,
                      fontWeight: 500,
                      backdropFilter: 'blur(6px)',
                    }}
                  >
                    <span className="ms" style={{ fontSize: 14 }}>
                      {meta.icon}
                    </span>
                    {meta.label}
                  </div>
                </div>
                <div style={{ minWidth: 0, padding: '0 2px' }}>
                  <div
                    style={{
                      fontSize: 14,
                      fontWeight: 550,
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {d.name}
                  </div>
                  <div
                    style={{
                      fontSize: 12,
                      color: 'var(--ink3)',
                      marginTop: 2,
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {d.folder ? `${d.folder} · ` : ''}
                    {d.pages || 1} pág. · {relTime(d.updatedAt)}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      ) : (
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 14,
            padding: '56px 20px',
            textAlign: 'center',
          }}
        >
          <div
            style={{
              width: 64,
              height: 64,
              borderRadius: 20,
              background: 'var(--sf2)',
              display: 'grid',
              placeItems: 'center',
              color: 'var(--ink3)',
            }}
          >
            <span className="ms" style={{ fontSize: 32 }}>
              folder_open
            </span>
          </div>
          <div style={{ fontSize: 16, fontWeight: 600 }}>
            {docs.length ? 'Sin resultados para este filtro' : 'Aún no tienes documentos'}
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
            <button
              type="button"
              onClick={onSignPdf}
              style={{
                height: 40,
                padding: '0 16px',
                borderRadius: 12,
                border: 0,
                background: 'var(--ink)',
                color: 'var(--bg)',
                cursor: 'pointer',
                fontSize: 14,
                fontWeight: 500,
              }}
            >
              Firmar un PDF
            </button>
            <button
              type="button"
              onClick={onScan}
              style={{
                height: 40,
                padding: '0 16px',
                borderRadius: 12,
                border: '1px solid var(--line2)',
                background: 'transparent',
                cursor: 'pointer',
                fontSize: 14,
                fontWeight: 500,
              }}
            >
              Escanear
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

interface DocDetailSheetProps {
  doc: DocumentRecord | null;
  allFolders: string[];
  busy: boolean;
  onClose: () => void;
  onOpenEditor: () => void;
  onShare: (how: 'native' | 'wa' | 'mail' | 'dl') => void;
  onRename: (name: string) => void;
  onToggleFavorite: () => void;
  onSetFolder: (folder: string | undefined) => void;
  onDelete: () => void;
}

export function DocDetailSheet({
  doc,
  allFolders,
  busy,
  onClose,
  onOpenEditor,
  onShare,
  onRename,
  onToggleFavorite,
  onSetFolder,
  onDelete,
}: DocDetailSheetProps) {
  const [renaming, setRenaming] = useState<string | null>(null);
  const [customFolder, setCustomFolder] = useState('');
  const [addingFolder, setAddingFolder] = useState(false);
  const [confirmDel, setConfirmDel] = useState(false);

  const handleClose = () => {
    setRenaming(null);
    setAddingFolder(false);
    setCustomFolder('');
    setConfirmDel(false);
    onClose();
  };

  if (!doc) return null;
  const meta = KIND_META[doc.kind] ?? KIND_META.imported;

  return (
    <BottomSheet open={Boolean(doc)} onClose={handleClose}>
      <div style={{ display: 'flex', gap: 16, alignItems: 'center' }}>
        <div
          style={{
            width: 72,
            height: 96,
            borderRadius: 8,
            overflow: 'hidden',
            background: '#fff',
            flex: 'none',
            boxShadow: '0 0 0 1px var(--line), var(--shadow)',
          }}
        >
          {doc.thumb && (
            <img
              src={doc.thumb}
              alt=""
              style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: 'top', display: 'block' }}
            />
          )}
        </div>
        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 4 }}>
          {renaming === null ? (
            <button
              type="button"
              onClick={() => setRenaming(doc.name)}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                border: 0,
                background: 'none',
                padding: 0,
                cursor: 'pointer',
                textAlign: 'left',
                minWidth: 0,
              }}
            >
              <span
                style={{
                  fontSize: 17,
                  fontWeight: 600,
                  lineHeight: 1.25,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  display: '-webkit-box',
                  WebkitLineClamp: 2,
                  WebkitBoxOrient: 'vertical',
                }}
              >
                {doc.name}
              </span>
              <span className="ms" style={{ fontSize: 17, color: 'var(--ink3)', flex: 'none' }}>
                edit
              </span>
            </button>
          ) : (
            <div style={{ display: 'flex', gap: 6 }}>
              <input
                value={renaming}
                onChange={(e) => setRenaming(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && renaming.trim()) {
                    onRename(renaming.trim());
                    setRenaming(null);
                  }
                }}
                autoFocus
                style={{
                  flex: 1,
                  minWidth: 0,
                  height: 42,
                  padding: '0 12px',
                  borderRadius: 12,
                  border: '1px solid var(--ac)',
                  background: 'var(--sf)',
                  fontSize: 15,
                }}
              />
              <button
                type="button"
                onClick={() => {
                  if (renaming.trim()) onRename(renaming.trim());
                  setRenaming(null);
                }}
                style={{
                  height: 42,
                  padding: '0 14px',
                  borderRadius: 12,
                  border: 0,
                  background: 'var(--ink)',
                  color: 'var(--bg)',
                  cursor: 'pointer',
                  fontSize: 14,
                  fontWeight: 600,
                }}
              >
                OK
              </button>
            </div>
          )}
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5, color: 'var(--ink3)' }}>
            <span className="ms" style={{ fontSize: 15 }}>
              {meta.icon}
            </span>
            {meta.label} · {fmtSize(doc.size || 0)}
          </div>
          <div style={{ fontSize: 12.5, color: 'var(--ink3)' }}>
            {doc.pages || 1} pág. · {relTime(doc.updatedAt)}
            {doc.protected ? ' · Protegido' : ''}
          </div>
        </div>
        <button
          type="button"
          onClick={onToggleFavorite}
          aria-label={doc.favorite ? 'Quitar de favoritos' : 'Marcar como favorito'}
          style={{
            width: 44,
            height: 44,
            borderRadius: 14,
            border: '1px solid var(--line)',
            background: doc.favorite ? 'var(--acSoft)' : 'var(--sf)',
            color: doc.favorite ? 'var(--ac)' : 'var(--ink3)',
            cursor: 'pointer',
            display: 'grid',
            placeItems: 'center',
            flex: 'none',
          }}
        >
          <span
            className="ms"
            style={{ fontSize: 22, fontVariationSettings: doc.favorite ? "'FILL' 1" : "'FILL' 0" }}
          >
            star
          </span>
        </button>
      </div>

      {/* Folder/tag picker */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div
          style={{
            fontSize: 12,
            fontWeight: 600,
            letterSpacing: '.06em',
            textTransform: 'uppercase',
            color: 'var(--ink3)',
          }}
        >
          Carpeta
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {allFolders.map((f) => {
            const active = doc.folder === f;
            return (
              <button
                key={f}
                type="button"
                onClick={() => onSetFolder(active ? undefined : f)}
                style={{
                  height: 32,
                  padding: '0 12px',
                  borderRadius: 99,
                  border: '1px solid var(--line)',
                  background: active ? 'var(--acSoft)' : 'var(--sf)',
                  color: active ? 'var(--ac)' : 'var(--ink2)',
                  cursor: 'pointer',
                  fontSize: 12.5,
                  fontWeight: 550,
                }}
              >
                {f}
              </button>
            );
          })}
          {!addingFolder ? (
            <button
              type="button"
              onClick={() => setAddingFolder(true)}
              style={{
                height: 32,
                padding: '0 10px',
                borderRadius: 99,
                border: '1px dashed var(--line2)',
                background: 'transparent',
                color: 'var(--ink2)',
                cursor: 'pointer',
                fontSize: 12.5,
                display: 'flex',
                alignItems: 'center',
                gap: 3,
              }}
            >
              <span className="ms" style={{ fontSize: 15 }}>
                add
              </span>
              Nueva
            </button>
          ) : (
            <div style={{ display: 'flex', gap: 6, width: '100%' }}>
              <input
                value={customFolder}
                onChange={(e) => setCustomFolder(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && customFolder.trim()) {
                    onSetFolder(customFolder.trim());
                    setCustomFolder('');
                    setAddingFolder(false);
                  }
                }}
                placeholder="Nombre de carpeta (ej. Médico)"
                autoFocus
                style={{
                  flex: 1,
                  height: 36,
                  padding: '0 12px',
                  borderRadius: 10,
                  border: '1px solid var(--ac)',
                  background: 'var(--sf)',
                  fontSize: 13.5,
                }}
              />
              <button
                type="button"
                onClick={() => {
                  if (customFolder.trim()) onSetFolder(customFolder.trim());
                  setCustomFolder('');
                  setAddingFolder(false);
                }}
                style={{
                  height: 36,
                  padding: '0 12px',
                  borderRadius: 10,
                  border: 0,
                  background: 'var(--ink)',
                  color: 'var(--bg)',
                  cursor: 'pointer',
                  fontSize: 13,
                  fontWeight: 600,
                }}
              >
                Crear
              </button>
            </div>
          )}
        </div>
      </div>

      {!doc.protected && (
        <button
          type="button"
          disabled={busy}
          onClick={onOpenEditor}
          className="tap-cta"
          style={{
            height: 54,
            borderRadius: 16,
            border: 0,
            background: 'var(--ac)',
            color: 'var(--acInk)',
            cursor: 'pointer',
            fontSize: 15.5,
            fontWeight: 600,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 8,
            opacity: busy ? 0.5 : 1,
          }}
        >
          <span className="ms" style={{ fontSize: 21 }}>
            signature
          </span>
          Abrir para firmar o editar
        </button>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8, opacity: busy ? 0.5 : 1 }}>
        {(
          [
            { how: 'native', icon: 'ios_share', label: 'Compartir', color: undefined },
            { how: 'wa', icon: 'chat', label: 'WhatsApp', color: 'oklch(0.6 0.15 150)' },
            { how: 'mail', icon: 'mail', label: 'Email', color: 'var(--ac)' },
            { how: 'dl', icon: 'download', label: 'Descargar', color: undefined },
          ] as const
        ).map((act) => (
          <button
            key={act.how}
            type="button"
            disabled={busy}
            onClick={() => onShare(act.how)}
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 6,
              padding: '14px 4px',
              borderRadius: 16,
              border: 0,
              background: 'var(--sf)',
              cursor: 'pointer',
              fontSize: 12,
              fontWeight: 550,
            }}
          >
            <span className="ms" style={{ fontSize: 23, color: act.color }}>
              {act.icon}
            </span>
            {act.label}
          </button>
        ))}
      </div>

      <button
        type="button"
        onClick={() => {
          if (!confirmDel) return setConfirmDel(true);
          onDelete();
          handleClose();
        }}
        style={{
          height: 48,
          borderRadius: 15,
          border: '1px solid var(--bad)',
          background: confirmDel ? 'var(--bad)' : 'transparent',
          color: confirmDel ? '#fff' : 'var(--bad)',
          cursor: 'pointer',
          fontSize: 14.5,
          fontWeight: 550,
          transition: 'background .2s',
        }}
      >
        {confirmDel ? 'Toca otra vez para eliminar' : 'Eliminar'}
      </button>
    </BottomSheet>
  );
}
