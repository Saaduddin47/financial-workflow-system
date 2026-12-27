import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Put,
  Query,
} from '@nestjs/common';
import {
  type BudgetInput,
  budgetInputSchema,
  type BudgetQuery,
  budgetQuerySchema,
  type SessionUser,
} from '@finance/shared';
import { CurrentUser, Roles } from '../auth/auth.decorators.js';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import { BudgetsService } from './budgets.service.js';

@Controller('budgets')
export class BudgetsController {
  constructor(private readonly budgets: BudgetsService) {}

  @Roles('ADMIN', 'FINANCE', 'MANAGER')
  @Get()
  overview(
    @Query(new ZodValidationPipe(budgetQuerySchema)) query: BudgetQuery,
    @CurrentUser() user: SessionUser,
  ) {
    return this.budgets.overview(query, user);
  }

  @Roles('ADMIN', 'FINANCE', 'MANAGER')
  @Get('departments/:id')
  department(
    @Param('id', ParseUUIDPipe) id: string,
    @Query(new ZodValidationPipe(budgetQuerySchema)) query: BudgetQuery,
    @CurrentUser() user: SessionUser,
  ) {
    return this.budgets.department(id, query, user);
  }

  @Roles('ADMIN', 'FINANCE')
  @Put()
  set(
    @Body(new ZodValidationPipe(budgetInputSchema)) input: BudgetInput,
    @CurrentUser() user: SessionUser,
  ) {
    return this.budgets.set(input, user);
  }

  @Roles('ADMIN', 'FINANCE')
  @Delete(':id')
  @HttpCode(204)
  remove(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: SessionUser) {
    return this.budgets.remove(id, user);
  }
}
