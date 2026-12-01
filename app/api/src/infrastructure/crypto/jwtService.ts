import { createHash, randomBytes } from 'node:crypto';
import { SignJWT, jwtVerify } from 'jose';
import { UnauthorizedError } from '../../domain/errors.js';
import type { TokenService } from '../../domain/ports.js';

const ACCESS_TTL = '15m';
const REFRESH_DAYS = 30;

export class JwtTokenService implements TokenService {
  private readonly accessSecret: Uint8Array;
  private readonly refreshSecret: string;

  constructor(accessSecret: string, refreshSecret: string) {
    this.accessSecret = new TextEncoder().encode(accessSecret);
    this.refreshSecret = refreshSecret;
  }

  async signAccessToken(payload: { sub: string; username: string }): Promise<string> {
    return new SignJWT({ username: payload.username })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(payload.sub)
      .setIssuedAt()
      .setExpirationTime(ACCESS_TTL)
      .sign(this.accessSecret);
  }

  async verifyAccessToken(token: string): Promise<{ sub: string; username: string }> {
    try {
      const { payload } = await jwtVerify(token, this.accessSecret);
      if (!payload.sub || typeof payload.username !== 'string') {
        throw new UnauthorizedError('Token inválido');
      }
      return { sub: payload.sub, username: payload.username };
    } catch {
      throw new UnauthorizedError('Token inválido o expirado');
    }
  }

  generateRefreshToken(): { raw: string; hash: string; expiresAt: Date } {
    const raw = randomBytes(48).toString('base64url');
    const hash = this.hashRefreshToken(raw);
    const expiresAt = new Date(Date.now() + REFRESH_DAYS * 24 * 60 * 60 * 1000);
    return { raw, hash, expiresAt };
  }

  hashRefreshToken(raw: string): string {
    return createHash('sha256').update(`${this.refreshSecret}:${raw}`).digest('hex');
  }
}
