import type { NestExpressApplication } from '@nestjs/platform-express';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import express from 'express';
import { UPLOAD_DIR } from './uploads/uploads.controller';
import { sanitizeInput } from './common/utils/sanitize.middleware';

/** Shared by main.ts and e2e tests so tests exercise the real pipeline. */
export function setupApp(app: INestApplication) {
  const config = app.get(ConfigService);
  app.setGlobalPrefix('api');
  // CMS/blog bodies can exceed Express's 100 KB default; still bounded (per-field limits apply on top).
  (app as unknown as NestExpressApplication).useBodyParser('json', { limit: '1mb' });
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  // Uploaded images are public site assets (random filenames, validated image types only).
  app.use('/api/uploads', express.static(UPLOAD_DIR, { index: false, dotfiles: 'deny', maxAge: '1d' }));
  app.use(cookieParser());
  app.use(sanitizeInput);
  const origins = String(config.get('CORS_ORIGINS') ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  app.enableCors({ origin: origins, credentials: true, methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE'] });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  const trust = config.get('TRUST_PROXY');
  if (trust) (app.getHttpAdapter().getInstance() as any).set('trust proxy', trust === 'true' ? 1 : trust);
}

export function setupSwagger(app: INestApplication) {
  const doc = new DocumentBuilder().setTitle('Clinic Management API').setDescription('Multi-clinic admin + public booking API. Auth is cookie-based (HttpOnly access_token / refresh_token); every /admin route is clinic-scoped and permission-checked. Responses are wrapped as {success, data, meta?}.').setVersion('1.0').addCookieAuth('access_token').addBearerAuth().build();
  SwaggerModule.setup('api/docs', app, SwaggerModule.createDocument(app, doc));
}
