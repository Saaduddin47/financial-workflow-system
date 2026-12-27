import { Controller, Get } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Roles } from '../src/auth/auth.decorators.js';
import { createTestApp, createUser, TEST_PASSWORD, type TestApp } from './test-app.js';

@Controller('test-only')
class FinanceOnlyController {
  @Roles('FINANCE', 'ADMIN')
  @Get('finance')
  read(): { ok: boolean } {
    return { ok: true };
  }
}

let ctx: TestApp;

beforeAll(async () => {
  ctx = await createTestApp([FinanceOnlyController]);
});

afterAll(async () => {
  await ctx?.app.close();
});

function login(email: string, password = TEST_PASSWORD) {
  return request(ctx.server).post('/api/auth/login').send({ email, password });
}

function refreshCookie(response: request.Response): string {
  const cookies = response.headers['set-cookie'] as unknown as string[];
  return cookies[0]!.split(';')[0]!;
}

function refresh(cookie: string) {
  return request(ctx.server).post('/api/auth/refresh').set('Cookie', cookie);
}

describe('login', () => {
  it('returns a session without exposing the password hash', async () => {
    const user = await createUser(ctx.prisma);
    const response = await login(user.email.toUpperCase());

    expect(response.status).toBe(200);
    expect(response.body.user.id).toBe(user.id);
    expect(response.text).not.toContain('passwordHash');
    expect(String(response.headers['set-cookie'])).toMatch(/HttpOnly.*SameSite=Strict/i);
  });

  it('gives the same error for an unknown email, a wrong password and an inactive user', async () => {
    const active = await createUser(ctx.prisma);
    const inactive = await createUser(ctx.prisma, { isActive: false });
    const responses = [
      await login('nobody@test.example'),
      await login(active.email, 'wrong-password'),
      await login(inactive.email),
    ];

    for (const response of responses) {
      expect(response.status).toBe(401);
      expect(response.body).toEqual(responses[0]!.body);
    }
  });

  it('rejects malformed input', async () => {
    expect((await login('not-an-email')).status).toBe(400);
  });

  it('records successful and failed attempts in the audit log', async () => {
    const user = await createUser(ctx.prisma);
    await login(user.email, 'wrong-password');
    await login(user.email);

    const entries = await ctx.prisma.auditLog.findMany({
      where: { entityId: user.id },
      orderBy: { createdAt: 'asc' },
    });
    expect(entries.map((entry) => entry.action)).toEqual(['auth.login_failed', 'auth.login']);
  });
});

describe('access control', () => {
  it('requires a valid token', async () => {
    expect((await request(ctx.server).get('/api/auth/me')).status).toBe(401);
    const forged = await request(ctx.server).get('/api/auth/me').auth('forged', { type: 'bearer' });
    expect(forged.status).toBe(401);
  });

  it('stops working immediately when the user is deactivated', async () => {
    const user = await createUser(ctx.prisma);
    const { accessToken } = (await login(user.email)).body;
    const me = () => request(ctx.server).get('/api/auth/me').auth(accessToken, { type: 'bearer' });

    expect((await me()).status).toBe(200);
    await ctx.prisma.user.update({ where: { id: user.id }, data: { isActive: false } });
    expect((await me()).status).toBe(401);
  });

  it.each([
    ['EMPLOYEE', 403],
    ['MANAGER', 403],
    ['FINANCE', 200],
    ['ADMIN', 200],
  ] as const)('limits a finance route for %s (%i)', async (role, status) => {
    const user = await createUser(ctx.prisma, { role });
    const { accessToken } = (await login(user.email)).body;
    const response = await request(ctx.server)
      .get('/api/test-only/finance')
      .auth(accessToken, { type: 'bearer' });
    expect(response.status).toBe(status);
  });
});

describe('refresh tokens', () => {
  it('rotates, and ends the whole session when an old token is reused', async () => {
    const user = await createUser(ctx.prisma);
    const first = refreshCookie(await login(user.email));

    const rotated = await refresh(first);
    expect(rotated.status).toBe(200);
    const second = refreshCookie(rotated);
    expect(second).not.toBe(first);

    expect((await refresh(first)).status).toBe(401);
    expect((await refresh(second)).status).toBe(401);
  });

  it('lets only one of several simultaneous requests use a token', async () => {
    const user = await createUser(ctx.prisma);
    const cookie = refreshCookie(await login(user.email));
    const statuses = (await Promise.all([1, 2, 3, 4].map(() => refresh(cookie)))).map(
      (response) => response.status,
    );
    expect(statuses.filter((status) => status === 200)).toHaveLength(1);
  });

  it('cannot be used after signing out', async () => {
    const user = await createUser(ctx.prisma);
    const cookie = refreshCookie(await login(user.email));
    const logout = await request(ctx.server).post('/api/auth/logout').set('Cookie', cookie);
    expect(logout.status).toBe(204);
    expect((await refresh(cookie)).status).toBe(401);
  });
});

describe('audit log', () => {
  it('cannot be changed or deleted', async () => {
    const user = await createUser(ctx.prisma);
    await login(user.email);
    const where = { entityId: user.id };

    await expect(
      ctx.prisma.auditLog.updateMany({ where, data: { action: 'tampered' } }),
    ).rejects.toThrow(/append-only/);
    await expect(ctx.prisma.auditLog.deleteMany({ where })).rejects.toThrow(/append-only/);
    expect(await ctx.prisma.auditLog.count({ where })).toBe(1);
  });
});

describe('health', () => {
  it('reports ready without signing in', async () => {
    expect((await request(ctx.server).get('/api/health/ready')).status).toBe(200);
  });
});
