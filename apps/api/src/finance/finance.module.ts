import { Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { StorageModule } from '../storage/storage.module.js';
import {
  InvoicesController,
  PaymentsController,
  ReimbursementsController,
  VendorsController,
} from './finance.controllers.js';
import { InvoicesService } from './invoices.service.js';
import { PaymentsService } from './payments.service.js';
import { VendorsService } from './vendors.service.js';

@Module({
  imports: [StorageModule, NotificationsModule],
  controllers: [
    VendorsController,
    InvoicesController,
    PaymentsController,
    ReimbursementsController,
  ],
  providers: [VendorsService, InvoicesService, PaymentsService],
})
export class FinanceModule {}
