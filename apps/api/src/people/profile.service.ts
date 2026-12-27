import { BadRequestException, Injectable } from '@nestjs/common';
import type {
  ChangePasswordInput,
  Employee,
  SessionUser,
  UpdateProfileInput,
} from '@finance/shared';
import { hash, verify } from '@node-rs/argon2';
import { AuditService } from '../audit/audit.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { employeeSelect, revokeSessions } from './employees.service.js';

@Injectable()
export class ProfileService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  get(user: SessionUser): Promise<Employee> {
    return this.prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: employeeSelect });
  }

  update(input: UpdateProfileInput, user: SessionUser): Promise<Employee> {
    return this.prisma.$transaction(async (tx) => {
      const before = await tx.user.findUniqueOrThrow({
        where: { id: user.id },
        select: { fullName: true, phone: true },
      });
      const profile = await tx.user.update({
        where: { id: user.id },
        data: input,
        select: employeeSelect,
      });
      await this.audit.record(tx, {
        actorId: user.id,
        action: 'profile.updated',
        entityType: 'User',
        entityId: user.id,
        before,
        after: { fullName: profile.fullName, phone: profile.phone },
      });
      return profile;
    });
  }

  /** Ends every session, so a stolen one cannot outlive the password change. */
  async changePassword(input: ChangePasswordInput, user: SessionUser): Promise<void> {
    const { passwordHash } = await this.prisma.user.findUniqueOrThrow({
      where: { id: user.id },
      select: { passwordHash: true },
    });
    if (!(await verify(passwordHash, input.currentPassword))) {
      throw new BadRequestException('Your current password is incorrect');
    }

    const newHash = await hash(input.newPassword);
    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id: user.id }, data: { passwordHash: newHash } });
      await revokeSessions(tx, user.id);
      await this.audit.record(tx, {
        actorId: user.id,
        action: 'profile.password_changed',
        entityType: 'User',
        entityId: user.id,
      });
    });
  }
}
