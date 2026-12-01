import { PrismaClient } from '@prisma/client';
import { AuthService } from './application/authService.js';
import { BlobService } from './application/blobService.js';
import { SyncService } from './application/syncService.js';
import { loadEnv } from './config/env.js';
import { JwtTokenService } from './infrastructure/crypto/jwtService.js';
import { ScryptPasswordHasher } from './infrastructure/crypto/scryptHasher.js';
import { buildApp } from './infrastructure/http/buildApp.js';
import {
  PrismaRefreshTokenRepository,
  PrismaSyncRepository,
  PrismaUserRepository,
} from './infrastructure/prisma/repositories.js';
import { LocalBlobStorage } from './infrastructure/storage/localBlobStorage.js';

async function main() {
  const env = loadEnv();
  const prisma = new PrismaClient();
  await prisma.$connect();

  const userRepo = new PrismaUserRepository(prisma);
  const refreshRepo = new PrismaRefreshTokenRepository(prisma);
  const syncRepo = new PrismaSyncRepository(prisma);
  const blobStorage = new LocalBlobStorage(env.STORAGE_DIR);
  const hasher = new ScryptPasswordHasher();
  const tokenService = new JwtTokenService(env.JWT_ACCESS_SECRET, env.JWT_REFRESH_SECRET);

  const app = await buildApp({
    env,
    authService: new AuthService(userRepo, refreshRepo, hasher, tokenService),
    syncService: new SyncService(syncRepo, blobStorage),
    blobService: new BlobService(blobStorage),
    tokenService,
  });

  const shutdown = async () => {
    await app.close();
    await prisma.$disconnect();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  await app.listen({ port: env.API_PORT, host: env.API_HOST });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
