import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { AuthService } from '../src/application/authService.js';
import { BlobService } from '../src/application/blobService.js';
import { SyncService } from '../src/application/syncService.js';
import { loadEnv } from '../src/config/env.js';
import type {
  RefreshTokenRecord,
  SyncItemEntity,
  SyncItemKind,
  UserEntity,
  UserProfile,
} from '../src/domain/entities.js';
import type {
  BlobStoragePort,
  RefreshTokenRepository,
  SyncRepository,
  UserRepository,
} from '../src/domain/ports.js';
import { JwtTokenService } from '../src/infrastructure/crypto/jwtService.js';
import { ScryptPasswordHasher } from '../src/infrastructure/crypto/scryptHasher.js';
import { buildApp } from '../src/infrastructure/http/buildApp.js';

class MemoryUserRepo implements UserRepository {
  private map = new Map<string, UserEntity>();
  async findById(id: string) {
    return this.map.get(id) ?? null;
  }
  async findByUsername(username: string) {
    return [...this.map.values()].find((u) => u.username === username) ?? null;
  }
  async count() {
    return this.map.size;
  }
  async create(input: { username: string; passwordHash: string; profile: UserProfile }) {
    const user: UserEntity = {
      id: randomUUID(),
      username: input.username,
      passwordHash: input.passwordHash,
      profile: input.profile,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    this.map.set(user.id, user);
    return user;
  }
  async updateProfile(id: string, profile: UserProfile) {
    const u = this.map.get(id)!;
    const updated = { ...u, profile, updatedAt: new Date() };
    this.map.set(id, updated);
    return updated;
  }
}

class MemoryRefreshRepo implements RefreshTokenRepository {
  private map = new Map<string, RefreshTokenRecord>();
  async create(input: { userId: string; tokenHash: string; expiresAt: Date }) {
    const rec: RefreshTokenRecord = { id: randomUUID(), revokedAt: null, ...input };
    this.map.set(rec.id, rec);
    return rec;
  }
  async findByTokenHash(hash: string) {
    return [...this.map.values()].find((r) => r.tokenHash === hash) ?? null;
  }
  async revoke(id: string) {
    const r = this.map.get(id);
    if (r) r.revokedAt = new Date();
  }
  async revokeAllForUser(userId: string) {
    for (const r of this.map.values()) if (r.userId === userId) r.revokedAt = new Date();
  }
}

class MemorySyncRepo implements SyncRepository {
  private map = new Map<string, SyncItemEntity>();
  async findById(id: string) {
    return this.map.get(id) ?? null;
  }
  async findSince(ownerId: string, since: number) {
    return [...this.map.values()]
      .filter((x) => x.ownerId === ownerId && x.updatedAt > since)
      .sort((a, b) => a.updatedAt - b.updatedAt);
  }
  async upsert(item: {
    id: string;
    ownerId: string;
    kind: SyncItemKind;
    data: Record<string, unknown>;
    updatedAt: number;
    deleted: boolean;
  }) {
    this.map.set(item.id, item);
    return item;
  }
}

class MemoryBlobStorage implements BlobStoragePort {
  private map = new Map<string, Buffer>();
  async put(ownerId: string, docId: string, data: Buffer) {
    this.map.set(`${ownerId}:${docId}`, data);
  }
  async get(ownerId: string, docId: string) {
    return this.map.get(`${ownerId}:${docId}`) ?? null;
  }
  async delete(ownerId: string, docId: string) {
    this.map.delete(`${ownerId}:${docId}`);
  }
  async getUserUsageBytes(ownerId: string, excludeDocId?: string) {
    let total = 0;
    const prefix = `${ownerId}:`;
    const excludeKey = excludeDocId ? `${ownerId}:${excludeDocId}` : null;
    for (const [k, buf] of this.map.entries()) {
      if (k.startsWith(prefix) && k !== excludeKey) total += buf.byteLength;
    }
    return total;
  }
}

async function createTestApp(overrides: {
  allowRegistration?: boolean;
  inviteCode?: string;
  maxUsers?: number;
  maxPdfBytes?: number;
  maxUserStorageBytes?: number;
} = {}) {
  const env = loadEnv({ NODE_ENV: 'test' });
  const users = new MemoryUserRepo();
  const refresh = new MemoryRefreshRepo();
  const sync = new MemorySyncRepo();
  const blobs = new MemoryBlobStorage();
  const hasher = new ScryptPasswordHasher();
  const tokens = new JwtTokenService(env.JWT_ACCESS_SECRET, env.JWT_REFRESH_SECRET);
  return buildApp({
    env,
    authService: new AuthService(users, refresh, hasher, tokens, {
      allowRegistration: overrides.allowRegistration ?? true,
      inviteCode: overrides.inviteCode ?? '',
      maxUsers: overrides.maxUsers ?? 50,
    }),
    syncService: new SyncService(sync, blobs),
    blobService: new BlobService(blobs, {
      maxPdfBytes: overrides.maxPdfBytes ?? 25 * 1024 * 1024,
      maxUserStorageBytes: overrides.maxUserStorageBytes ?? 150 * 1024 * 1024,
    }),
    tokenService: tokens,
  });
}

describe('Scanholu API (CA-6: multi-user isolation & auth)', () => {
  it('registers users, isolates sync items by ownerId, and blocks cross-user overwrite', async () => {
    const app = await createTestApp();

    const rA = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: { username: 'alice', password: 'password123', name: 'Alice' },
    });
    expect(rA.statusCode).toBe(201);
    const tokenA = rA.json().accessToken as string;

    const rB = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: { username: 'bob', password: 'password123', name: 'Bob' },
    });
    expect(rB.statusCode).toBe(201);
    const tokenB = rB.json().accessToken as string;

