import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  UploadedFile,
} from '@nestjs/common';
import {
  type CategoryInput,
  categoryInputSchema,
  type ExpenseInput,
  expenseInputSchema,
  type ExpenseQuery,
  expenseQuerySchema,
  type PolicyRuleInput,
  policyRuleInputSchema,
  type SessionUser,
  type SubmitExpenseInput,
  submitExpenseSchema,
} from '@finance/shared';
import { CurrentUser, Roles } from '../auth/auth.decorators.js';
import { AcceptDocument, type RawUpload, toUploadedDocument } from '../common/upload.js';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import { ExpensesService } from './expenses.service.js';
import { PoliciesService } from './policies.service.js';

@Controller('expenses')
export class ExpensesController {
  constructor(private readonly expenses: ExpensesService) {}

  @Get()
  list(
    @Query(new ZodValidationPipe(expenseQuerySchema)) query: ExpenseQuery,
    @CurrentUser() user: SessionUser,
  ) {
    return this.expenses.list(query, user);
  }

  @Get('summary')
  summary(@CurrentUser() user: SessionUser) {
    return this.expenses.summary(user);
  }

  @Get(':id')
  get(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: SessionUser) {
    return this.expenses.get(id, user);
  }

  @Post()
  create(
    @Body(new ZodValidationPipe(expenseInputSchema)) input: ExpenseInput,
    @CurrentUser() user: SessionUser,
  ) {
    return this.expenses.create(input, user);
  }

  @Put(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(expenseInputSchema)) input: ExpenseInput,
    @CurrentUser() user: SessionUser,
  ) {
    return this.expenses.update(id, input, user);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: SessionUser) {
    return this.expenses.remove(id, user);
  }

  @Post(':id/submit')
  @HttpCode(200)
  submit(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(submitExpenseSchema)) input: SubmitExpenseInput,
    @CurrentUser() user: SessionUser,
  ) {
    return this.expenses.submit(id, input, user);
  }

  @Post(':id/withdraw')
  @HttpCode(200)
  withdraw(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: SessionUser) {
    return this.expenses.withdraw(id, user);
  }

  @Post(':id/documents')
  @AcceptDocument()
  addDocument(
    @Param('id', ParseUUIDPipe) id: string,
    @UploadedFile() file: RawUpload,
    @CurrentUser() user: SessionUser,
  ) {
    return this.expenses.addDocument(id, toUploadedDocument(file), user);
  }

  @Delete(':id/documents/:documentId')
  removeDocument(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('documentId', ParseUUIDPipe) documentId: string,
    @CurrentUser() user: SessionUser,
  ) {
    return this.expenses.removeDocument(id, documentId, user);
  }

  @Get(':id/documents/:documentId/link')
  documentLink(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('documentId', ParseUUIDPipe) documentId: string,
    @CurrentUser() user: SessionUser,
  ) {
    return this.expenses.documentLink(id, documentId, user);
  }
}

@Controller('expense-categories')
export class CategoriesController {
  constructor(private readonly policies: PoliciesService) {}

  @Get()
  list() {
    return this.policies.listCategories();
  }

  @Roles('ADMIN')
  @Post()
  create(
    @Body(new ZodValidationPipe(categoryInputSchema)) input: CategoryInput,
    @CurrentUser() user: SessionUser,
  ) {
    return this.policies.createCategory(input, user);
  }

  @Roles('ADMIN')
  @Put(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(categoryInputSchema)) input: CategoryInput,
    @CurrentUser() user: SessionUser,
  ) {
    return this.policies.updateCategory(id, input, user);
  }
}

/** Everyone can read the rules they are held to. Only administrators change them. */
@Controller('policies')
export class PoliciesController {
  constructor(private readonly policies: PoliciesService) {}

  @Get()
  list() {
    return this.policies.listRules();
  }

  @Roles('ADMIN')
  @Post()
  create(
    @Body(new ZodValidationPipe(policyRuleInputSchema)) input: PolicyRuleInput,
    @CurrentUser() user: SessionUser,
  ) {
    return this.policies.createRule(input, user);
  }

  @Roles('ADMIN')
  @Put(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(policyRuleInputSchema)) input: PolicyRuleInput,
    @CurrentUser() user: SessionUser,
  ) {
    return this.policies.updateRule(id, input, user);
  }
}
