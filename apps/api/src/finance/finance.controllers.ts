import {
  Body,
  Controller,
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
  type InvoiceInput,
  invoiceInputSchema,
  type InvoiceQuery,
  invoiceQuerySchema,
  type InvoiceReviewInput,
  invoiceReviewSchema,
  type PaymentQuery,
  paymentQuerySchema,
  type RecordPaymentInput,
  recordPaymentSchema,
  type ReimbursementQuery,
  reimbursementQuerySchema,
  type SessionUser,
  type VendorInput,
  vendorInputSchema,
  type VendorQuery,
  vendorQuerySchema,
} from '@finance/shared';
import { CurrentUser, Roles } from '../auth/auth.decorators.js';
import { AcceptDocument, type RawUpload, toUploadedDocument } from '../common/upload.js';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import { InvoicesService } from './invoices.service.js';
import { PaymentsService } from './payments.service.js';
import { VendorsService } from './vendors.service.js';

@Roles('ADMIN', 'FINANCE')
@Controller('vendors')
export class VendorsController {
  constructor(private readonly vendors: VendorsService) {}

  @Get()
  list(@Query(new ZodValidationPipe(vendorQuerySchema)) query: VendorQuery) {
    return this.vendors.list(query);
  }

  @Get('options')
  options() {
    return this.vendors.options();
  }

  @Post()
  create(
    @Body(new ZodValidationPipe(vendorInputSchema)) input: VendorInput,
    @CurrentUser() user: SessionUser,
  ) {
    return this.vendors.create(input, user);
  }

  @Put(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(vendorInputSchema)) input: VendorInput,
    @CurrentUser() user: SessionUser,
  ) {
    return this.vendors.update(id, input, user);
  }
}

@Roles('ADMIN', 'FINANCE')
@Controller('invoices')
export class InvoicesController {
  constructor(private readonly invoices: InvoicesService) {}

  @Get()
  list(@Query(new ZodValidationPipe(invoiceQuerySchema)) query: InvoiceQuery) {
    return this.invoices.list(query);
  }

  @Get('summary')
  summary(@CurrentUser() user: SessionUser) {
    return this.invoices.summary(user);
  }

  @Get(':id')
  get(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: SessionUser) {
    return this.invoices.get(id, user);
  }

  @Post()
  create(
    @Body(new ZodValidationPipe(invoiceInputSchema)) input: InvoiceInput,
    @CurrentUser() user: SessionUser,
  ) {
    return this.invoices.create(input, user);
  }

  @Put(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(invoiceInputSchema)) input: InvoiceInput,
    @CurrentUser() user: SessionUser,
  ) {
    return this.invoices.update(id, input, user);
  }

  @Post(':id/document')
  @AcceptDocument()
  setDocument(
    @Param('id', ParseUUIDPipe) id: string,
    @UploadedFile() file: RawUpload,
    @CurrentUser() user: SessionUser,
  ) {
    return this.invoices.setDocument(id, toUploadedDocument(file), user);
  }

  @Get(':id/document/link')
  documentLink(@Param('id', ParseUUIDPipe) id: string) {
    return this.invoices.documentLink(id);
  }

  @Post(':id/review')
  @HttpCode(200)
  review(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(invoiceReviewSchema)) input: InvoiceReviewInput,
    @CurrentUser() user: SessionUser,
  ) {
    return this.invoices.review(id, input, user);
  }

  @Post(':id/reopen')
  @HttpCode(200)
  reopen(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: SessionUser) {
    return this.invoices.reopen(id, user);
  }
}

@Roles('ADMIN', 'FINANCE')
@Controller('payments')
export class PaymentsController {
  constructor(private readonly payments: PaymentsService) {}

  @Get()
  list(
    @Query(new ZodValidationPipe(paymentQuerySchema)) query: PaymentQuery,
    @CurrentUser() user: SessionUser,
  ) {
    return this.payments.list(query, user);
  }

  @Get('summary')
  summary(@CurrentUser() user: SessionUser) {
    return this.payments.summary(user);
  }

  @Post(':id/authorize')
  @HttpCode(204)
  authorize(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: SessionUser) {
    return this.payments.authorize(id, user);
  }

  @Post(':id/cancel-authorization')
  @HttpCode(204)
  cancelAuthorization(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: SessionUser) {
    return this.payments.cancelAuthorization(id, user);
  }

  @Post(':id/record')
  @HttpCode(204)
  recordPaid(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(recordPaymentSchema)) input: RecordPaymentInput,
    @CurrentUser() user: SessionUser,
  ) {
    return this.payments.recordPaid(id, input, user);
  }
}

/** Everyone sees their own money here, whatever their role. */
@Controller('reimbursements')
export class ReimbursementsController {
  constructor(private readonly payments: PaymentsService) {}

  @Get()
  list(
    @Query(new ZodValidationPipe(reimbursementQuerySchema)) query: ReimbursementQuery,
    @CurrentUser() user: SessionUser,
  ) {
    return this.payments.reimbursements(query, user);
  }

  @Get('summary')
  summary(@CurrentUser() user: SessionUser) {
    return this.payments.reimbursementSummary(user);
  }
}
