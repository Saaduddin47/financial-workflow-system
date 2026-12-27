import { Controller, Get, Param, Query, StreamableFile } from '@nestjs/common';
import {
  REPORT_TYPES,
  type ReportExport,
  reportExportSchema,
  type ReportQuery,
  reportQuerySchema,
  type ReportType,
  type SessionUser,
} from '@finance/shared';
import { Throttle } from '@nestjs/throttler';
import { z } from 'zod';
import { CurrentUser, Roles } from '../auth/auth.decorators.js';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import { ReportsService } from './reports.service.js';

const typePipe = new ZodValidationPipe(z.enum(REPORT_TYPES));

@Roles('ADMIN', 'FINANCE', 'MANAGER')
@Controller('reports')
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  @Get('dashboard')
  dashboard(@CurrentUser() user: SessionUser) {
    return this.reports.dashboard(user);
  }

  @Get(':type')
  preview(
    @Param('type', typePipe) type: ReportType,
    @Query(new ZodValidationPipe(reportQuerySchema)) query: ReportQuery,
    @CurrentUser() user: SessionUser,
  ) {
    return this.reports.preview(type, query, user);
  }

  @Throttle({ default: { ttl: 60_000, limit: 20 } })
  @Get(':type/export')
  async export(
    @Param('type', typePipe) type: ReportType,
    @Query(new ZodValidationPipe(reportExportSchema)) query: ReportExport,
    @CurrentUser() user: SessionUser,
  ): Promise<StreamableFile> {
    const { content, contentType, fileName } = await this.reports.export(type, query, user);
    return new StreamableFile(content, {
      type: contentType,
      disposition: `attachment; filename="${fileName}"`,
    });
  }
}