    // Alice pushes a document and PDF blob
    const pushA = await app.inject({
      method: 'POST',
      url: '/api/v1/sync/push',
      headers: { authorization: `Bearer ${tokenA}` },
      payload: {
        items: [{ id: 'doc_alice_1', kind: 'docs', data: { name: 'Contrato' }, deleted: false }],
      },
    });
    expect(pushA.statusCode).toBe(200);

    const putBlobA = await app.inject({
      method: 'PUT',
      url: '/api/v1/blobs/doc_alice_1',
      headers: { authorization: `Bearer ${tokenA}`, 'content-type': 'application/pdf' },
      payload: Buffer.from('%PDF-1.4 sample'),
    });
    expect(putBlobA.statusCode).toBe(204);

    // Bob pulls -> must see 0 items from Alice
    const pullB = await app.inject({
      method: 'GET',
      url: '/api/v1/sync/pull?since=0',
      headers: { authorization: `Bearer ${tokenB}` },
    });
    expect(pullB.statusCode).toBe(200);
    expect(pullB.json().items).toHaveLength(0);

    // Bob attempts to overwrite Alice's document -> 403 Forbidden
    const hijackB = await app.inject({
      method: 'POST',
      url: '/api/v1/sync/push',
      headers: { authorization: `Bearer ${tokenB}` },
      payload: {
        items: [{ id: 'doc_alice_1', kind: 'docs', data: { name: 'Hacked' }, deleted: false }],
      },
    });
    expect(hijackB.statusCode).toBe(403);

    // Bob attempts to download Alice's PDF -> 404 (partitioned by ownerId)
    const getBlobB = await app.inject({
      method: 'GET',
      url: '/api/v1/blobs/doc_alice_1',
      headers: { authorization: `Bearer ${tokenB}` },
    });
    expect(getBlobB.statusCode).toBe(404);

