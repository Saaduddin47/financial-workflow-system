import { hash } from '@node-rs/argon2';
import { PrismaPg } from '@prisma/adapter-pg';
import { getEnv } from '../src/config/env.js';
import { PrismaClient, type Role } from '../src/generated/prisma/client.js';

// Fictional people for local demos. This password must never be used on a real system.
const DEMO_PASSWORD = 'Local-Demo-Only-1';

const env = getEnv();
if (env.NODE_ENV === 'production') {
  throw new Error('Demo data cannot be loaded in production');
}

const departments = [
  { code: 'ENG', name: 'Engineering' },
  { code: 'SAL', name: 'Sales' },
  { code: 'FIN', name: 'Finance' },
  { code: 'OPS', name: 'Operations' },
];

interface DemoUser {
  employeeCode: string;
  email: string;
  fullName: string;
  jobTitle: string;
  role: Role;
  department: string;
  manager?: string;
}

// Managers are listed before the people who report to them.
const users: DemoUser[] = [
  {
    employeeCode: 'EMP001',
    email: 'admin@finance.example',
    fullName: 'Anita Rao',
    jobTitle: 'System Administrator',
    role: 'ADMIN',
    department: 'OPS',
  },
  {
    employeeCode: 'EMP002',
    email: 'director@finance.example',
    fullName: 'Vikram Shah',
    jobTitle: 'Director',
    role: 'MANAGER',
    department: 'OPS',
  },
  {
    employeeCode: 'EMP003',
    email: 'eng.manager@finance.example',
    fullName: 'Meera Nair',
    jobTitle: 'Engineering Manager',
    role: 'MANAGER',
    department: 'ENG',
    manager: 'EMP002',
  },
  {
    employeeCode: 'EMP004',
    email: 'sales.manager@finance.example',
    fullName: 'Arjun Mehta',
    jobTitle: 'Sales Manager',
    role: 'MANAGER',
    department: 'SAL',
    manager: 'EMP002',
  },
  {
    employeeCode: 'EMP005',
    email: 'finance.one@finance.example',
    fullName: 'Farah Khan',
    jobTitle: 'Senior Accountant',
    role: 'FINANCE',
    department: 'FIN',
    manager: 'EMP002',
  },
  {
    employeeCode: 'EMP006',
    email: 'finance.two@finance.example',
    fullName: 'David Thomas',
    jobTitle: 'Payments Officer',
    role: 'FINANCE',
    department: 'FIN',
    manager: 'EMP002',
  },
  {
    employeeCode: 'EMP007',
    email: 'engineer@finance.example',
    fullName: 'Rohan Das',
    jobTitle: 'Software Engineer',
    role: 'EMPLOYEE',
    department: 'ENG',
    manager: 'EMP003',
  },
  {
    employeeCode: 'EMP008',
    email: 'sales@finance.example',
    fullName: 'Priya Iyer',
    jobTitle: 'Account Executive',
    role: 'EMPLOYEE',
    department: 'SAL',
    manager: 'EMP004',
  },
];

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: env.DATABASE_URL }),
});

try {
  for (const department of departments) {
    await prisma.department.upsert({
      where: { code: department.code },
      create: department,
      update: {},
    });
  }

  const passwordHash = await hash(DEMO_PASSWORD);
  for (const { department, manager, ...user } of users) {
    await prisma.user.upsert({
      where: { employeeCode: user.employeeCode },
      create: {
        ...user,
        passwordHash,
        department: { connect: { code: department } },
        ...(manager ? { manager: { connect: { employeeCode: manager } } } : {}),
      },
      update: {},
    });
  }

  console.log(`Demo data ready: ${departments.length} departments, ${users.length} users`);
  console.log(`Password for every demo account: ${DEMO_PASSWORD}`);
} finally {
  await prisma.$disconnect();
}
