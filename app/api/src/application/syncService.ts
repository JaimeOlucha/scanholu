import type { SyncItemEntity, SyncItemKind } from '../domain/entities.js';
import { ForbiddenError, ValidationError } from '../domain/errors.js';
import type { BlobStoragePort, SyncRepository } from '../domain/ports.js';

const MAX_ITEM_JSON_BYTES = 1_500_000;

export interface PushItemInput {
  id: string;
  kind: SyncItemKind;
  data: Record<string, unknown>;
  deleted: boolean;
}

export class SyncService {
  constructor(
    private readonly syncRepo: SyncRepository,
    private readonly blobs: BlobStoragePort,
    private readonly now: () => number = () => Date.now(),
  ) {}

  async pull(ownerId: string, since: number): Promise<{ items: SyncItemEntity[]; serverTime: number }> {
    const safeSince = Number.isFinite(since) && since > 0 ? Math.floor(since) : 0;
    const items = await this.syncRepo.findSince(ownerId, safeSince);
    const maxTime = items.reduce((acc, it) => Math.max(acc, it.updatedAt), safeSince);
    return { items, serverTime: Math.max(maxTime, this.now()) };
  }

  async push(ownerId: string, batch: PushItemInput[]): Promise<{ items: SyncItemEntity[]; serverTime: number }> {
    const results: SyncItemEntity[] = [];
    let ts = this.now();

    for (const entry of batch) {
      if (!entry.deleted && JSON.stringify(entry.data).length > MAX_ITEM_JSON_BYTES) {
        throw new ValidationError('El tamaño de los metadatos excede el límite permitido');
      }
      const existing = await this.syncRepo.findById(entry.id);
      if (existing && existing.ownerId !== ownerId) {
        throw new ForbiddenError('No tienes permiso para modificar este elemento');
      }

      ts = Math.max(ts + 1, this.now());
      const saved = await this.syncRepo.upsert({
        id: entry.id,
        ownerId,
        kind: entry.kind,
        data: entry.deleted ? {} : entry.data,
        updatedAt: ts,
        deleted: entry.deleted,
      });

      if (entry.deleted && entry.kind === 'docs') {
        await this.blobs.delete(ownerId, entry.id);
      }

      results.push(saved);
    }

    return { items: results, serverTime: ts };
  }
}
