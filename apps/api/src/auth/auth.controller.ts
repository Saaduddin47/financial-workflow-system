import { Body, Controller, Get, HttpCode, Post, Req, Res } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import {
  type LoginInput,
  loginSchema,
  type SessionResponse,
  type SessionUser,
} from '@finance/shared';
import type { CookieOptions, Request, Response } from 'express';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import { getEnv } from '../config/env.js';
import { CurrentUser, Public } from './auth.decorators.js';
import { AuthService, type IssuedSession } from './auth.service.js';

const REFRESH_COOKIE = 'finance_refresh';

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @Throttle({ default: { ttl: 60_000, limit: () => getEnv().LOGIN_ATTEMPTS_PER_MINUTE } })
  @Post('login')
  @HttpCode(200)
  async login(
    @Body(new ZodValidationPipe(loginSchema)) input: LoginInput,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<SessionResponse> {
    return sendSession(response, await this.auth.login(input, request.ip ?? null));
  }

  @Public()
  @Post('refresh')
  @HttpCode(200)
  async refresh(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<SessionResponse> {
    return sendSession(
      response,
      await this.auth.refresh(readRefreshCookie(request), request.ip ?? null),
    );
  }

  @Public()
  @Post('logout')
  @HttpCode(204)
  async logout(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    await this.auth.logout(readRefreshCookie(request), request.ip ?? null);
    response.clearCookie(REFRESH_COOKIE, cookieOptions());
  }

  @Get('me')
  me(@CurrentUser() user: SessionUser): SessionUser {
    return user;
  }
}

function cookieOptions(): CookieOptions {
  return {
    httpOnly: true,
    sameSite: 'strict',
    secure: getEnv().NODE_ENV === 'production',
    path: '/api/auth',
  };
}

function readRefreshCookie(request: Request): string | undefined {
  const value: unknown = request.cookies?.[REFRESH_COOKIE];
  return typeof value === 'string' ? value : undefined;
}

function sendSession(response: Response, session: IssuedSession): SessionResponse {
  response.cookie(REFRESH_COOKIE, session.refreshToken, {
    ...cookieOptions(),
    expires: session.refreshExpiresAt,
  });
  return { accessToken: session.accessToken, user: session.user };
}
