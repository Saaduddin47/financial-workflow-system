import { randomBytes } from 'node:crypto';
import { parseArgs } from 'node:util';
import { createEmployeeSchema } from '@finance/shared';
import { hash } from '@node-rs/argon2';
import { z } from 'zod';
import { AuditService } from './audit/audit.service.js';
import { PrismaService } from './prisma/prisma.service.js';

/**
 * Creates the first administrator of a new installation and prints a one-time password.
 * It refuses once there is an active administrator, who can add everyone else in the app.
 */
const { values } = parseArgs({
  options: { email: { type: 'string' }, name: { type: 'string' } },
});
const password = randomBytes(15).toString('base64url');
const input = createEmployeeSchema.safeParse({
  employeeCode: 'ADMIN001',
  email: values.email,
  fullName: values.name,
  role: 'ADMIN',
  phone: null,
  jobTitle: null,
  departmentId: null,
  managerId: null,
  password,
});

if (!input.success) {
  console.error(`Give --email and --name:\n${z.prettifyError(input.error)}`);
  process.exit(1);
}

const prisma = new PrismaService();
try {
  const { password: secret, ...data } = input.data;
  const passwordHash = await hash(secret);
  await prisma.$transaction(async (tx) => {
    if (await tx.user.findFirst({ where: { role: 'ADMIN', isActive: true } })) {
      throw new Error('There is already an administrator. Ask them to add people in the app.');
    }
    const admin = await tx.user.create({ data: { ...data, passwordHash } });
    await new AuditService().record(tx, {
      actorId: null,
      action: 'employee.created',
      entityType: 'User',
      entityId: admin.id,
      after: { fullName: admin.fullName, email: admin.email, role: admin.role },
    });
  });
  console.log(`Administrator ${data.email} created.`);
  console.log(`Password: ${password}`);
  console.log('Sign in and change it on the profile page. It is not shown again.');
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
