import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp, createUser, TEST_PASSWORD, type TestApp } from './test-app.js';

let ctx: TestApp;
let adminId: string;
let admin: string;

beforeAll(async () => {
  ctx = await createTestApp();
  const user = await createUser(ctx.prisma, { role: 'ADMIN' });
  adminId = user.id;
  admin = await tokenFor(user.email);
});

afterAll(async () => {
  await ctx?.app.close();
});

async function tokenFor(email: string, password = TEST_PASSWORD): Promise<string> {
  const response = await request(ctx.server).post('/api/auth/login').send({ email, password });
  return response.body.accessToken;
}

function call(method: 'get' | 'post' | 'patch', path: string, token: string, body?: object) {
  const pending = request(ctx.server)[method](`/api${path}`).auth(token, { type: 'bearer' });
  return body ? pending.send(body) : pending;
}

function uniqueCode(): string {
  return randomUUID().slice(0, 13).toUpperCase();
}

function newEmployee(overrides: object = {}) {
  const code = uniqueCode();
  return {
    employeeCode: code,
    email: `${code}@test.example`,
    fullName: 'New Person',
    phone: null,
    jobTitle: null,
    role: 'EMPLOYEE',
    departmentId: null,
    managerId: null,
    password: TEST_PASSWORD,
    ...overrides,
  };
}

async function newDepartment() {
  const code = uniqueCode();
  return (await call('post', '/departments', admin, { code, name: `Dept ${code}` })).body;
}

describe('access', () => {
  it.each(['EMPLOYEE', 'MANAGER', 'FINANCE'] as const)('%s cannot change people', async (role) => {
    const user = await createUser(ctx.prisma, { role });
    const token = await tokenFor(user.email);
    const responses = [
      await call('post', '/employees', token, newEmployee()),
      await call('patch', `/employees/${user.id}`, token, { role: 'ADMIN' }),
      await call('post', `/employees/${adminId}/password`, token, { password: TEST_PASSWORD }),
      await call('post', '/departments', token, { code: uniqueCode(), name: 'Nope' }),
    ];
    expect(responses.map((response) => response.status)).toEqual([403, 403, 403, 403]);
  });

  it('shows managers everyone below them and nobody else', async () => {
    const director = await createUser(ctx.prisma, { role: 'MANAGER' });
    const lead = await createUser(ctx.prisma, { role: 'MANAGER', managerId: director.id });
    const member = await createUser(ctx.prisma, { managerId: lead.id });
    const outsider = await createUser(ctx.prisma);
    const token = await tokenFor(director.email);

    const list = await call('get', '/employees', token);
    const ids = list.body.items.map((item: { id: string }) => item.id);
    expect(ids.sort()).toEqual([lead.id, member.id].sort());
    expect((await call('get', `/employees/${member.id}`, token)).status).toBe(200);
    expect((await call('get', `/employees/${outsider.id}`, token)).status).toBe(404);
  });

  it('does not let employees list the directory', async () => {
    const user = await createUser(ctx.prisma);
    expect((await call('get', '/employees', await tokenFor(user.email))).status).toBe(403);
  });
});

