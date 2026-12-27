import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type {
  CreateDepartmentInput,
  Department,
  SessionUser,
  UpdateDepartmentInput,
} from '@finance/shared';
import { AuditService } from '../audit/audit.service.js';
import { withUniqueConflict } from '../common/unique-conflict.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { lockPeopleChanges } from './people-lock.js';

const departmentSelect = {
  id: true,
  code: true,
  name: true,
  isActive: true,
  _count: { select: { members: { where: { isActive: true } } } },
} satisfies Prisma.DepartmentSelect;

type DepartmentRow = Prisma.DepartmentGetPayload<{ select: typeof departmentSelect }>;

const CONFLICTS = {
  code: 'This department code is already used',
  name: 'This department name is already used',
};

@Injectable()
export class DepartmentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(): Promise<Department[]> {
    const rows = await this.prisma.department.findMany({
      select: departmentSelect,
      orderBy: { name: 'asc' },
    });
    return rows.map(toDepartment);
  }

  create(input: CreateDepartmentInput, actor: SessionUser): Promise<Department> {
    return withUniqueConflict(CONFLICTS, () =>
      this.prisma.$transaction(async (tx) => {
        await lockPeopleChanges(tx, actor.id);
        const row = await tx.department.create({ data: input, select: departmentSelect });
        await this.audit.record(tx, {
          actorId: actor.id,
          action: 'department.created',
          entityType: 'Department',
          entityId: row.id,
          after: input,
        });
        return toDepartment(row);
      }),
    );
  }

  update(id: string, input: UpdateDepartmentInput, actor: SessionUser): Promise<Department> {
    return withUniqueConflict(CONFLICTS, () =>
      this.prisma.$transaction(async (tx) => {
        await lockPeopleChanges(tx, actor.id);
        const before = await tx.department.findUnique({ where: { id }, select: departmentSelect });
        if (!before) throw new NotFoundException('Department not found');
        if (input.isActive === false && before._count.members > 0) {
          throw new ConflictException('Move its active employees before closing this department');
        }

        const row = await tx.department.update({
          where: { id },
          data: input,
          select: departmentSelect,
        });
        await this.audit.record(tx, {
          actorId: actor.id,
          action: 'department.updated',
          entityType: 'Department',
          entityId: id,
          before: { name: before.name, isActive: before.isActive },
          after: { name: row.name, isActive: row.isActive },
        });
        return toDepartment(row);
      }),
    );
  }
}

function toDepartment({ _count, ...department }: DepartmentRow): Department {
  return { ...department, memberCount: _count.members };
}
