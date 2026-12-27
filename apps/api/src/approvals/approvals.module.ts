import { Module } from '@nestjs/common';
import { BudgetsModule } from '../budgets/budgets.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { ApprovalFlow } from './approval-flow.js';
import { ApprovalRulesController, ApprovalsController } from './approvals.controllers.js';
import { ApprovalsService } from './approvals.service.js';

@Module({
  imports: [NotificationsModule, BudgetsModule],
  controllers: [ApprovalsController, ApprovalRulesController],
  providers: [ApprovalFlow, ApprovalsService],
  exports: [ApprovalFlow],
})
export class ApprovalsModule {}
