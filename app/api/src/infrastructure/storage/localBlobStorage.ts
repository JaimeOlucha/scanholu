import { mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, resolve, sep } from 'node:path';
import { ForbiddenError } from '../../domain/errors.js';
import type { BlobStoragePort } from '../../domain/ports.js';

const SAFE_SEG = /^[a-zA-Z0-9_-]{4,80}$/;

export class LocalBlobStorage implements BlobStoragePort {
  private readonly baseDir: string;

  constructor(storageDir: string) {
    this.baseDir = resolve(storageDir);
  }

  private resolveOwnerDir(ownerId: string): string {
    if (!SAFE_SEG.test(ownerId)) {
      throw new ForbiddenError('Identificador de propietario no permitido');
    }
    const ownerDir = resolve(this.baseDir, ownerId);
    if (!ownerDir.startsWith(this.baseDir + sep)) {
      throw new ForbiddenError('Ruta de propietario no permitida');
    }
    return ownerDir;
  }

  private resolveSafePath(ownerId: string, docId: string): string {
    if (!SAFE_SEG.test(docId)) {
      throw new ForbiddenError('Identificador de archivo no permitido');
    }
    const ownerDir = this.resolveOwnerDir(ownerId);
    const fullPath = resolve(ownerDir, `${docId}.pdf`);
    if (!fullPath.startsWith(ownerDir + sep)) {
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

  async getUserUsageBytes(ownerId: string, excludeDocId?: string): Promise<number> {
    const ownerDir = this.resolveOwnerDir(ownerId);
    const excludeFile = excludeDocId ? `${excludeDocId}.pdf` : null;
    try {
      const entries = await readdir(ownerDir);
      let total = 0;
      for (const name of entries) {
        if (excludeFile && name === excludeFile) continue;
        const info = await stat(resolve(ownerDir, name)).catch(() => null);
        if (info?.isFile()) total += info.size;
      }
      return total;
    } catch {
      return 0;
    }
  }
}
