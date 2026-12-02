import { timingSafeEqual } from 'node:crypto';
import type { AuthTokens, PublicUser, UserEntity, UserProfile } from '../domain/entities.js';
import {
  ConflictError,
  ForbiddenError,
  UnauthorizedError,
  ValidationError,
} from '../domain/errors.js';
import type {
  PasswordHasher,
  RefreshTokenRepository,
  TokenService,
  UserRepository,
} from '../domain/ports.js';

const USERNAME_RE = /^[a-zA-Z0-9._-]{3,32}$/;

export interface AuthPolicy {
  allowRegistration: boolean;
  inviteCode: string;
  maxUsers: number;
}

function constantTimeMatch(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

function toPublicUser(user: UserEntity): PublicUser {
  return {
    id: user.id,
    username: user.username,
    profile: user.profile,
  };
}

export class AuthService {
  private readonly policy: AuthPolicy;

  constructor(
    private readonly users: UserRepository,
    private readonly refreshTokens: RefreshTokenRepository,
    private readonly hasher: PasswordHasher,
    private readonly tokens: TokenService,
    policy?: Partial<AuthPolicy>,
  ) {
    this.policy = {
      allowRegistration: policy?.allowRegistration ?? true,
      inviteCode: (policy?.inviteCode ?? '').trim(),
      maxUsers: policy?.maxUsers ?? 0,
    };
  }

  getPublicConfig(): { allowRegistration: boolean; requireInviteCode: boolean } {
    return {
      allowRegistration: this.policy.allowRegistration,
      requireInviteCode: this.policy.allowRegistration && this.policy.inviteCode.length > 0,
    };
  }

  async register(input: {
    username: string;
    password: string;
    name?: string;
    inviteCode?: string;
  }): Promise<{ user: PublicUser; tokens: AuthTokens }> {
    if (!this.policy.allowRegistration) {
      throw new ForbiddenError('El registro de nuevas cuentas está desactivado');
    }
    if (this.policy.inviteCode.length > 0) {
      const provided = (input.inviteCode ?? '').trim();
      if (!provided || !constantTimeMatch(provided, this.policy.inviteCode)) {
        throw new ForbiddenError('Código de invitación inválido');
      }
    }
    if (this.policy.maxUsers > 0) {
      const currentCount = await this.users.count();
      if (currentCount >= this.policy.maxUsers) {
        throw new ForbiddenError('Se ha alcanzado el límite máximo de cuentas en este servidor');
      }
    }

    const username = input.username.trim().toLowerCase();
    if (!USERNAME_RE.test(username)) {
      throw new ValidationError('Usuario: mínimo 3 caracteres (letras, números, punto o guion)');
    }
    if (input.password.length < 6) {
      throw new ValidationError('La contraseña debe tener al menos 6 caracteres');
    }

    const existing = await this.users.findByUsername(username);
    if (existing) {
      throw new ConflictError('Ese usuario ya existe. Inicia sesión.');
    }

    const passwordHash = await this.hasher.hash(input.password);
    const user = await this.users.create({
      username,
      passwordHash,
      profile: { name: (input.name ?? '').trim() },
    });

    const tokens = await this.issueTokens(user);
    return { user: toPublicUser(user), tokens };
  }

  async login(input: {
    username: string;
    password: string;
  }): Promise<{ user: PublicUser; tokens: AuthTokens }> {
    const username = input.username.trim().toLowerCase();
    const user = await this.users.findByUsername(username);
    if (!user) {
      throw new UnauthorizedError('Usuario o contraseña incorrectos');
    }

    const ok = await this.hasher.verify(input.password, user.passwordHash);
    if (!ok) {
      throw new UnauthorizedError('Usuario o contraseña incorrectos');
    }

    const tokens = await this.issueTokens(user);
    return { user: toPublicUser(user), tokens };
  }

  async refresh(rawRefreshToken: string): Promise<{ user: PublicUser; tokens: AuthTokens }> {
    const tokenHash = this.tokens.hashRefreshToken(rawRefreshToken);
    const record = await this.refreshTokens.findByTokenHash(tokenHash);
    if (!record || record.revokedAt || record.expiresAt.getTime() <= Date.now()) {
      throw new UnauthorizedError('Sesión expirada');
    }

    const user = await this.users.findById(record.userId);
    if (!user) {
      throw new UnauthorizedError('Usuario no encontrado');
    }

    await this.refreshTokens.revoke(record.id);
    const tokens = await this.issueTokens(user);
    return { user: toPublicUser(user), tokens };
  }

  async logout(rawRefreshToken?: string, userId?: string): Promise<void> {
    if (rawRefreshToken) {
      const record = await this.refreshTokens.findByTokenHash(
        this.tokens.hashRefreshToken(rawRefreshToken),
      );
      if (record) await this.refreshTokens.revoke(record.id);
    } else if (userId) {
      await this.refreshTokens.revokeAllForUser(userId);
    }
  }

  async getMe(userId: string): Promise<PublicUser> {
    const user = await this.users.findById(userId);
    if (!user) throw new UnauthorizedError('Sesión inválida');
    return toPublicUser(user);
  }

  async updateProfile(userId: string, profile: UserProfile): Promise<PublicUser> {
    const cleanProfile: UserProfile = {
      name: profile.name?.trim() ?? '',
      dni: profile.dni?.trim().toUpperCase() ?? '',
      city: profile.city?.trim() ?? '',
      company: profile.company?.trim() ?? '',
    };
    const user = await this.users.updateProfile(userId, cleanProfile);
    return toPublicUser(user);
  }

  private async issueTokens(user: UserEntity): Promise<AuthTokens> {
    const accessToken = await this.tokens.signAccessToken({
      sub: user.id,
      username: user.username,
    });
    const refresh = this.tokens.generateRefreshToken();
    await this.refreshTokens.create({
      userId: user.id,
      tokenHash: refresh.hash,
      expiresAt: refresh.expiresAt,
    });
    return {
      accessToken,
      refreshToken: refresh.raw,
      refreshExpiresAt: refresh.expiresAt,
    };
  }
}
