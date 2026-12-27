import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import {
  type ChangePasswordInput,
  changePasswordSchema,
  type CreateDepartmentInput,
  createDepartmentSchema,
  type CreateEmployeeInput,
  createEmployeeSchema,
  type EmployeeQuery,
  employeeQuerySchema,
  type ResetPasswordInput,
  resetPasswordSchema,
  type SessionUser,
  type UpdateDepartmentInput,
  updateDepartmentSchema,
  type UpdateEmployeeInput,
  updateEmployeeSchema,
  type UpdateProfileInput,
  updateProfileSchema,
} from '@finance/shared';
import { CurrentUser, Roles } from '../auth/auth.decorators.js';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import { getEnv } from '../config/env.js';
import { DepartmentsService } from './departments.service.js';
import { EmployeesService } from './employees.service.js';
import { ProfileService } from './profile.service.js';

@Controller('departments')
export class DepartmentsController {
  constructor(private readonly departments: DepartmentsService) {}

  @Roles('ADMIN', 'FINANCE', 'MANAGER')
  @Get()
  list() {
    return this.departments.list();
  }

  @Roles('ADMIN')
  @Post()
  create(
    @Body(new ZodValidationPipe(createDepartmentSchema)) input: CreateDepartmentInput,
    @CurrentUser() user: SessionUser,
  ) {
    return this.departments.create(input, user);
  }

  @Roles('ADMIN')
  @Patch(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(updateDepartmentSchema)) input: UpdateDepartmentInput,
    @CurrentUser() user: SessionUser,
  ) {
    return this.departments.update(id, input, user);
  }
}

@Controller('employees')
export class EmployeesController {
  constructor(private readonly employees: EmployeesService) {}

  @Roles('ADMIN', 'FINANCE', 'MANAGER')
  @Get()
  list(
    @Query(new ZodValidationPipe(employeeQuerySchema)) query: EmployeeQuery,
    @CurrentUser() user: SessionUser,
  ) {
    return this.employees.list(query, user);
  }

  @Roles('ADMIN', 'FINANCE')
  @Get('summary')
  summary() {
    return this.employees.summary();
  }

  @Roles('ADMIN')
  @Get('manager-options')
  managerOptions() {
    return this.employees.managerOptions();
  }

  @Roles('ADMIN', 'FINANCE', 'MANAGER')
  @Get(':id')
  get(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: SessionUser) {
    return this.employees.get(id, user);
  }

  @Roles('ADMIN')
  @Post()
  create(
    @Body(new ZodValidationPipe(createEmployeeSchema)) input: CreateEmployeeInput,
    @CurrentUser() user: SessionUser,
  ) {
    return this.employees.create(input, user);
  }

  @Roles('ADMIN')
  @Patch(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(updateEmployeeSchema)) input: UpdateEmployeeInput,
    @CurrentUser() user: SessionUser,
  ) {
    return this.employees.update(id, input, user);
  }

  @Roles('ADMIN')
  @Post(':id/password')
  @HttpCode(204)
  resetPassword(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(resetPasswordSchema)) input: ResetPasswordInput,
    @CurrentUser() user: SessionUser,
  ) {
    return this.employees.resetPassword(id, input.password, user);
  }
}

@Controller('profile')
export class ProfileController {
  constructor(private readonly profile: ProfileService) {}

  @Get()
  get(@CurrentUser() user: SessionUser) {
    return this.profile.get(user);
  }

  @Patch()
  update(
    @Body(new ZodValidationPipe(updateProfileSchema)) input: UpdateProfileInput,
    @CurrentUser() user: SessionUser,
  ) {
    return this.profile.update(input, user);
  }

  @Throttle({ default: { ttl: 60_000, limit: () => getEnv().LOGIN_ATTEMPTS_PER_MINUTE } })
  @Post('password')
  @HttpCode(204)
  changePassword(
    @Body(new ZodValidationPipe(changePasswordSchema)) input: ChangePasswordInput,
    @CurrentUser() user: SessionUser,
  ) {
    return this.profile.changePassword(input, user);
  }
}
