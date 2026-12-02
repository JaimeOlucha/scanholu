import { Prisma, PrismaClient, SyncItemKind as PrismaKind } from '@prisma/client';
import type {
  RefreshTokenRecord,
  SyncItemEntity,
  SyncItemKind,
  UserEntity,
  UserProfile,
} from '../../domain/entities.js';
import type {
  RefreshTokenRepository,
  SyncRepository,
  UserRepository,
} from '../../domain/ports.js';

function toDomainKind(kind: PrismaKind): SyncItemKind {
  return kind === PrismaKind.DOCS ? 'docs' : 'sigs';
}

function toPrismaKind(kind: SyncItemKind): PrismaKind {
  return kind === 'docs' ? PrismaKind.DOCS : PrismaKind.SIGS;
}

function asProfile(raw: Prisma.JsonValue): UserProfile {
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    return raw as unknown as UserProfile;
  }
  return {};
}

function asRecord(raw: Prisma.JsonValue): Record<string, unknown> {
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    return raw as Record<string, unknown>;
  }
  return {};
}

export class PrismaUserRepository implements UserRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async findById(id: string): Promise<UserEntity | null> {
    const row = await this.prisma.user.findUnique({ where: { id } });
    return row ? { ...row, profile: asProfile(row.profile) } : null;
  }

  async findByUsername(username: string): Promise<UserEntity | null> {
    const row = await this.prisma.user.findUnique({ where: { username } });
    return row ? { ...row, profile: asProfile(row.profile) } : null;
  }

  async count(): Promise<number> {
    return this.prisma.user.count();
  }

  async create(input: {
    username: string;
    passwordHash: string;
    profile: UserProfile;
  }): Promise<UserEntity> {
    const row = await this.prisma.user.create({
      data: {
        username: input.username,
        passwordHash: input.passwordHash,
        profile: input.profile as Prisma.InputJsonValue,
      },
    });
    return { ...row, profile: asProfile(row.profile) };
  }

  async updateProfile(id: string, profile: UserProfile): Promise<UserEntity> {
    const row = await this.prisma.user.update({
      where: { id },
      data: { profile: profile as Prisma.InputJsonValue },
    });
    return { ...row, profile: asProfile(row.profile) };
  }
}

export class PrismaRefreshTokenRepository implements RefreshTokenRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async create(input: {
    userId: string;
    tokenHash: string;
    expiresAt: Date;
  }): Promise<RefreshTokenRecord> {
    return this.prisma.refreshToken.create({ data: input });
  }

  async findByTokenHash(tokenHash: string): Promise<RefreshTokenRecord | null> {
    return this.prisma.refreshToken.findUnique({ where: { tokenHash } });
  }

  async revoke(id: string): Promise<void> {
    await this.prisma.refreshToken.update({
      where: { id },
      data: { revokedAt: new Date() },
    });
  }

  async revokeAllForUser(userId: string): Promise<void> {
    await this.prisma.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }
}

export class PrismaSyncRepository implements SyncRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async findById(id: string): Promise<SyncItemEntity | null> {
    const row = await this.prisma.syncItem.findUnique({ where: { id } });
    if (!row) return null;
    return {
      id: row.id,
      ownerId: row.ownerId,
      kind: toDomainKind(row.kind),
      data: asRecord(row.data),
      updatedAt: Number(row.updatedAt),
      deleted: row.deleted,
    };
  }

  async findSince(ownerId: string, since: number): Promise<SyncItemEntity[]> {
    const rows = await this.prisma.syncItem.findMany({
      where: {
        ownerId,
        updatedAt: { gt: BigInt(since) },
      },
      orderBy: { updatedAt: 'asc' },
    });
    return rows.map((row) => ({
      id: row.id,
      ownerId: row.ownerId,
      kind: toDomainKind(row.kind),
      data: asRecord(row.data),
      updatedAt: Number(row.updatedAt),
      deleted: row.deleted,
    }));
  }

  async upsert(item: {
    id: string;
    ownerId: string;
    kind: SyncItemKind;
    data: Record<string, unknown>;
    updatedAt: number;
    deleted: boolean;
  }): Promise<SyncItemEntity> {
    const row = await this.prisma.syncItem.upsert({
      where: { id: item.id },
      create: {
        id: item.id,
        ownerId: item.ownerId,
        kind: toPrismaKind(item.kind),
        data: item.data as Prisma.InputJsonValue,
        updatedAt: BigInt(item.updatedAt),
        deleted: item.deleted,
      },
      update: {
        data: item.data as Prisma.InputJsonValue,
        updatedAt: BigInt(item.updatedAt),
        deleted: item.deleted,
      },
    });
    return {
      id: row.id,
      ownerId: row.ownerId,
      kind: toDomainKind(row.kind),
      data: asRecord(row.data),
      updatedAt: Number(row.updatedAt),
      deleted: row.deleted,
    };
  }
}
