import { Controller, Get, HttpCode, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import type { SessionUser } from '@finance/shared';
import { CurrentUser } from '../auth/auth.decorators.js';
import { NotificationsService } from './notifications.service.js';

@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get()
  list(@CurrentUser() user: SessionUser) {
    return this.notifications.list(user);
  }

  @Post('read')
  @HttpCode(204)
  markAllRead(@CurrentUser() user: SessionUser) {
    return this.notifications.markRead(user);
  }

  @Post(':id/read')
  @HttpCode(204)
  markRead(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: SessionUser) {
    return this.notifications.markRead(user, id);
  }
}
