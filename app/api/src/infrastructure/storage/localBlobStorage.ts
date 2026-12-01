import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, resolve, sep } from 'node:path';
import { ForbiddenError } from '../../domain/errors.js';
import type { BlobStoragePort } from '../../domain/ports.js';

const SAFE_SEG = /^[a-zA-Z0-9_-]{4,80}$/;

export class LocalBlobStorage implements BlobStoragePort {
  private readonly baseDir: string;

  constructor(storageDir: string) {
    this.baseDir = resolve(storageDir);
  }

  private resolveSafePath(ownerId: string, docId: string): string {
    if (!SAFE_SEG.test(ownerId) || !SAFE_SEG.test(docId)) {
      throw new ForbiddenError('Identificador de archivo no permitido');
    }
    const ownerDir = resolve(this.baseDir, ownerId);
    const fullPath = resolve(ownerDir, `${docId}.pdf`);
    if (!fullPath.startsWith(this.baseDir + sep) || !fullPath.startsWith(ownerDir + sep)) {
      throw new ForbiddenError('Ruta de archivo no permitida');
    }
    return fullPath;
  }

  async put(ownerId: string, docId: string, data: Buffer): Promise<void> {
    const target = this.resolveSafePath(ownerId, docId);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, data);
  }

  async get(ownerId: string, docId: string): Promise<Buffer | null> {
    const target = this.resolveSafePath(ownerId, docId);
    try {
      return await readFile(target);
    } catch {
      return null;
    }
  }

  async delete(ownerId: string, docId: string): Promise<void> {
    const target = this.resolveSafePath(ownerId, docId);
    await rm(target, { force: true });
  }
}
