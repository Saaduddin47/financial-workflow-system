import { Injectable } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client.js';
import type { DbClient } from '../prisma/prisma.service.js';

export interface AuditEntry {
  actorId: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  before?: Prisma.InputJsonValue;
  after?: Prisma.InputJsonValue;
  ipAddress?: string | null;
}

@Injectable()
export class AuditService {
  /** Pass the open transaction so the entry commits or rolls back with the change it describes. */
  async record(db: DbClient, entry: AuditEntry): Promise<void> {
    await db.auditLog.create({ data: entry });
  }
}
