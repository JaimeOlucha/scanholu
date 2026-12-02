import cookie from '@fastify/cookie';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import Fastify, { type FastifyInstance, type FastifyRequest } from 'fastify';
import { ZodError, z } from 'zod';
import type { AuthService } from '../../application/authService.js';
import type { BlobService } from '../../application/blobService.js';
import type { SyncService } from '../../application/syncService.js';
import type { AppEnv } from '../../config/env.js';
import { DomainError, UnauthorizedError } from '../../domain/errors.js';
import type { TokenService } from '../../domain/ports.js';

export interface AppDependencies {
  env: AppEnv;
  authService: AuthService;
  syncService: SyncService;
  blobService: BlobService;
  tokenService: TokenService;
}

declare module 'fastify' {
  interface FastifyRequest {
    authUser?: { sub: string; username: string };
  }
}

const REFRESH_COOKIE = 'scanholu_rt';

const registerBodySchema = z.object({
  username: z.string().min(3).max(32),
  password: z.string().min(6).max(128),
  name: z.string().max(120).optional(),
  inviteCode: z.string().max(128).optional(),
});

const loginBodySchema = z.object({
  username: z.string().min(1).max(64),
  password: z.string().min(1).max(128),
});

const profileBodySchema = z.object({
  name: z.string().max(120).optional(),
  dni: z.string().max(32).optional(),
  city: z.string().max(80).optional(),
  company: z.string().max(120).optional(),
});

const pushBodySchema = z.object({
  items: z
    .array(
      z.object({
        id: z.string().min(1).max(100),
        kind: z.enum(['docs', 'sigs']),
        data: z.record(z.unknown()).default({}),
        deleted: z.boolean().default(false),
      }),
    )
    .max(200),
});

