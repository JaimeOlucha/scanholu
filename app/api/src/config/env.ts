import { z } from 'zod';

const boolString = z
  .union([z.boolean(), z.string()])
  .transform((v) => {
    if (typeof v === 'boolean') return v;
    const norm = v.trim().toLowerCase();
    return norm !== 'false' && norm !== '0' && norm !== 'no' && norm !== 'off';
  });

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  API_PORT: z.coerce.number().int().positive().default(3000),
  API_HOST: z.string().default('0.0.0.0'),
  WEB_ORIGIN: z.string().default('http://localhost:5173'),
  DATABASE_URL: z.string().min(1).default('postgresql://scanholu:dev@localhost:5432/scanholu'),
  JWT_ACCESS_SECRET: z.string().min(16).default('scanholu_dev_access_secret_key_32chars'),
  JWT_REFRESH_SECRET: z.string().min(16).default('scanholu_dev_refresh_secret_key_32chars'),
  STORAGE_DIR: z.string().default('./data/pdfs'),
  ALLOW_REGISTRATION: boolString.default(true),
  INVITE_CODE: z.string().default(''),
  MAX_USERS: z.coerce.number().int().min(0).default(50),
  MAX_USER_STORAGE_MB: z.coerce.number().int().min(0).default(150),
  MAX_PDF_SIZE_MB: z.coerce.number().int().min(1).max(100).default(25),
});

export type AppEnv = z.infer<typeof envSchema>;

export function loadEnv(source: Record<string, string | undefined> = process.env): AppEnv {
  const parsed = envSchema.parse(source);
  if (parsed.NODE_ENV === 'production') {
    if (
      parsed.JWT_ACCESS_SECRET.includes('dev_') ||
      parsed.JWT_REFRESH_SECRET.includes('dev_') ||
      parsed.JWT_ACCESS_SECRET.length < 32 ||
      parsed.JWT_REFRESH_SECRET.length < 32
    ) {
      throw new Error('Production requires strong JWT_ACCESS_SECRET and JWT_REFRESH_SECRET (>= 32 chars)');
    }
  }
  return parsed;
}
