import type { SessionUser } from '@finance/shared';
import type { Prisma } from '../generated/prisma/client.js';
import type { DbClient } from '../prisma/prisma.service.js';
import { teamIds } from './employees.service.js';

/** Managers see the money of their own department and of those their people work in. */
export async function visibleDepartments(
  db: DbClient,
  viewer: SessionUser,
): Promise<Prisma.DepartmentWhereInput> {
  if (viewer.role !== 'MANAGER') return {};
  const team = await teamIds(db, viewer.id);
  return { members: { some: { id: { in: [viewer.id, ...team] } } } };
}