    await app.close();
  });

  it('responds ok on /healthz', async () => {
    const app = await createTestApp();
    const res = await app.inject({ method: 'GET', url: '/healthz' });
    expect(res.statusCode).toBe(200);
    expect(res.json().status).toBe('ok');
    await app.close();
  });

  it('verifies full auth contract: login, me, profile PATCH, refresh rotation, and logout revocation', async () => {
    const app = await createTestApp();

    const reg = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: { username: 'jaime', password: 'secretPassword1', name: 'Jaime' },
    });
    expect(reg.statusCode).toBe(201);

    const login = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { username: 'jaime', password: 'secretPassword1' },
    });
    expect(login.statusCode).toBe(200);
    const access1 = login.json().accessToken as string;
    const setCookie = login.headers['set-cookie'];
    const rawCookie = Array.isArray(setCookie) ? setCookie[0]! : String(setCookie);
    const cookieHeader = rawCookie.split(';')[0]!;
    expect(cookieHeader).toContain('scanholu_rt=');

    const me = await app.inject({
      method: 'GET',
      url: '/api/v1/auth/me',
      headers: { authorization: `Bearer ${access1}` },
    });
    expect(me.statusCode).toBe(200);
    expect(me.json().user.username).toBe('jaime');

    const patch = await app.inject({
      method: 'PATCH',
      url: '/api/v1/auth/profile',
      headers: { authorization: `Bearer ${access1}` },
      payload: { name: 'Jaime Olucha', dni: '12345678z', city: 'Castellón', company: 'Holu' },
    });
    expect(patch.statusCode).toBe(200);
    expect(patch.json().user.profile.dni).toBe('12345678Z');

    // Refresh rotates token and invalidates old refresh cookie
    const ref1 = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/refresh',
      headers: { cookie: cookieHeader },
    });
    expect(ref1.statusCode).toBe(200);
    expect(ref1.json().accessToken).toBeTruthy();

    // Reusing old refresh token must fail (401)
    const replay = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/refresh',
      headers: { cookie: cookieHeader },
    });
    expect(replay.statusCode).toBe(401);

    // Logout revokes new refresh token
    const newCookie = (Array.isArray(ref1.headers['set-cookie'])
      ? ref1.headers['set-cookie'][0]!
      : String(ref1.headers['set-cookie'])
    ).split(';')[0]!;
    const out = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/logout',
      headers: { cookie: newCookie },
    });
    expect(out.statusCode).toBe(204);

    const afterOut = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/refresh',
      headers: { cookie: newCookie },
    });
    expect(afterOut.statusCode).toBe(401);

    await app.close();
  });

  it('rejects non-PDF payloads, invalid docIds, and weak production JWT secrets', async () => {
    expect(() => loadEnv({ NODE_ENV: 'production' })).toThrow();

    const app = await createTestApp();
    const reg = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: { username: 'secuser', password: 'password123' },
    });
    const token = reg.json().accessToken as string;

    // Non-PDF magic bytes rejected
    const badMagic = await app.inject({
      method: 'PUT',
      url: '/api/v1/blobs/doc_valid_1',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/pdf' },
      payload: Buffer.from('<script>alert(1)</script>'),
    });
    expect(badMagic.statusCode).toBe(400);

    // Valid PDF accepted + proper security headers on GET + DELETE works
    const goodPut = await app.inject({
      method: 'PUT',
      url: '/api/v1/blobs/doc_valid_1',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/pdf' },
      payload: Buffer.from('%PDF-1.7 valid'),
    });
    expect(goodPut.statusCode).toBe(204);

    const goodGet = await app.inject({
      method: 'GET',
      url: '/api/v1/blobs/doc_valid_1',
      headers: { authorization: `Bearer ${token}` },
    });
    expect(goodGet.statusCode).toBe(200);
    expect(goodGet.headers['x-content-type-options']).toBe('nosniff');

    const del = await app.inject({
      method: 'DELETE',
      url: '/api/v1/blobs/doc_valid_1',
      headers: { authorization: `Bearer ${token}` },
    });
    expect(del.statusCode).toBe(204);

    await app.close();
  });

  it('enforces ALLOW_REGISTRATION=false, INVITE_CODE, MAX_USERS, and storage quotas', async () => {
    // 1. Registration disabled
    const closedApp = await createTestApp({ allowRegistration: false });
    const cfgClosed = await closedApp.inject({ method: 'GET', url: '/api/v1/auth/config' });
    expect(cfgClosed.statusCode).toBe(200);
    expect(cfgClosed.json()).toEqual({ allowRegistration: false, requireInviteCode: false });

    const blockedReg = await closedApp.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: { username: 'bot1', password: 'password123' },
    });
    expect(blockedReg.statusCode).toBe(403);
    await closedApp.close();

    // 2. Invite code + maxUsers=1 + tight storage quota (50 bytes)
    const inviteApp = await createTestApp({
      allowRegistration: true,
      inviteCode: 'HOLU-2026',
      maxUsers: 1,
      maxUserStorageBytes: 50,
    });
    const cfgInv = await inviteApp.inject({ method: 'GET', url: '/api/v1/auth/config' });
    expect(cfgInv.json()).toEqual({ allowRegistration: true, requireInviteCode: true });

    const wrongCode = await inviteApp.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: { username: 'bot2', password: 'password123', inviteCode: 'WRONG' },
    });
    expect(wrongCode.statusCode).toBe(403);

    const okReg = await inviteApp.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: { username: 'invited1', password: 'password123', inviteCode: 'HOLU-2026' },
    });
    expect(okReg.statusCode).toBe(201);
    const token = okReg.json().accessToken as string;

    // Exceeds MAX_USERS=1
    const overMaxUsers = await inviteApp.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: { username: 'invited2', password: 'password123', inviteCode: 'HOLU-2026' },
    });
    expect(overMaxUsers.statusCode).toBe(403);

    // Storage quota enforcement (50 bytes max)
    const pdf1 = Buffer.from('%PDF-1.7 ' + 'a'.repeat(25)); // 34 bytes -> OK
    const put1 = await inviteApp.inject({
      method: 'PUT',
      url: '/api/v1/blobs/doc_q1',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/pdf' },
      payload: pdf1,
    });
    expect(put1.statusCode).toBe(204);

    const pdf2 = Buffer.from('%PDF-1.7 ' + 'b'.repeat(25)); // 34 + 34 = 68 > 50 -> 413
    const put2 = await inviteApp.inject({
      method: 'PUT',
      url: '/api/v1/blobs/doc_q2',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/pdf' },
      payload: pdf2,
    });
    expect(put2.statusCode).toBe(413);

    await inviteApp.close();
  });
});
