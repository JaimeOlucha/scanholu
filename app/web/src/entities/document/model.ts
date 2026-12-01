export type DocumentKind = 'signed' | 'scan' | 'created' | 'imported';

export interface DocumentRecord {
  id: string;
  owner: string;
  name: string;
  kind: DocumentKind;
  pages: number;
  blobId: string;
  thumb: string;
  size: number;
  protected?: boolean;
  favorite?: boolean;
  folder?: string;
  createdAt: number;
  updatedAt: number;
  uploaded?: string;
  sync?: 'local' | 'pending' | 'synced';
}

export const KIND_META: Record<DocumentKind, { label: string; icon: string }> = {
  signed: { label: 'Firmado', icon: 'signature' },
  scan: { label: 'Escaneado', icon: 'document_scanner' },
  created: { label: 'Creado', icon: 'edit_document' },
  imported: { label: 'PDF', icon: 'picture_as_pdf' },
};

export const DEFAULT_FOLDERS = ['Personal', 'Trabajo', 'Facturas', 'Trámites'] as const;

export type DocumentFilter = 'all' | 'favorites' | DocumentKind;

export function filterDocuments(
  docs: DocumentRecord[],
  opts: { filter: DocumentFilter; folder: string | null; query: string },
): DocumentRecord[] {
  const q = opts.query.trim().toLowerCase();
  return docs
    .filter((d) => {
      if (opts.filter === 'favorites' && !d.favorite) return false;
      if (opts.filter !== 'all' && opts.filter !== 'favorites' && d.kind !== opts.filter) {
        return false;
      }
      if (opts.folder && d.folder !== opts.folder) return false;
      if (q) {
        const hay = `${d.name} ${d.folder ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    })
    .sort((a, b) => {
      if (Boolean(a.favorite) !== Boolean(b.favorite) && opts.filter === 'all' && !opts.folder) {
        return a.favorite ? -1 : 1;
      }
      return b.updatedAt - a.updatedAt;
    });
}

export function collectFolders(docs: DocumentRecord[]): string[] {
  const set = new Set<string>(DEFAULT_FOLDERS);
  for (const d of docs) {
    if (d.folder?.trim()) set.add(d.folder.trim());
  }
  return [...set];
}
