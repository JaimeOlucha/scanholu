import { type DBSchema, type IDBPDatabase, openDB } from 'idb';
import type { DocumentRecord } from '../../entities/document/model';
import type { SignatureRecord } from '../../entities/signature/model';

export interface BlobRecord {
  id: string;
  data: ArrayBuffer;
}

export interface OutboxRecord {
  id: string;
  owner: string;
  kind: 'docs' | 'sigs';
  deleted: boolean;
  updatedAt: number;
}

interface ScanholuDB extends DBSchema {
  docs: { key: string; value: DocumentRecord };
  sigs: { key: string; value: SignatureRecord };
  blobs: { key: string; value: BlobRecord };
  outbox: { key: string; value: OutboxRecord };
}

let dbPromise: Promise<IDBPDatabase<ScanholuDB>> | null = null;

function getDb(): Promise<IDBPDatabase<ScanholuDB>> {
  if (!dbPromise) {
    dbPromise = openDB<ScanholuDB>('scanholu', 2, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('docs')) db.createObjectStore('docs', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('sigs')) db.createObjectStore('sigs', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('blobs')) db.createObjectStore('blobs', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('outbox')) db.createObjectStore('outbox', { keyPath: 'id' });
      },
    });
  }
  return dbPromise;
}

export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (navigator.storage && typeof navigator.storage.persist === 'function') {
      return await navigator.storage.persist();
    }
  } catch {
    // ignore
  }
  return false;
}

export const localDb = {
  async getAllDocs(): Promise<DocumentRecord[]> {
    return (await getDb()).getAll('docs');
  },
  async getDoc(id: string): Promise<DocumentRecord | undefined> {
    return (await getDb()).get('docs', id);
  },
  async putDoc(doc: DocumentRecord): Promise<void> {
    await (await getDb()).put('docs', doc);
  },
  async delDoc(id: string): Promise<void> {
    await (await getDb()).delete('docs', id);
  },

  async getAllSigs(): Promise<SignatureRecord[]> {
    return (await getDb()).getAll('sigs');
  },
  async getSig(id: string): Promise<SignatureRecord | undefined> {
    return (await getDb()).get('sigs', id);
  },
  async putSig(sig: SignatureRecord): Promise<void> {
    await (await getDb()).put('sigs', sig);
  },
  async delSig(id: string): Promise<void> {
    await (await getDb()).delete('sigs', id);
  },

  async getBlob(id: string): Promise<BlobRecord | undefined> {
    return (await getDb()).get('blobs', id);
  },
  async putBlob(rec: BlobRecord): Promise<void> {
    await (await getDb()).put('blobs', rec);
  },
  async delBlob(id: string): Promise<void> {
    await (await getDb()).delete('blobs', id);
  },

  async getAllOutbox(): Promise<OutboxRecord[]> {
    return (await getDb()).getAll('outbox');
  },
  async putOutbox(rec: OutboxRecord): Promise<void> {
    await (await getDb()).put('outbox', rec);
  },
  async delOutbox(id: string): Promise<void> {
    await (await getDb()).delete('outbox', id);
  },
};
