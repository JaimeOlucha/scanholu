export interface UserProfile {
  name?: string;
  dni?: string;
  city?: string;
  company?: string;
}

export interface UserEntity {
  id: string;
  username: string;
  passwordHash: string;
  profile: UserProfile;
  createdAt: Date;
  updatedAt: Date;
}

export type SyncItemKind = 'docs' | 'sigs';

export interface SyncItemEntity {
  id: string;
  ownerId: string;
  kind: SyncItemKind;
  data: Record<string, unknown>;
  updatedAt: number;
  deleted: boolean;
}

export interface RefreshTokenRecord {
  id: string;
  userId: string;
  tokenHash: string;
  expiresAt: Date;
  revokedAt: Date | null;
}

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
  refreshExpiresAt: Date;
}

export interface PublicUser {
  id: string;
  username: string;
  profile: UserProfile;
}
