import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import type { INestApplication, Type } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { hash } from '@node-rs/argon2';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/configure-app.js';
import type { Role } from '../src/generated/prisma/client.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

export const TEST_PASSWORD = 'correct-horse-battery';

export interface TestApp {
  app: INestApplication;
  server: Server;
  prisma: PrismaService;
}

export async function createTestApp(controllers: Type[] = []): Promise<TestApp> {
  const moduleRef = await Test.createTestingModule({
    imports: [AppModule],
    controllers,
  }).compile();
  const app = moduleRef.createNestApplication();
  configureApp(app);
  await app.init();
  return { app, server: app.getHttpServer() as Server, prisma: app.get(PrismaService) };
}

/** Every user is unique, because the append-only audit log prevents cleaning up between tests. */
export async function createUser(
  prisma: PrismaService,
  overrides: { role?: Role; isActive?: boolean; managerId?: string } = {},
) {
  const key = randomUUID();
  return prisma.user.create({
    data: {
      employeeCode: `T-${key}`,
      email: `${key}@test.example`,
      fullName: 'Test User',
      passwordHash: await hash(TEST_PASSWORD),
      ...overrides,
    },
  });
}
