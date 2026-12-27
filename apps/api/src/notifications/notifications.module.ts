import { Module } from '@nestjs/common';
import { EmailSender } from './email-sender.js';
import { NotificationsController } from './notifications.controller.js';
import { NotificationsService } from './notifications.service.js';

@Module({
  controllers: [NotificationsController],
  providers: [NotificationsService, EmailSender],
  exports: [NotificationsService, EmailSender],
})
export class NotificationsModule {}
