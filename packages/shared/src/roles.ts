import { z } from 'zod';

export const ROLES = ['EMPLOYEE', 'MANAGER', 'FINANCE', 'ADMIN'] as const;

export const roleSchema = z.enum(ROLES);

export type Role = z.infer<typeof roleSchema>;
