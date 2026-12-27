import { Module } from '@nestjs/common';
import { ApprovalsModule } from '../approvals/approvals.module.js';
import { BudgetsModule } from '../budgets/budgets.module.js';
import { StorageModule } from '../storage/storage.module.js';
import { ExpenseChecks } from './expense-checks.js';
import {
  CategoriesController,
  ExpensesController,
  PoliciesController,
} from './expenses.controllers.js';
import { ExpensesService } from './expenses.service.js';
import { PoliciesService } from './policies.service.js';

@Module({
  imports: [StorageModule, ApprovalsModule, BudgetsModule],
  controllers: [ExpensesController, CategoriesController, PoliciesController],
  providers: [ExpensesService, PoliciesService, ExpenseChecks],
})
export class ExpensesModule {}
