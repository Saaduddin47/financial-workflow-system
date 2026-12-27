import type { Prisma } from '../generated/prisma/client.js';

/** The only user fields that leave the auth module. Never includes the password hash. */
export const sessionUserSelect = {
  id: true,
  employeeCode: true,
  email: true,
  fullName: true,
  role: true,
  departmentId: true,
  managerId: true,
} satisfies Prisma.UserSelect;
