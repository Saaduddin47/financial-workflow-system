import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  type CreateEmployeeInput,
  type Employee,
  type EmployeeQuery,
  type ManagerOption,
  type Page,
  type PeopleSummary,
  REPORTING_MANAGER_ROLES,
  type Role,
  type SessionUser,
  type UpdateEmployeeInput,
} from '@finance/shared';
import { hash } from '@node-rs/argon2';
import { AuditService } from '../audit/audit.service.js';
import { withUniqueConflict } from '../common/unique-conflict.js';
import type { Prisma } from '../generated/prisma/client.js';
import { type DbClient, PrismaService } from '../prisma/prisma.service.js';
import { lockPeopleChanges } from './people-lock.js';

/** Fields safe to return. Never includes the password hash. */
export const employeeSelect = {
  id: true,
  employeeCode: true,
  email: true,
  fullName: true,
  phone: true,
  jobTitle: true,
  role: true,
  isActive: true,
  department: { select: { id: true, name: true } },
  manager: { select: { id: true, fullName: true } },
} satisfies Prisma.UserSelect;

const CONFLICTS = {
  employeeCode: 'This employee code is already used',
  email: 'This email address is already used',
};

@Injectable()
export class EmployeesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(query: EmployeeQuery, viewer: SessionUser): Promise<Page<Employee>> {
    const { search, departmentId, role, status, page, pageSize } = query;
    const where: Prisma.UserWhereInput = {
      AND: [
        await this.visibleTo(viewer),
        { departmentId, role, isActive: status ? status === 'active' : undefined },
        search
          ? {
              OR: (['fullName', 'email', 'employeeCode'] as const).map((field) => ({
                [field]: { contains: search, mode: 'insensitive' },
              })),
            }
          : {},
      ],
    };
    const [items, total] = await Promise.all([
      this.prisma.user.findMany({
        where,
        select: employeeSelect,
        orderBy: [{ fullName: 'asc' }, { id: 'asc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.user.count({ where }),
    ]);
    return { items, total, page, pageSize };
  }

  async get(id: string, viewer: SessionUser): Promise<Employee> {
    const employee = await this.prisma.user.findFirst({
      where: { AND: [{ id }, await this.visibleTo(viewer)] },
      select: employeeSelect,
    });
    if (!employee) throw new NotFoundException('Employee not found');
    return employee;
  }

  async summary(): Promise<PeopleSummary> {
    const [active, inactive, withoutManager, groups] = await Promise.all([
      this.prisma.user.count({ where: { isActive: true } }),
      this.prisma.user.count({ where: { isActive: false } }),
      this.prisma.user.count({ where: { isActive: true, managerId: null } }),
      this.prisma.user.groupBy({ by: ['role'], where: { isActive: true }, _count: true }),
    ]);
    const byRole: Record<Role, number> = { EMPLOYEE: 0, MANAGER: 0, FINANCE: 0, ADMIN: 0 };
    for (const group of groups) byRole[group.role] = group._count;
    return { active, inactive, withoutManager, byRole };
  }

  managerOptions(): Promise<ManagerOption[]> {
    return this.prisma.user.findMany({
      where: { isActive: true, role: { in: [...REPORTING_MANAGER_ROLES] } },
      select: { id: true, fullName: true, jobTitle: true },
      orderBy: { fullName: 'asc' },
    });
  }

  async create(input: CreateEmployeeInput, actor: SessionUser): Promise<Employee> {
    const { password, ...data } = input;
    const passwordHash = await hash(password);
    return withUniqueConflict(CONFLICTS, () =>
      this.prisma.$transaction(async (tx) => {
        await lockPeopleChanges(tx, actor.id);
        await this.assertDepartment(tx, data.departmentId);
        await this.assertManager(tx, data.managerId);
        const employee = await tx.user.create({
          data: { ...data, passwordHash },
          select: employeeSelect,
        });
        await this.audit.record(tx, {
          actorId: actor.id,
          action: 'employee.created',
          entityType: 'User',
          entityId: employee.id,
          after: employee,
        });
        return employee;
      }),
    );
  }

  update(id: string, input: UpdateEmployeeInput, actor: SessionUser): Promise<Employee> {
    return withUniqueConflict(CONFLICTS, () =>
      this.prisma.$transaction(async (tx) => {
        await lockPeopleChanges(tx, actor.id);
        const before = await tx.user.findUnique({ where: { id }, select: employeeSelect });
        if (!before) throw new NotFoundException('Employee not found');

        const role = input.role ?? before.role;
        const isActive = input.isActive ?? before.isActive;
        if (id === actor.id && (role !== before.role || !isActive)) {
          throw new ConflictException('You cannot change your own role or deactivate yourself');
        }
        if (!isActive || !REPORTING_MANAGER_ROLES.includes(role)) {
          const reports = await tx.user.count({ where: { managerId: id, isActive: true } });
          if (reports > 0) {
            throw new ConflictException('Assign their direct reports to another manager first');
          }
        }

        // Returning employees are checked too: their old department or manager may be inactive now.
        const reactivated = isActive && !before.isActive;
        if (reactivated || input.departmentId !== undefined) {
          await this.assertDepartment(tx, orCurrent(input.departmentId, before.department));
        }
        if (reactivated || input.managerId !== undefined) {
          await this.assertManager(tx, orCurrent(input.managerId, before.manager), id);
        }

        const employee = await tx.user.update({
          where: { id },
          data: input,
          select: employeeSelect,
        });
        if (!isActive) await revokeSessions(tx, id);
        await this.audit.record(tx, {
          actorId: actor.id,
          action: 'employee.updated',
          entityType: 'User',
          entityId: id,
          before,
          after: employee,
        });
        return employee;
      }),
    );
  }

  async resetPassword(id: string, password: string, actor: SessionUser): Promise<void> {
    const passwordHash = await hash(password);
    await this.prisma.$transaction(async (tx) => {
      await lockPeopleChanges(tx, actor.id);
      const { count } = await tx.user.updateMany({ where: { id }, data: { passwordHash } });
      if (count === 0) throw new NotFoundException('Employee not found');
      await revokeSessions(tx, id);
      await this.audit.record(tx, {
        actorId: actor.id,
        action: 'employee.password_reset',
        entityType: 'User',
        entityId: id,
      });
    });
  }

  private async visibleTo(viewer: SessionUser): Promise<Prisma.UserWhereInput> {
    if (viewer.role === 'ADMIN' || viewer.role === 'FINANCE') return {};
    if (viewer.role === 'MANAGER') return { id: { in: await teamIds(this.prisma, viewer.id) } };
    return { id: viewer.id };
  }

  private async assertDepartment(tx: DbClient, departmentId: string | null): Promise<void> {
    if (!departmentId) return;
    const department = await tx.department.findFirst({
      where: { id: departmentId, isActive: true },
    });
    if (!department) throw new BadRequestException('Choose an active department');
  }

  private async assertManager(
    tx: DbClient,
    managerId: string | null,
    employeeId?: string,
  ): Promise<void> {
    if (!managerId) return;
    const manager = await tx.user.findFirst({
      where: { id: managerId, isActive: true, role: { in: [...REPORTING_MANAGER_ROLES] } },
    });
    if (!manager) throw new BadRequestException('Choose an active manager');
    if (!employeeId) return;
    if (managerId === employeeId || (await teamIds(tx, employeeId)).includes(managerId)) {
      throw new BadRequestException('This would create a loop in the reporting line');
    }
  }
}

/** Everyone below a manager, at any depth. UNION also stops the search if data ever loops. */
export async function teamIds(db: DbClient, managerId: string): Promise<string[]> {
  const rows = await db.$queryRaw<{ id: string }[]>`
    WITH RECURSIVE team AS (
      SELECT "id" FROM "User" WHERE "managerId" = ${managerId}::uuid
      UNION
      SELECT u."id" FROM "User" u JOIN team t ON u."managerId" = t."id"
    )
    SELECT "id" FROM team`;
  return rows.map((row) => row.id);
}

export async function revokeSessions(db: DbClient, userId: string): Promise<void> {
  await db.refreshToken.updateMany({
    where: { userId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

/** Undefined means the field was not sent; null means it was cleared. */
function orCurrent(sent: string | null | undefined, current: { id: string } | null): string | null {
  return sent === undefined ? (current?.id ?? null) : sent;
}