export async function buildApp(deps: AppDependencies): Promise<FastifyInstance> {
  const app = Fastify({
    logger: deps.env.NODE_ENV !== 'test',
    trustProxy: true,
    bodyLimit: 52 * 1024 * 1024,
  });

  await app.register(helmet, { contentSecurityPolicy: false });
  await app.register(cors, {
    origin: deps.env.WEB_ORIGIN.split(',').map((s) => s.trim()),
    credentials: true,
  });
  await app.register(cookie);
  await app.register(rateLimit, {
    max: 120,
    timeWindow: '1 minute',
  });

  // Accept raw PDF binary uploads on /api/v1/blobs/:docId
  app.addContentTypeParser('application/pdf', { parseAs: 'buffer' }, (_req, body, done) => {
    done(null, body);
  });

  app.setErrorHandler((err, _req, reply) => {
    if (err instanceof DomainError) {
      return reply.status(err.statusCode).send({ error: err.message, code: err.code });
    }
    if (err instanceof ZodError) {
      return reply.status(400).send({
        error: err.issues[0]?.message ?? 'Datos inválidos',
        code: 'VALIDATION_ERROR',
      });
    }
    app.log.error(err);
    return reply.status(500).send({ error: 'Error interno del servidor', code: 'INTERNAL_ERROR' });
  });

  const requireAuth = async (req: FastifyRequest) => {
    const header = req.headers.authorization;
    if (!header?.startsWith('Bearer ')) {
      throw new UnauthorizedError('Token requerido');
    }
    const token = header.slice('Bearer '.length).trim();
    req.authUser = await deps.tokenService.verifyAccessToken(token);
  };

  const setRefreshCookie = (
    reply: { setCookie: (name: string, val: string, opts: Record<string, unknown>) => unknown },
    token: string,
    expires: Date,
  ) => {
    reply.setCookie(REFRESH_COOKIE, token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: deps.env.NODE_ENV === 'production',
      path: '/api/v1/auth',
      expires,
    });
  };

  // Healthcheck
  app.get('/healthz', async () => ({ status: 'ok', service: 'scanholu-api' }));

  // Public auth capability flags (never exposes invite code or limits)
  app.get('/api/v1/auth/config', async () => deps.authService.getPublicConfig());

  // Auth routes (strict brute-force rate limiting)
  app.post(
    '/api/v1/auth/register',
    { config: { rateLimit: { max: 15, timeWindow: '1 minute' } } },
    async (req, reply) => {
      const body = registerBodySchema.parse(req.body);
      const { user, tokens } = await deps.authService.register(body);
      setRefreshCookie(reply, tokens.refreshToken, tokens.refreshExpiresAt);
      return reply.status(201).send({ user, accessToken: tokens.accessToken });
    },
  );

  app.post(
    '/api/v1/auth/login',
    { config: { rateLimit: { max: 15, timeWindow: '1 minute' } } },
    async (req, reply) => {
      const body = loginBodySchema.parse(req.body);
      const { user, tokens } = await deps.authService.login(body);
      setRefreshCookie(reply, tokens.refreshToken, tokens.refreshExpiresAt);
      return reply.send({ user, accessToken: tokens.accessToken });
    },
  );

  app.post('/api/v1/auth/refresh', async (req, reply) => {
    const raw = req.cookies[REFRESH_COOKIE];
    if (!raw) throw new UnauthorizedError('Sin sesión activa');
    const { user, tokens } = await deps.authService.refresh(raw);
    setRefreshCookie(reply, tokens.refreshToken, tokens.refreshExpiresAt);
    return reply.send({ user, accessToken: tokens.accessToken });
  });

  app.post('/api/v1/auth/logout', async (req, reply) => {
    const raw = req.cookies[REFRESH_COOKIE];
    await deps.authService.logout(raw);
    reply.clearCookie(REFRESH_COOKIE, { path: '/api/v1/auth' });
    return reply.status(204).send();
  });

  app.get('/api/v1/auth/me', { preHandler: requireAuth }, async (req) => {
    const user = await deps.authService.getMe(req.authUser!.sub);
    return { user };
  });

  app.patch('/api/v1/auth/profile', { preHandler: requireAuth }, async (req) => {
    const profile = profileBodySchema.parse(req.body);
    const user = await deps.authService.updateProfile(req.authUser!.sub, profile);
    return { user };
  });

  // Sync routes (strictly scoped to req.authUser.sub)
  app.get('/api/v1/sync/pull', { preHandler: requireAuth }, async (req) => {
    const query = req.query as { since?: string };
    const since = Number(query.since ?? 0);
    return deps.syncService.pull(req.authUser!.sub, since);
  });

  app.post('/api/v1/sync/push', { preHandler: requireAuth }, async (req) => {
    const body = pushBodySchema.parse(req.body);
    return deps.syncService.push(req.authUser!.sub, body.items);
  });

  // Private PDF blob storage (strictly scoped to req.authUser.sub)
  app.put('/api/v1/blobs/:docId', { preHandler: requireAuth }, async (req, reply) => {
    const { docId } = req.params as { docId: string };
    const buf = Buffer.isBuffer(req.body) ? req.body : Buffer.from([]);
    await deps.blobService.putPdf(req.authUser!.sub, docId, buf);
    return reply.status(204).send();
  });

  app.get('/api/v1/blobs/:docId', { preHandler: requireAuth }, async (req, reply) => {
    const { docId } = req.params as { docId: string };
    const buf = await deps.blobService.getPdf(req.authUser!.sub, docId);
    return reply
      .header('Content-Type', 'application/pdf')
      .header('Content-Disposition', `inline; filename="${docId}.pdf"`)
      .header('X-Content-Type-Options', 'nosniff')
      .header('Cache-Control', 'private, no-store')
      .send(buf);
  });

  app.delete('/api/v1/blobs/:docId', { preHandler: requireAuth }, async (req, reply) => {
    const { docId } = req.params as { docId: string };
    await deps.blobService.deletePdf(req.authUser!.sub, docId);
    return reply.status(204).send();
  });

  return app;
}
