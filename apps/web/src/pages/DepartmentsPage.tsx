import { createDepartmentSchema, type Department, updateDepartmentSchema } from '@finance/shared';
import { Building2, Pencil, Plus } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { useCreateDepartment, useDepartments, useUpdateDepartment } from '../api/people';
import { useCurrentUser } from '../auth/auth-context';
import {
  EmptyState,
  ErrorState,
  FormError,
  PageHeader,
  StatusBadge,
  SubmitButton,
} from '../components/feedback';
import { TextField } from '../components/Field';
import { SidePanel } from '../components/SidePanel';
import { type FieldErrors, readForm, validate } from '../lib/form';

const ACCENTS = [
  'from-peacock-400 to-peacock-200',
  'from-marigold-400 to-[#ffd98a]',
  'from-coral-500 to-[#ffb59f]',
  'from-plum-500 to-[#e5a5e2]',
];

export function DepartmentsPage() {
  const isAdmin = useCurrentUser().role === 'ADMIN';
  const departments = useDepartments();
  const [panel, setPanel] = useState<{ open: boolean; department: Department | null }>({
    open: false,
    department: null,
  });
  const close = () => setPanel((current) => ({ ...current, open: false }));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Departments"
        description="Teams that people, expenses and budgets belong to."
        action={
          isAdmin && (
            <button
              type="button"
              className="btn-primary"
              onClick={() => setPanel({ open: true, department: null })}
            >
              <Plus aria-hidden size={18} />
              Add department
            </button>
          )
        }
      />

      {departments.isError ? (
        <div className="card">
          <ErrorState error={departments.error} onRetry={() => void departments.refetch()} />
        </div>
      ) : !departments.data ? (
        <div role="status" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          <span className="sr-only">Loading…</span>
          {[0, 1, 2].map((key) => (
            <div key={key} className="skeleton h-44 rounded-2xl" />
          ))}
        </div>
      ) : departments.data.length === 0 ? (
        <div className="card">
          <EmptyState
            icon={Building2}
            title="No departments yet"
            text="Add the first one to start organising people."
          />
        </div>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {departments.data.map((department, index) => (
            <li
              key={department.id}
              className="card relative overflow-hidden transition duration-300 hover:-translate-y-1 hover:shadow-lift"
            >
              <span
                aria-hidden
                className={`absolute inset-x-0 top-0 h-1.5 bg-linear-to-r ${ACCENTS[index % ACCENTS.length]}`}
              />
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="text-lg font-bold">{department.name}</h2>
                  <p className="text-sm text-ink-600">{department.code}</p>
                </div>
                {isAdmin && (
                  <button
                    type="button"
                    aria-label={`Edit ${department.name}`}
                    className="-mt-2 -mr-2 flex size-11 shrink-0 items-center justify-center rounded-xl text-ink-600 transition hover:bg-peacock-50 hover:text-peacock-700"
                    onClick={() => setPanel({ open: true, department })}
                  >
                    <Pencil aria-hidden size={17} />
                  </button>
                )}
              </div>
              <div className="mt-6 flex items-end justify-between gap-3">
                <Link
                  to={`/people?department=${department.id}`}
                  className="group flex min-h-11 items-end gap-2"
                >
                  <span className="text-3xl leading-none font-bold tabular-nums">
                    {department.memberCount}
                  </span>
                  <span className="text-sm text-ink-600 group-hover:text-peacock-700 group-hover:underline">
                    {department.memberCount === 1 ? 'active person' : 'active people'}
                  </span>
                </Link>
                <StatusBadge active={department.isActive} />
              </div>
            </li>
          ))}
        </ul>
      )}

      <SidePanel
        open={panel.open}
        onClose={close}
        title={panel.department ? `Edit ${panel.department.name}` : 'Add a department'}
        description="Changes are recorded in the audit log."
      >
        <DepartmentForm department={panel.department} onDone={close} />
      </SidePanel>
    </div>
  );
}

function DepartmentForm({
  department,
  onDone,
}: {
  department: Department | null;
  onDone: () => void;
}) {
  const create = useCreateDepartment();
  const update = useUpdateDepartment(department?.id ?? '');
  const [errors, setErrors] = useState<FieldErrors>({});

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = readForm(event.currentTarget);
    const finish = (message: string) => {
      toast.success(message);
      onDone();
    };
    if (department) {
      values.isActive = values.isActive === 'on';
      const { data, errors } = validate(updateDepartmentSchema, values);
      setErrors(errors ?? {});
      if (data) update.mutate(data, { onSuccess: () => finish(`${data.name} was updated`) });
      return;
    }
    const { data, errors } = validate(createDepartmentSchema, values);
    setErrors(errors ?? {});
    if (data) create.mutate(data, { onSuccess: () => finish(`${data.name} was added`) });
  }

  return (
    <form className="space-y-5" onSubmit={handleSubmit} noValidate>
      <TextField label="Name" name="name" defaultValue={department?.name} error={errors.name} />
      {department ? (
        <>
          <TextField label="Code" value={department.code} disabled />
          <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-ink-200 p-4 transition hover:border-peacock-400">
            <input
              type="checkbox"
              name="isActive"
              defaultChecked={department.isActive}
              className="mt-0.5 size-5 accent-peacock-700"
            />
            <span className="text-sm">
              <span className="block font-semibold">Open department</span>
              <span className="text-ink-600">Move its active people before closing it.</span>
            </span>
          </label>
        </>
      ) : (
        <TextField
          label="Code"
          name="code"
          placeholder="MKT"
          hint="Short and permanent. Used in reports."
          error={errors.code}
        />
      )}
      <FormError error={create.error ?? update.error} />
      <div className="flex gap-3">
        <SubmitButton pending={create.isPending || update.isPending}>
          {department ? 'Save changes' : 'Add department'}
        </SubmitButton>
        <button type="button" className="btn-secondary" onClick={onDone}>
          Cancel
        </button>
      </div>
    </form>
  );
}
