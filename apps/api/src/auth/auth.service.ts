import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { LoginInput, SessionResponse, SessionUser } from '@finance/shared';
import * as argon2 from '@node-rs/argon2';
import { AuditService } from '../audit/audit.service.js';
import { getEnv } from '../config/env.js';
import { type DbClient, PrismaService } from '../prisma/prisma.service.js';
import { sessionUserSelect } from './session-user.js';

export interface IssuedSession extends SessionResponse {
  refreshToken: string;
  refreshExpiresAt: Date;
}

const INVALID_CREDENTIALS = 'Incorrect email or password';
const SESSION_EXPIRED = 'Session expired. Please sign in again.';

@Injectable()
export class AuthService {
  // Verified against when the email is unknown, so response time does not reveal which emails exist.
  private readonly placeholderHash = argon2.hash(randomBytes(32));

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly audit: AuditService,
  ) {}

  async login(input: LoginInput, ipAddress: string | null): Promise<IssuedSession> {
    const record = await this.prisma.user.findUnique({
      where: { email: input.email },
      select: { ...sessionUserSelect, passwordHash: true, isActive: true },
    });

    const passwordMatches = await argon2.verify(
      record?.passwordHash ?? (await this.placeholderHash),
      input.password,
    );

    if (!record || !record.isActive || !passwordMatches) {
      await this.audit.record(this.prisma, {
        actorId: null,
        action: 'auth.login_failed',
        entityType: 'User',
        entityId: record?.id ?? null,
        ipAddress,
      });
      throw new UnauthorizedException(INVALID_CREDENTIALS);
    }

    const { passwordHash: _passwordHash, isActive: _isActive, ...user } = record;
    return this.prisma.$transaction(async (tx) => {
      await this.audit.record(tx, {
        actorId: user.id,
        action: 'auth.login',
        entityType: 'User',
        entityId: user.id,
        ipAddress,
      });
      return this.issueSession(tx, user, randomUUID());
    });
  }

  async refresh(
    refreshToken: string | undefined,
    ipAddress: string | null,
  ): Promise<IssuedSession> {
    if (!refreshToken) {
      throw new UnauthorizedException(SESSION_EXPIRED);
    }

    const stored = await this.prisma.refreshToken.findUnique({
      where: { tokenHash: hashToken(refreshToken) },
      include: { user: { select: { ...sessionUserSelect, isActive: true } } },
    });
    if (!stored || stored.expiresAt <= new Date() || !stored.user.isActive) {
      throw new UnauthorizedException(SESSION_EXPIRED);
    }

    const { isActive: _isActive, ...user } = stored.user;
    const session = await this.prisma.$transaction(async (tx) => {
      // The conditional update lets only one request rotate a given token.
      const claimed = await tx.refreshToken.updateMany({
        where: { id: stored.id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      return claimed.count === 1 ? this.issueSession(tx, user, stored.familyId) : null;
    });

    if (!session) {
      // A rotated token was presented again, so it may be stolen: end every session in the family.
      await this.prisma.$transaction(async (tx) => {
        await this.revokeFamily(tx, stored.familyId);
        await this.audit.record(tx, {
          actorId: null,
          action: 'auth.refresh_token_reused',
          entityType: 'User',
          entityId: user.id,
          ipAddress,
        });
      });
      throw new UnauthorizedException(SESSION_EXPIRED);
    }
    return session;
  }

  async logout(refreshToken: string | undefined, ipAddress: string | null): Promise<void> {
    if (!refreshToken) return;
    const stored = await this.prisma.refreshToken.findUnique({
      where: { tokenHash: hashToken(refreshToken) },
    });
    if (!stored) return;

    await this.prisma.$transaction(async (tx) => {
      await this.revokeFamily(tx, stored.familyId);
      await this.audit.record(tx, {
        actorId: stored.userId,
        action: 'auth.logout',
        entityType: 'User',
        entityId: stored.userId,
        ipAddress,
      });
    });
  }

  private async issueSession(
    db: DbClient,
    user: SessionUser,
    familyId: string,
  ): Promise<IssuedSession> {
    const refreshToken = randomBytes(32).toString('base64url');
    const refreshExpiresAt = new Date(Date.now() + getEnv().REFRESH_TOKEN_TTL_DAYS * 86_400_000);
    await db.refreshToken.create({
      data: {
        userId: user.id,
        familyId,
        tokenHash: hashToken(refreshToken),
        expiresAt: refreshExpiresAt,
      },
    });
    const accessToken = await this.jwt.signAsync({ sub: user.id });
    return { accessToken, user, refreshToken, refreshExpiresAt };
  }

  private async revokeFamily(db: DbClient, familyId: string): Promise<void> {
    await db.refreshToken.updateMany({
      where: { familyId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }
}

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}