describe('employees', () => {
  it('creates an employee who can sign in, without returning the password hash', async () => {
    const department = await newDepartment();
    const input = newEmployee({ departmentId: department.id, managerId: adminId });
    const response = await call('post', '/employees', admin, input);

    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({
      department: { id: department.id },
      manager: { id: adminId },
    });
    expect(response.text).not.toMatch(/password/i);
    expect(await tokenFor(input.email)).toBeTruthy();
  });

  it('explains which value is already used', async () => {
    const input = newEmployee();
    await call('post', '/employees', admin, input);
    const sameEmail = await call('post', '/employees', admin, {
      ...newEmployee(),
      email: input.email,
    });
    const sameCode = await call('post', '/employees', admin, {
      ...newEmployee(),
      employeeCode: input.employeeCode,
    });
    expect([sameEmail.status, sameEmail.body.message]).toEqual([
      409,
      'This email address is already used',
    ]);
    expect([sameCode.status, sameCode.body.message]).toEqual([
      409,
      'This employee code is already used',
    ]);
  });

  it('only accepts active managers', async () => {
    const employee = await createUser(ctx.prisma);
    const inactive = await createUser(ctx.prisma, { role: 'MANAGER', isActive: false });
    for (const managerId of [employee.id, inactive.id]) {
      const response = await call('post', '/employees', admin, newEmployee({ managerId }));
      expect(response.status).toBe(400);
    }
  });

  it('rejects reporting loops, including simultaneous changes', async () => {
    const top = await createUser(ctx.prisma, { role: 'MANAGER' });
    const middle = await createUser(ctx.prisma, { role: 'MANAGER', managerId: top.id });
    const loop = await call('patch', `/employees/${top.id}`, admin, { managerId: middle.id });
    expect(loop.status).toBe(400);

    const a = await createUser(ctx.prisma, { role: 'MANAGER' });
    const b = await createUser(ctx.prisma, { role: 'MANAGER' });
    const statuses = await Promise.all([
      call('patch', `/employees/${a.id}`, admin, { managerId: b.id }).then((r) => r.status),
      call('patch', `/employees/${b.id}`, admin, { managerId: a.id }).then((r) => r.status),
    ]);
    expect(statuses.sort()).toEqual([200, 400]);
  });

  it('keeps managers in place while people report to them', async () => {
    const manager = await createUser(ctx.prisma, { role: 'MANAGER' });
    const report = await createUser(ctx.prisma, { managerId: manager.id });
    const path = `/employees/${manager.id}`;
    expect((await call('patch', path, admin, { isActive: false })).status).toBe(409);
    expect((await call('patch', path, admin, { role: 'EMPLOYEE' })).status).toBe(409);

    const moved = await call('patch', `/employees/${report.id}`, admin, { managerId: null });
    expect(moved.body.manager).toBeNull();
    expect((await call('patch', path, admin, { isActive: false })).status).toBe(200);
  });

  it('stops administrators from locking themselves out', async () => {
    const path = `/employees/${adminId}`;
    expect((await call('patch', path, admin, { role: 'EMPLOYEE' })).status).toBe(409);
    expect((await call('patch', path, admin, { isActive: false })).status).toBe(409);
  });

  it('records changes in the audit log without the password', async () => {
    const created = await call('post', '/employees', admin, newEmployee());
    await call('patch', `/employees/${created.body.id}`, admin, { jobTitle: 'Analyst' });
    await call('post', `/employees/${created.body.id}/password`, admin, {
      password: 'another-long-password',
    });
    const entries = await ctx.prisma.auditLog.findMany({
      where: { entityId: created.body.id },
      orderBy: { createdAt: 'asc' },
    });
    expect(entries.map((entry) => entry.action)).toEqual([
      'employee.created',
      'employee.updated',
      'employee.password_reset',
    ]);
    expect(JSON.stringify(entries)).not.toMatch(/argon2|another-long/);
  });

  it('searches and pages results', async () => {
    const marker = uniqueCode();
    for (const suffix of ['One', 'Two', 'Three']) {
      await call('post', '/employees', admin, newEmployee({ fullName: `${marker} ${suffix}` }));
    }
    const path = `/employees?search=${marker.toLowerCase()}&pageSize=2&page=2`;
    const response = await call('get', path, admin);
    expect(response.body.total).toBe(3);
    expect(response.body.items).toHaveLength(1);
    expect((await call('get', '/employees?pageSize=1000', admin)).status).toBe(400);
  });
});

describe('departments', () => {
  it('cannot be closed while active employees belong to it', async () => {
    const department = await newDepartment();
    const employee = await call(
      'post',
      '/employees',
      admin,
      newEmployee({ departmentId: department.id }),
    );
    const close = () => call('patch', `/departments/${department.id}`, admin, { isActive: false });

    expect((await close()).status).toBe(409);
    await call('patch', `/employees/${employee.body.id}`, admin, { isActive: false });
    expect((await close()).status).toBe(200);

    // Returning to a closed department is not allowed; returning without one is.
    const path = `/employees/${employee.body.id}`;
    expect((await call('patch', path, admin, { isActive: true })).status).toBe(400);
    const returned = await call('patch', path, admin, { isActive: true, departmentId: null });
    expect(returned.status).toBe(200);
  });
});

describe('profile', () => {
  it('lets people edit their own details but not their role', async () => {
    const user = await createUser(ctx.prisma);
    const token = await tokenFor(user.email);
    const response = await call('patch', '/profile', token, {
      phone: '+91 98765 43210',
      role: 'ADMIN',
    });
    expect(response.body).toMatchObject({ phone: '+91 98765 43210', role: 'EMPLOYEE' });
  });

  it('changes the password and ends existing sessions', async () => {
    const user = await createUser(ctx.prisma);
    const token = await tokenFor(user.email);
    const newPassword = 'a-brand-new-password';

    const wrong = await call('post', '/profile/password', token, {
      currentPassword: 'incorrect',
      newPassword,
    });
    expect(wrong.status).toBe(400);

    const changed = await call('post', '/profile/password', token, {
      currentPassword: TEST_PASSWORD,
      newPassword,
    });
    expect(changed.status).toBe(204);
    const open = await ctx.prisma.refreshToken.count({
      where: { userId: user.id, revokedAt: null },
    });
    expect(open).toBe(0);
    expect(await tokenFor(user.email)).toBeUndefined();
    expect(await tokenFor(user.email, newPassword)).toBeTruthy();
  });
});
