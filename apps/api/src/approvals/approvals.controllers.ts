import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseEnumPipe,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import {
  type ApprovalQuery,
  approvalQuerySchema,
  type ApprovalRuleInput,
  approvalRuleInputSchema,
  type DecisionInput,
  decisionSchema,
  type SessionUser,
} from '@finance/shared';
import { CurrentUser, Roles } from '../auth/auth.decorators.js';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import { ApprovalLevel } from '../generated/prisma/client.js';
import { ApprovalFlow } from './approval-flow.js';
import { ApprovalsService } from './approvals.service.js';

@Roles('ADMIN', 'FINANCE', 'MANAGER')
@Controller('approvals')
export class ApprovalsController {
  constructor(
    private readonly approvals: ApprovalsService,
    private readonly flow: ApprovalFlow,
  ) {}

  @Get()
  list(
    @Query(new ZodValidationPipe(approvalQuerySchema)) query: ApprovalQuery,
    @CurrentUser() user: SessionUser,
  ) {
    return this.approvals.list(query, user);
  }

  @Get('count')
  count(@CurrentUser() user: SessionUser) {
    return this.approvals.countWaiting(user);
  }

  /** Takes a step rather than an expense, so an outdated page cannot approve a changed claim. */
  @Post(':stepId/decision')
  @HttpCode(204)
  decide(
    @Param('stepId', ParseUUIDPipe) stepId: string,
    @Body(new ZodValidationPipe(decisionSchema)) input: DecisionInput,
    @CurrentUser() user: SessionUser,
  ) {
    return this.flow.decide(stepId, input, user);
  }
}

@Controller('approval-rules')
export class ApprovalRulesController {
  constructor(private readonly approvals: ApprovalsService) {}

  @Get()
  list() {
    return this.approvals.listRules();
  }

  @Roles('ADMIN')
  @Put(':level')
  update(
    @Param('level', new ParseEnumPipe(ApprovalLevel)) level: ApprovalLevel,
    @Body(new ZodValidationPipe(approvalRuleInputSchema)) input: ApprovalRuleInput,
    @CurrentUser() user: SessionUser,
  ) {
    return this.approvals.updateRule(level, input, user);
  }
}
