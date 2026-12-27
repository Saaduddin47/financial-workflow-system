import { z } from 'zod';
import { emailSchema, newPasswordSchema } from './auth.js';
import { type Role, roleSchema } from './roles.js';

/** Roles that can have people reporting to them. */
export const REPORTING_MANAGER_ROLES: readonly Role[] = ['MANAGER', 'ADMIN'];

const nameSchema = z.string().trim().min(2, 'Enter at least 2 characters').max(120);
const codeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9-]{2,20}$/, 'Use 2 to 20 letters, numbers or hyphens');
export const phoneSchema = z
  .string()
  .trim()
  .regex(/^\+?[\d\s()-]{7,20}$/, 'Enter a valid phone number')
  .nullable();

export const createDepartmentSchema = z.object({ code: codeSchema, name: nameSchema });
export const updateDepartmentSchema = z
  .object({ name: nameSchema, isActive: z.boolean() })
  .partial();

const employeeFields = z.object({
  email: emailSchema,
  fullName: nameSchema,
  phone: phoneSchema,
  jobTitle: z.string().trim().max(120).nullable(),
  role: roleSchema,
  departmentId: z.uuid().nullable(),
  managerId: z.uuid().nullable(),
});

export const createEmployeeSchema = employeeFields.extend({
  employeeCode: codeSchema,
  password: newPasswordSchema,
});
export const updateEmployeeSchema = employeeFields.extend({ isActive: z.boolean() }).partial();
export const resetPasswordSchema = z.object({ password: newPasswordSchema });

export const updateProfileSchema = z.object({ fullName: nameSchema, phone: phoneSchema }).partial();
export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Enter your current password').max(128),
  newPassword: newPasswordSchema,
});

export const employeeQuerySchema = z.object({
  search: z.string().trim().max(100).optional(),
  departmentId: z.uuid().optional(),
  role: roleSchema.optional(),
  status: z.enum(['active', 'inactive']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export type CreateDepartmentInput = z.infer<typeof createDepartmentSchema>;
export type UpdateDepartmentInput = z.infer<typeof updateDepartmentSchema>;
export type CreateEmployeeInput = z.infer<typeof createEmployeeSchema>;
export type UpdateEmployeeInput = z.infer<typeof updateEmployeeSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
export type EmployeeQuery = z.infer<typeof employeeQuerySchema>;

export interface Department {
  id: string;
  code: string;
  name: string;
  isActive: boolean;
  /** Active employees only. */
  memberCount: number;
}

export interface Employee {
  id: string;
  employeeCode: string;
  email: string;
  fullName: string;
  phone: string | null;
  jobTitle: string | null;
  role: Role;
  isActive: boolean;
  department: { id: string; name: string } | null;
  manager: { id: string; fullName: string } | null;
}

export interface ManagerOption {
  id: string;
  fullName: string;
  jobTitle: string | null;
}

export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface PeopleSummary {
  active: number;
  inactive: number;
  withoutManager: number;
  byRole: Record<Role, number>;
}
