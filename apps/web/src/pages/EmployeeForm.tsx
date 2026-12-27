import {
  createEmployeeSchema,
  type Employee,
  resetPasswordSchema,
  ROLES,
  updateEmployeeSchema,
} from '@finance/shared';
import { type FormEvent, useState } from 'react';
import { toast } from 'sonner';
import {
  useCreateEmployee,
  useDepartments,
  useManagerOptions,
  useResetPassword,
  useUpdateEmployee,
} from '../api/people';
import { useCurrentUser } from '../auth/auth-context';
import { FormError, SubmitButton } from '../components/feedback';
import { SelectField, TextField } from '../components/Field';
import { type FieldErrors, readForm, validate } from '../lib/form';
import { ROLE_LABELS } from '../lib/labels';

const NULLABLE = ['phone', 'jobTitle', 'departmentId', 'managerId'];

export function EmployeeForm({
  employee,
  onDone,
}: {
  employee: Employee | null;
  onDone: () => void;
}) {
  const user = useCurrentUser();
  const create = useCreateEmployee();
  const update = useUpdateEmployee(employee?.id ?? '');
  const departments = useDepartments();
  const managers = useManagerOptions();
  const [errors, setErrors] = useState<FieldErrors>({});
  const isSelf = employee?.id === user.id;

  // The current choices must exist before the selects render, or saving would clear them.
  if (departments.isError || managers.isError) {
    return <FormError error={departments.error ?? managers.error} />;
  }
  if (!departments.data || !managers.data) return <div className="skeleton h-80" />;

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = readForm(event.currentTarget, NULLABLE);
    if (employee) {
      if (!isSelf) values.isActive = values.isActive === 'on';
      const { data, errors } = validate(updateEmployeeSchema, values);
      setErrors(errors ?? {});
      if (data) update.mutate(data, { onSuccess: () => finish(`${data.fullName} was updated`) });
      return;
    }
    const { data, errors } = validate(createEmployeeSchema, values);
    setErrors(errors ?? {});
    if (data) create.mutate(data, { onSuccess: () => finish(`${data.fullName} was added`) });
  }

  function finish(message: string) {
    toast.success(message);
    onDone();
  }

  return (
    <>
      <form className="space-y-5" onSubmit={handleSubmit} noValidate>
        <TextField
          label="Full name"
          name="fullName"
          autoComplete="off"
          defaultValue={employee?.fullName}
          error={errors.fullName}
        />
        <TextField
          label="Work email"
          name="email"
          type="email"
          autoComplete="off"
          defaultValue={employee?.email}
          error={errors.email}
        />
        <div className="grid gap-5 sm:grid-cols-2">
          {employee ? (
            <TextField label="Employee code" value={employee.employeeCode} disabled />
          ) : (
            <TextField
              label="Employee code"
              name="employeeCode"
              placeholder="EMP009"
              error={errors.employeeCode}
            />
          )}
          <SelectField
            label="Role"
            name="role"
            defaultValue={employee?.role ?? 'EMPLOYEE'}
            disabled={isSelf}
            hint={isSelf ? 'You cannot change your own role.' : undefined}
            error={errors.role}
          >
            {ROLES.map((role) => (
              <option key={role} value={role}>
                {ROLE_LABELS[role]}
              </option>
            ))}
          </SelectField>
          <SelectField
            label="Department"
            name="departmentId"
            defaultValue={employee?.department?.id ?? ''}
            error={errors.departmentId}
          >
            <option value="">No department</option>
            {departments.data
              .filter(({ id, isActive }) => isActive || id === employee?.department?.id)
              .map(({ id, name }) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
          </SelectField>
          <SelectField
            label="Reports to"
            name="managerId"
            defaultValue={employee?.manager?.id ?? ''}
            error={errors.managerId}
          >
            <option value="">Nobody</option>
            {managers.data
              .filter(({ id }) => id !== employee?.id)
              .map(({ id, fullName }) => (
                <option key={id} value={id}>
                  {fullName}
                </option>
              ))}
          </SelectField>
          <TextField
            label="Job title"
            name="jobTitle"
            defaultValue={employee?.jobTitle ?? ''}
            error={errors.jobTitle}
          />
          <TextField
            label="Phone"
            name="phone"
            type="tel"
            autoComplete="off"
            defaultValue={employee?.phone ?? ''}
            error={errors.phone}
          />
        </div>
        {!employee && (
          <TextField
            label="Temporary password"
            name="password"
            type="password"
            autoComplete="new-password"
            hint="At least 12 characters. Ask them to change it from their profile."
            error={errors.password}
          />
        )}
        {employee && !isSelf && (
          <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-ink-200 p-4 transition hover:border-peacock-400">
            <input
              type="checkbox"
              name="isActive"
              defaultChecked={employee.isActive}
              className="mt-0.5 size-5 accent-peacock-700"
            />
            <span className="text-sm">
              <span className="block font-semibold">Active account</span>
              <span className="text-ink-600">Clearing this signs them out straight away.</span>
            </span>
          </label>
        )}
        <FormError error={create.error ?? update.error} />
        <div className="flex gap-3">
          <SubmitButton pending={create.isPending || update.isPending}>
            {employee ? 'Save changes' : 'Add person'}
          </SubmitButton>
          <button type="button" className="btn-secondary" onClick={onDone}>
            Cancel
          </button>
        </div>
      </form>
      {employee && !isSelf && <ResetPasswordForm employee={employee} />}
    </>
  );
}

function ResetPasswordForm({ employee }: { employee: Employee }) {
  const reset = useResetPassword(employee.id);
  const [errors, setErrors] = useState<FieldErrors>({});

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const { data, errors } = validate(resetPasswordSchema, readForm(form));
    setErrors(errors ?? {});
    if (!data) return;
    reset.mutate(data.password, {
      onSuccess: () => {
        form.reset();
        toast.success(`Password reset for ${employee.fullName}`);
      },
    });
  }

  return (
    <form
      className="mt-8 space-y-4 border-t border-ink-100 pt-6"
      onSubmit={handleSubmit}
      noValidate
    >
      <h3 className="font-bold">Reset password</h3>
      <TextField
        label="New temporary password"
        name="password"
        type="password"
        autoComplete="new-password"
        hint="At least 12 characters. Their existing sessions will end."
        error={errors.password}
      />
      <FormError error={reset.error} />
      <SubmitButton pending={reset.isPending} className="btn-secondary">
        Reset password
      </SubmitButton>
    </form>
  );
}
