import type { DocumentRecord } from '../../entities/document/model';
import type { SignatureRecord } from '../../entities/signature/model';
import type { AccountInfo, UserProfile } from '../../entities/user/model';
import { generateSalt, pbkdf2Hash } from '../lib/crypto';
import { uid } from '../lib/format';
import { localDb, requestPersistentStorage } from './indexeddb';

export type SyncState = 'idle' | 'syncing' | 'synced' | 'offline' | 'local';

interface LocalAccountRecord {
  id: string;
  username: string;
  salt: string;
  hash: string;
  profile: Partial<UserProfile>;
  createdAt: number;
}

const LOCAL_ACCOUNTS_KEY = 'scanholu.localAccounts';
const LOCAL_SESSION_KEY = 'scanholu.localSession';
const API_BASE = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/+$/, '') || '';

function readLocalAccounts(): Record<string, LocalAccountRecord> {
  try {
    return JSON.parse(localStorage.getItem(LOCAL_ACCOUNTS_KEY) || '{}') as Record<
      string,
      LocalAccountRecord
    >;
  } catch {
    return {};
  }
}

function writeLocalAccounts(accounts: Record<string, LocalAccountRecord>): void {
  localStorage.setItem(LOCAL_ACCOUNTS_KEY, JSON.stringify(accounts));
}

class SyncEngine {
  private accessToken: string | null = null;
  private account: AccountInfo | null = null;
  private apiAvailable = false;
  private authConfig = { allowRegistration: true, requireInviteCode: false };
  private state: SyncState = 'local';
  private listeners = new Set<(s: SyncState) => void>();

