import {
  BadRequestException,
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
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  type CategoryInput,
  categoryInputSchema,
  type ExpenseInput,
  expenseInputSchema,
  type ExpenseQuery,
  expenseQuerySchema,
  MAX_DOCUMENT_BYTES,
  type PolicyRuleInput,
  policyRuleInputSchema,
  type SessionUser,
  type SubmitExpenseInput,
  submitExpenseSchema,
} from '@finance/shared';
import { CurrentUser, Roles } from '../auth/auth.decorators.js';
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
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_DOCUMENT_BYTES, files: 1 } }))
  addDocument(
    @Param('id', ParseUUIDPipe) id: string,
    @UploadedFile() file: { originalname: string; buffer: Buffer } | undefined,
    @CurrentUser() user: SessionUser,
  ) {
    if (!file) throw new BadRequestException('Choose a file to upload');
    // Browsers send the name as UTF-8, but the parser reads it as Latin-1.
    const name = Buffer.from(file.originalname, 'latin1').toString('utf8');
    return this.expenses.addDocument(id, { name, content: file.buffer }, user);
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
