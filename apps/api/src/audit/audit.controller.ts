import { Controller, Get, Query } from '@nestjs/common';
import { type AuditQuery, auditQuerySchema, type SessionUser } from '@finance/shared';
import { CurrentUser, Roles } from '../auth/auth.decorators.js';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import { AuditReader } from './audit-reader.js';

@Roles('ADMIN', 'FINANCE')
@Controller('audit-log')
export class AuditController {
  constructor(private readonly reader: AuditReader) {}

  @Get()
  list(
    @Query(new ZodValidationPipe(auditQuerySchema)) query: AuditQuery,
    @CurrentUser() user: SessionUser,
  ) {
    return this.reader.list(query, user);
  }
}
