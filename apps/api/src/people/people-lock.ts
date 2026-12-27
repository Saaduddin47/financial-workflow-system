import { ForbiddenException } from '@nestjs/common';
import type { DbClient } from '../prisma/prisma.service.js';

const PEOPLE_LOCK_ID = 420_001;

/**
 * Serializes changes to people and departments until the transaction ends. The rules span several
 * rows (reporting loops, managers with reports), so two valid changes could otherwise conflict.
 */
export async function lockPeopleChanges(tx: DbClient, actorId: string): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(${PEOPLE_LOCK_ID}::bigint)`;
  // The administrator may have lost access while waiting for the lock.
  const actor = await tx.user.findFirst({ where: { id: actorId, isActive: true, role: 'ADMIN' } });
  if (!actor) throw new ForbiddenException();
}
