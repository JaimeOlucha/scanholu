import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import type { PasswordHasher } from '../../domain/ports.js';

const scryptAsync = promisify(scrypt);
const KEY_LEN = 64;

export class ScryptPasswordHasher implements PasswordHasher {
  async hash(password: string): Promise<string> {
    const salt = randomBytes(16).toString('hex');
    const derived = (await scryptAsync(password, salt, KEY_LEN)) as Buffer;
    return `scrypt$${salt}$${derived.toString('hex')}`;
  }

  async verify(password: string, storedHash: string): Promise<boolean> {
    const parts = storedHash.split('$');
    if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
    const [, salt, hex] = parts;
    if (!salt || !hex) return false;
    const derived = (await scryptAsync(password, salt, KEY_LEN)) as Buffer;
    const target = Buffer.from(hex, 'hex');
    if (derived.length !== target.length) return false;
    return timingSafeEqual(derived, target);
  }
}
