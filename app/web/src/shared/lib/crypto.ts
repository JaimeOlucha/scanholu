const randBytes = (n: number) => crypto.getRandomValues(new Uint8Array(n));
const toB64 = (buf: ArrayBuffer | Uint8Array) =>
  btoa(String.fromCharCode(...(buf instanceof Uint8Array ? buf : new Uint8Array(buf))));
const fromB64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

export function generateSalt(): string {
  return toB64(randBytes(16));
}

export async function pbkdf2Hash(secret: string, salt: string, iterations = 120000): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: new TextEncoder().encode(salt), iterations, hash: 'SHA-256' },
    key,
    256,
  );
  return toB64(bits);
}

export async function hashPin(pin: string, salt: string): Promise<string> {
  return pbkdf2Hash(`scanholu-pin:${pin}`, salt, 100000);
}

export const biometricAuth = {
  async available(): Promise<boolean> {
    try {
      return Boolean(
        window.PublicKeyCredential &&
          (await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()),
      );
    } catch {
      return false;
    }
  },
  async register(): Promise<string> {
    const cred = (await navigator.credentials.create({
      publicKey: {
        challenge: randBytes(32),
        rp: { name: 'Scanholu' },
        user: { id: randBytes(16), name: 'scanholu', displayName: 'Scanholu' },
        pubKeyCredParams: [
          { type: 'public-key', alg: -7 },
          { type: 'public-key', alg: -257 },
        ],
        authenticatorSelection: {
          authenticatorAttachment: 'platform',
          userVerification: 'required',
          residentKey: 'discouraged',
        },
        timeout: 60000,
      },
    })) as PublicKeyCredential | null;
    if (!cred) throw new Error('Biometría cancelada');
    return toB64(cred.rawId);
  },
  async verify(credId: string): Promise<boolean> {
    await navigator.credentials.get({
      publicKey: {
        challenge: randBytes(32),
        allowCredentials: [{ type: 'public-key', id: fromB64(credId) }],
        userVerification: 'required',
        timeout: 60000,
      },
    });
    return true;
  },
};