  onState(fn: (s: SyncState) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit(s: SyncState): void {
    this.state = s;
    this.listeners.forEach((f) => f(s));
  }

  get currentAccount(): AccountInfo | null {
    return this.account;
  }

  get syncState(): SyncState {
    return this.state;
  }

  get isLocalMode(): boolean {
    return !this.apiAvailable || this.account?.mode === 'local';
  }

  get registrationConfig(): { allowRegistration: boolean; requireInviteCode: boolean } {
    return this.authConfig;
  }

  get apiHost(): string {
    if (!this.apiAvailable || !API_BASE) return '';
    try {
      return new URL(API_BASE, window.location.origin).host;
    } catch {
      return API_BASE;
    }
  }

  async init(): Promise<AccountInfo | null> {
    if (API_BASE) {
      try {
        const res = await fetch(`${API_BASE}/auth/refresh`, {
          method: 'POST',
          credentials: 'include',
        });
        const isJson = res.headers.get('content-type')?.includes('application/json') ?? false;
        this.apiAvailable = isJson && res.status !== 404 && res.status < 500;
        if (this.apiAvailable) {
          const cfgRes = await fetch(`${API_BASE}/auth/config`).catch(() => null);
          if (cfgRes?.ok) {
            const cfg = (await cfgRes.json().catch(() => null)) as {
              allowRegistration?: boolean;
              requireInviteCode?: boolean;
            } | null;
            if (cfg) {
              this.authConfig = {
                allowRegistration: cfg.allowRegistration ?? true,
                requireInviteCode: cfg.requireInviteCode ?? false,
              };
            }
          }
        }
        if (this.apiAvailable && res.ok) {
          const data = (await res.json()) as {
            user: { id: string; username: string; profile: Partial<UserProfile> };
            accessToken: string;
          };
          this.accessToken = data.accessToken;
          this.account = {
            id: data.user.id,
            username: data.user.username,
            profile: data.user.profile ?? {},
            mode: 'api',
          };
          this.emit('idle');
          return this.account;
        }
      } catch {
        this.apiAvailable = false;
      }
    }

    // Fallback to local session
    const localId = localStorage.getItem(LOCAL_SESSION_KEY);
    if (localId) {
      const found = Object.values(readLocalAccounts()).find((a) => a.id === localId);
      if (found) {
        this.account = {
          id: found.id,
          username: found.username,
          profile: found.profile ?? {},
          mode: 'local',
        };
        this.emit('local');
        return this.account;
      }
    }

    this.emit(this.apiAvailable ? 'idle' : 'local');
    return null;
  }

  private async apiFetch(path: string, init: RequestInit = {}): Promise<Response> {
    const headers = new Headers(init.headers);
    if (this.accessToken) headers.set('Authorization', `Bearer ${this.accessToken}`);
    let res = await fetch(`${API_BASE}${path}`, {
      ...init,
      headers,
      credentials: 'include',
    });
    if (res.status === 401 && this.account?.mode === 'api') {
      const refreshed = await fetch(`${API_BASE}/auth/refresh`, {
        method: 'POST',
        credentials: 'include',
      });
      if (refreshed.ok) {
        const payload = (await refreshed.json()) as { accessToken: string };
        this.accessToken = payload.accessToken;
        headers.set('Authorization', `Bearer ${this.accessToken}`);
        res = await fetch(`${API_BASE}${path}`, { ...init, headers, credentials: 'include' });
      }
    }
    return res;
  }

  async signUp(
    username: string,
    password: string,
    name: string,
    inviteCode?: string,
  ): Promise<AccountInfo> {
    const cleanUser = username.trim();
    if (this.apiAvailable && API_BASE) {
      const res = await fetch(`${API_BASE}/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          username: cleanUser,
          password,
          name: name.trim(),
          ...(inviteCode?.trim() ? { inviteCode: inviteCode.trim() } : {}),
        }),
      });
      const body = (await res.json().catch(() => ({}))) as {
        user?: { id: string; username: string; profile: Partial<UserProfile> };
        accessToken?: string;
        error?: string;
      };
      if (!res.ok || !body.user || !body.accessToken) {
        throw new Error(body.error || 'No se pudo crear la cuenta');
      }
      this.accessToken = body.accessToken;
      this.account = {
        id: body.user.id,
        username: body.user.username,
        profile: body.user.profile ?? {},
        mode: 'api',
      };
      this.emit('synced');
      return this.account;
    }

    // Local-first mode
    const all = readLocalAccounts();
    const key = cleanUser.toLowerCase();
    if (all[key]) throw new Error('Ese usuario ya existe. Inicia sesión.');
    const salt = generateSalt();
    const hash = await pbkdf2Hash(password, salt);
    const id = uid();
    all[key] = {
      id,
      username: cleanUser,
      salt,
      hash,
      profile: { name: name.trim() },
      createdAt: Date.now(),
    };
    writeLocalAccounts(all);
    localStorage.setItem(LOCAL_SESSION_KEY, id);
    this.account = { id, username: cleanUser, profile: { name: name.trim() }, mode: 'local' };
    this.emit('local');
    return this.account;
  }

  async signIn(username: string, password: string): Promise<AccountInfo> {
    const cleanUser = username.trim();
    if (this.apiAvailable && API_BASE) {
      const res = await fetch(`${API_BASE}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ username: cleanUser, password }),
      });
      const body = (await res.json().catch(() => ({}))) as {
        user?: { id: string; username: string; profile: Partial<UserProfile> };
        accessToken?: string;
        error?: string;
      };
      if (!res.ok || !body.user || !body.accessToken) {
        throw new Error(body.error || 'Usuario o contraseña incorrectos');
      }
      this.accessToken = body.accessToken;
      this.account = {
        id: body.user.id,
        username: body.user.username,
        profile: body.user.profile ?? {},
        mode: 'api',
      };
      this.emit('idle');
      return this.account;
    }

    const all = readLocalAccounts();
    const rec = all[cleanUser.toLowerCase()];
    if (!rec || (await pbkdf2Hash(password, rec.salt)) !== rec.hash) {
      throw new Error('Usuario o contraseña incorrectos');
    }
    localStorage.setItem(LOCAL_SESSION_KEY, rec.id);
    this.account = {
      id: rec.id,
      username: rec.username,
      profile: rec.profile ?? {},
      mode: 'local',
    };
    this.emit('local');
    return this.account;
  }

  async signOut(): Promise<void> {
    const prev = this.account;
    if (prev?.mode === 'api' && API_BASE) {
      await fetch(`${API_BASE}/auth/logout`, { method: 'POST', credentials: 'include' }).catch(
        () => {},
      );
      // Clear local cached copies for cloud accounts on shared devices
      const allDocs = (await localDb.getAllDocs()).filter((d) => d.owner === prev.id);
      for (const d of allDocs) {
        await localDb.delBlob(d.blobId);
        await localDb.delDoc(d.id);
      }
      const allSigs = (await localDb.getAllSigs()).filter((s) => s.owner === prev.id);
      for (const s of allSigs) await localDb.delSig(s.id);
      const out = (await localDb.getAllOutbox()).filter((o) => o.owner === prev.id);
      for (const o of out) await localDb.delOutbox(o.id);
      localStorage.removeItem(`scanholu.pull.${prev.id}`);
    }
    localStorage.removeItem(LOCAL_SESSION_KEY);
    this.accessToken = null;
    this.account = null;
    this.emit(this.apiAvailable ? 'idle' : 'local');
  }

  async saveProfile(profile: Partial<UserProfile>): Promise<void> {
    if (!this.account) return;
    if (this.account.mode === 'local') {
      const all = readLocalAccounts();
      const found = Object.values(all).find((a) => a.id === this.account?.id);
      if (found) {
        found.profile = { ...found.profile, ...profile };
        writeLocalAccounts(all);
        this.account = { ...this.account, profile: found.profile };
      }
      return;
    }
    await this.apiFetch('/auth/profile', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(profile),
    }).catch(() => {});
  }

  async saveDocument(
    meta: Omit<DocumentRecord, 'id' | 'blobId' | 'size' | 'createdAt' | 'updatedAt' | 'sync'>,
    bytes: Uint8Array,
    existingId?: string,
  ): Promise<DocumentRecord> {
    const blobId = uid();
    const buf = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
    await localDb.putBlob({ id: blobId, data: buf });
    const now = Date.now();
    const rec: DocumentRecord = {
      ...meta,
      id: existingId ?? uid(),
      blobId,
      size: bytes.byteLength,
      createdAt: now,
      updatedAt: now,
      sync: this.account?.mode === 'api' ? 'pending' : 'local',
    };
    await localDb.putDoc(rec);
    void requestPersistentStorage();

    if (this.account?.mode === 'api') {
      await localDb.putOutbox({
        id: rec.id,
        owner: rec.owner,
        kind: 'docs',
        deleted: false,
        updatedAt: now,
      });
      void this.sync();
    }
    return rec;
  }

  async updateDocument(doc: DocumentRecord): Promise<DocumentRecord> {
    const now = Date.now();
    const updated: DocumentRecord = {
      ...doc,
      updatedAt: now,
      sync: this.account?.mode === 'api' ? 'pending' : 'local',
    };
    await localDb.putDoc(updated);
    if (this.account?.mode === 'api') {
      await localDb.putOutbox({
        id: updated.id,
        owner: updated.owner,
        kind: 'docs',
        deleted: false,
        updatedAt: now,
      });
      void this.sync();
    }
    return updated;
  }

  async removeDocument(doc: DocumentRecord): Promise<void> {
    await localDb.delBlob(doc.blobId);
    await localDb.delDoc(doc.id);
    if (this.account?.mode === 'api') {
      await localDb.putOutbox({
        id: doc.id,
        owner: doc.owner,
        kind: 'docs',
        deleted: true,
        updatedAt: Date.now(),
      });
      void this.sync();
    }
  }

  async getDocumentBytes(doc: DocumentRecord): Promise<Uint8Array> {
    const blob = await localDb.getBlob(doc.blobId);
    if (blob) return new Uint8Array(blob.data);
    if (this.account?.mode === 'api') {
      const res = await this.apiFetch(`/blobs/${encodeURIComponent(doc.id)}`);
      if (!res.ok) throw new Error('No se pudo descargar el PDF');
      const buf = await res.arrayBuffer();
      await localDb.putBlob({ id: doc.blobId || doc.id, data: buf });
      return new Uint8Array(buf);
    }
    throw new Error('Archivo local no encontrado');
  }

  async saveSignature(sig: SignatureRecord): Promise<SignatureRecord> {
    const now = Date.now();
    const rec: SignatureRecord = {
      ...sig,
      updatedAt: now,
      sync: this.account?.mode === 'api' ? 'pending' : 'local',
    };
    await localDb.putSig(rec);
    if (this.account?.mode === 'api') {
      await localDb.putOutbox({
        id: rec.id,
        owner: rec.owner,
        kind: 'sigs',
        deleted: false,
        updatedAt: now,
      });
      void this.sync();
    }
    return rec;
  }

  async removeSignature(sig: SignatureRecord): Promise<void> {
    await localDb.delSig(sig.id);
    if (this.account?.mode === 'api') {
      await localDb.putOutbox({
        id: sig.id,
        owner: sig.owner,
        kind: 'sigs',
        deleted: true,
        updatedAt: Date.now(),
      });
      void this.sync();
    }
  }

  async sync(): Promise<void> {
    if (!this.account || this.account.mode !== 'api' || !API_BASE) {
      this.emit('local');
      return;
    }
    this.emit('syncing');
    try {
      const owner = this.account.id;
      const outbox = (await localDb.getAllOutbox()).filter((o) => o.owner === owner);
      const batch: Array<{
        id: string;
        kind: 'docs' | 'sigs';
        data: Record<string, unknown>;
        deleted: boolean;
      }> = [];

      for (const entry of outbox) {
        if (entry.deleted) {
          batch.push({ id: entry.id, kind: entry.kind, data: {}, deleted: true });
          continue;
        }
        if (entry.kind === 'docs') {
          const doc = await localDb.getDoc(entry.id);
          if (!doc) continue;
          if (doc.uploaded !== doc.blobId) {
            const blob = await localDb.getBlob(doc.blobId);
            if (blob) {
              const up = await this.apiFetch(`/blobs/${encodeURIComponent(doc.id)}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/pdf' },
                body: new Blob([blob.data], { type: 'application/pdf' }),
              });
              if (!up.ok) throw new Error('Error subiendo PDF');
            }
          }
          const payload = { ...doc, uploaded: doc.blobId };
          delete payload.sync;
          batch.push({ id: doc.id, kind: 'docs', data: payload, deleted: false });
        } else {
          const sig = await localDb.getSig(entry.id);
          if (!sig) continue;
          const payload = { ...sig };
          delete payload.sync;
          batch.push({ id: sig.id, kind: 'sigs', data: payload, deleted: false });
        }
      }

      if (batch.length > 0) {
        const pushRes = await this.apiFetch('/sync/push', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ items: batch }),
        });
        if (!pushRes.ok) throw new Error('Error al sincronizar cambios');
        for (const entry of outbox) {
          await localDb.delOutbox(entry.id);
          if (!entry.deleted && entry.kind === 'docs') {
            const cur = await localDb.getDoc(entry.id);
            if (cur) await localDb.putDoc({ ...cur, uploaded: cur.blobId, sync: 'synced' });
          } else if (!entry.deleted && entry.kind === 'sigs') {
            const cur = await localDb.getSig(entry.id);
            if (cur) await localDb.putSig({ ...cur, sync: 'synced' });
          }
        }
      }

      // Pull incremental
      const pullKey = `scanholu.pull.${owner}`;
      const since = Number(localStorage.getItem(pullKey) || 0);
      const pullRes = await this.apiFetch(`/sync/pull?since=${since}`);
      if (!pullRes.ok) throw new Error('Error descargando cambios');
      const pulled = (await pullRes.json()) as {
        items: Array<{
          id: string;
          kind: 'docs' | 'sigs';
          data: Record<string, unknown>;
          updatedAt: number;
          deleted: boolean;
        }>;
      };

      let maxTs = since;
      for (const row of pulled.items) {
        maxTs = Math.max(maxTs, row.updatedAt);
        if (row.kind === 'docs') {
          const local = await localDb.getDoc(row.id);
          if (row.deleted) {
            if (local) {
              await localDb.delBlob(local.blobId);
              await localDb.delDoc(row.id);
            }
          } else if (!local || local.updatedAt < row.updatedAt) {
            const remoteDoc = row.data as unknown as DocumentRecord;
            await localDb.putDoc({
              ...remoteDoc,
              owner,
              updatedAt: row.updatedAt,
              sync: 'synced',
              blobId: local?.blobId || remoteDoc.blobId || row.id,
              uploaded: local?.uploaded ?? remoteDoc.blobId,
            });
          }
        } else {
          const local = await localDb.getSig(row.id);
          if (row.deleted) {
            if (local) await localDb.delSig(row.id);
          } else if (!local || local.updatedAt < row.updatedAt) {
            const remoteSig = row.data as unknown as SignatureRecord;
            await localDb.putSig({
              ...remoteSig,
              owner,
              updatedAt: row.updatedAt,
              sync: 'synced',
            });
          }
        }
      }
      localStorage.setItem(pullKey, String(maxTs));
      this.emit('synced');
    } catch {
      this.emit('offline');
    }
  }
}

export const syncEngine = new SyncEngine();
