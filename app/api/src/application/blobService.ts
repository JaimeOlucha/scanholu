import { NotFoundError, ValidationError } from '../domain/errors.js';
import type { BlobStoragePort } from '../domain/ports.js';

const SAFE_ID_RE = /^[a-zA-Z0-9_-]{4,80}$/;
const MAX_PDF_BYTES = 50 * 1024 * 1024; // 50 MB

export class BlobService {
  constructor(private readonly storage: BlobStoragePort) {}

  private assertSafeId(docId: string): void {
    if (!SAFE_ID_RE.test(docId)) {
      throw new ValidationError('Identificador de documento inválido');
    }
  }

  async putPdf(ownerId: string, docId: string, data: Buffer): Promise<void> {
    this.assertSafeId(docId);
    if (!data.byteLength || data.byteLength > MAX_PDF_BYTES) {
      throw new ValidationError('Tamaño de PDF no permitido');
    }
    const header = data.subarray(0, 5).toString('ascii');
    if (header !== '%PDF-') {
      throw new ValidationError('El archivo debe ser un PDF válido');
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
