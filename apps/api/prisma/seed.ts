import { hash } from '@node-rs/argon2';
import { companyToday, periodRange } from '@finance/shared';
import { PrismaPg } from '@prisma/adapter-pg';
import { getEnv } from '../src/config/env.js';
import { normalize } from '../src/expenses/expense-checks.js';
import { type Prisma, PrismaClient, type Role } from '../src/generated/prisma/client.js';

// Fictional people for local demos. This password must never be used on a real system.
const DEMO_PASSWORD = 'Local-Demo-Only-1';

const env = getEnv();
// The test environment runs the production build, and allows this explicitly.
if (env.NODE_ENV === 'production' && process.env.DEMO_DATA !== 'true') {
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

const categories = [
  'Travel',
  'Meals',
  'Accommodation',
  'Office supplies',
  'Software',
  'Training',
  'Other',
];

const monthlyBudgets = { ENG: 50_000, SAL: 40_000, FIN: 15_000, OPS: 30_000 };
const PERIOD_MONTHS = { MONTH: 1, QUARTER: 3, YEAR: 12 } as const;

const vendors = [
  { name: 'Nimbus Cloud Hosting', email: 'billing@nimbus.example' },
  { name: 'Blue Lotus Catering', email: 'accounts@bluelotus.example' },
  { name: 'Shakti Office Supplies', email: 'sales@shakti.example' },
];

const rules: (Omit<Prisma.PolicyRuleCreateInput, 'category'> & { category?: string })[] = [
  { name: 'Receipts', type: 'RECEIPT_REQUIRED', effect: 'BLOCK', amount: '500' },
  { name: 'Late claims', type: 'MAX_AGE_DAYS', effect: 'FLAG', days: 60 },
  { name: 'Meal limit', type: 'MAX_AMOUNT', effect: 'FLAG', amount: '3000', category: 'Meals' },
  {
    name: 'Monthly meals',
    type: 'PERIOD_LIMIT',
    effect: 'BLOCK',
    amount: '15000',
    period: 'MONTH',
    category: 'Meals',
  },
  {
    name: 'Employee travel',
    type: 'MAX_AMOUNT',
    effect: 'FLAG',
    amount: '50000',
    category: 'Travel',
    role: 'EMPLOYEE',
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

  for (const name of categories) {
    await prisma.expenseCategory.upsert({ where: { name }, create: { name }, update: {} });
  }
  for (const vendor of vendors) {
    const nameKey = normalize(vendor.name);
    await prisma.vendor.upsert({
      where: { nameKey },
      create: { ...vendor, nameKey },
      update: {},
    });
  }
  const today = new Date(`${companyToday()}T00:00:00Z`);
  for (const [code, monthly] of Object.entries(monthlyBudgets)) {
    const { id: departmentId } = await prisma.department.findUniqueOrThrow({ where: { code } });
    for (const period of ['MONTH', 'QUARTER', 'YEAR'] as const) {
      const { start: startsOn, end: endsOn } = periodRange(today, period);
      await prisma.budget.upsert({
        where: { departmentId_period_startsOn: { departmentId, period, startsOn } },
        create: {
          departmentId,
          period,
          startsOn,
          endsOn,
          amount: monthly * PERIOD_MONTHS[period],
          warnAt: 80,
        },
        update: {},
      });
    }
  }
  // Rules have no natural key, so they are only added to a database that has none.
  if ((await prisma.policyRule.count()) === 0) {
    for (const { category, ...rule } of rules) {
      await prisma.policyRule.create({
        data: { ...rule, ...(category ? { category: { connect: { name: category } } } : {}) },
      });
    }
  }

  console.log(`Demo data ready: ${departments.length} departments, ${users.length} users`);
  console.log(`Password for every demo account: ${DEMO_PASSWORD}`);
} finally {
  await prisma.$disconnect();
}
