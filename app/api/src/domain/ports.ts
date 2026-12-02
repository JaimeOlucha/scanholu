import type {
  RefreshTokenRecord,
  SyncItemEntity,
  SyncItemKind,
  UserEntity,
  UserProfile,
} from './entities.js';

export interface UserRepository {
  findById(id: string): Promise<UserEntity | null>;
  findByUsername(username: string): Promise<UserEntity | null>;
  count(): Promise<number>;
  create(input: { username: string; passwordHash: string; profile: UserProfile }): Promise<UserEntity>;
  updateProfile(id: string, profile: UserProfile): Promise<UserEntity>;
}

export interface RefreshTokenRepository {
  create(input: { userId: string; tokenHash: string; expiresAt: Date }): Promise<RefreshTokenRecord>;
  findByTokenHash(tokenHash: string): Promise<RefreshTokenRecord | null>;
  revoke(id: string): Promise<void>;
  revokeAllForUser(userId: string): Promise<void>;
}

export interface SyncRepository {
  findById(id: string): Promise<SyncItemEntity | null>;
  findSince(ownerId: string, since: number): Promise<SyncItemEntity[]>;
  upsert(item: {
    id: string;
    ownerId: string;
    kind: SyncItemKind;
    data: Record<string, unknown>;
    updatedAt: number;
    deleted: boolean;
  }): Promise<SyncItemEntity>;
}

export interface BlobStoragePort {
  put(ownerId: string, docId: string, data: Buffer): Promise<void>;
  get(ownerId: string, docId: string): Promise<Buffer | null>;
  delete(ownerId: string, docId: string): Promise<void>;
  getUserUsageBytes(ownerId: string, excludeDocId?: string): Promise<number>;
}

export interface PasswordHasher {
  hash(password: string): Promise<string>;
  verify(password: string, hash: string): Promise<boolean>;
}

export interface TokenService {
  signAccessToken(payload: { sub: string; username: string }): Promise<string>;
  verifyAccessToken(token: string): Promise<{ sub: string; username: string }>;
  generateRefreshToken(): { raw: string; hash: string; expiresAt: Date };
  hashRefreshToken(raw: string): string;
}
