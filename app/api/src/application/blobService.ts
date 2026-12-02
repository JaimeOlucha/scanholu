import { DomainError, NotFoundError, ValidationError } from '../domain/errors.js';
import type { BlobStoragePort } from '../domain/ports.js';

const SAFE_ID_RE = /^[a-zA-Z0-9_-]{4,80}$/;

export interface BlobQuotaOptions {
  maxPdfBytes: number;
  maxUserStorageBytes: number; // 0 = unlimited
}

export class BlobService {
  private readonly quota: BlobQuotaOptions;

  constructor(
    private readonly storage: BlobStoragePort,
    quota?: Partial<BlobQuotaOptions>,
  ) {
    this.quota = {
      maxPdfBytes: quota?.maxPdfBytes ?? 25 * 1024 * 1024,
      maxUserStorageBytes: quota?.maxUserStorageBytes ?? 150 * 1024 * 1024,
    };
  }

  private assertSafeId(docId: string): void {
    if (!SAFE_ID_RE.test(docId)) {
      throw new ValidationError('Identificador de documento inválido');
    }
  }

  async putPdf(ownerId: string, docId: string, data: Buffer): Promise<void> {
    this.assertSafeId(docId);
    if (!data.byteLength || data.byteLength > this.quota.maxPdfBytes) {
      throw new ValidationError('Tamaño de PDF no permitido');
    }
    const header = data.subarray(0, 5).toString('ascii');
    if (header !== '%PDF-') {
      throw new ValidationError('El archivo debe ser un PDF válido');
    }
    if (this.quota.maxUserStorageBytes > 0) {
      const used = await this.storage.getUserUsageBytes(ownerId, docId);
      if (used + data.byteLength > this.quota.maxUserStorageBytes) {
        throw new DomainError(
          'Has alcanzado el límite de almacenamiento de tu cuenta',
          413,
          'STORAGE_QUOTA_EXCEEDED',
        );
      }
    }
    await this.storage.put(ownerId, docId, data);
  }

  async getPdf(ownerId: string, docId: string): Promise<Buffer> {
    this.assertSafeId(docId);
    const buf = await this.storage.get(ownerId, docId);
    if (!buf) throw new NotFoundError('Documento PDF no encontrado');
    return buf;
  }

  async deletePdf(ownerId: string, docId: string): Promise<void> {
    this.assertSafeId(docId);
    await this.storage.delete(ownerId, docId);
  }
}
