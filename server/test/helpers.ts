import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as bcrypt from 'bcryptjs';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { setupApp } from '../src/setup-app';
import { PrismaService } from '../src/database/prisma.service';

export const PASSWORD = 'Test-Pass-12345';

export async function createApp() {
  const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = mod.createNestApplication();
  setupApp(app);
  await app.init();
  return { app, prisma: app.get(PrismaService) };
}

export async function makeClinic(prisma: PrismaService, tag: string) {
  const clinic = await prisma.clinic.create({ data: { name: `Clinic ${tag}`, slug: `${tag}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}` } });
  await prisma.clinicSetting.create({ data: { clinicId: clinic.id, clinicName: clinic.name } });
  return clinic;
}

export async function makeUser(prisma: PrismaService, clinicId: string, role: 'SUPER_ADMIN' | 'CLINIC_ADMIN' | 'RECEPTIONIST' | 'DOCTOR', tag = 'u') {
  const email = `${tag}-${role.toLowerCase()}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}@test.local`;
  const user = await prisma.user.create({ data: { clinicId, email, name: `${tag} ${role}`, role, passwordHash: await bcrypt.hash(PASSWORD, 4) } });
  return { ...user, email };
}

/** Logs in and returns a supertest agent that keeps the HttpOnly cookies. */
export async function login(app: INestApplication, email: string, password = PASSWORD) {
  const agent = request.agent(app.getHttpServer());
  const res = await agent.post('/api/auth/login').send({ email, password });
  return { agent, res };
}
