import { type Employee, ROLES, roleSchema } from '@finance/shared';
import { ChevronLeft, ChevronRight, Pencil, Search, UserRoundPlus, UsersRound } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useDepartments, useEmployees } from '../api/people';
import { useCurrentUser } from '../auth/auth-context';
import { Avatar } from '../components/Avatar';
import { EmptyState, ErrorState, PageHeader, StatusBadge } from '../components/feedback';
import { RoleBadge } from '../components/RoleBadge';
import { SidePanel } from '../components/SidePanel';
import { ROLE_LABELS } from '../lib/labels';
import { EmployeeForm } from './EmployeeForm';

const PAGE_SIZE = 10;

export function PeoplePage() {
  const user = useCurrentUser();
  const isAdmin = user.role === 'ADMIN';
  // Filters live in the address bar, so a filtered view can be shared or reloaded.
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState(params.get('search') ?? '');
  const [panel, setPanel] = useState<{ open: boolean; employee: Employee | null }>({
    open: false,
    employee: null,
  });

  const status = params.get('status');
  const page = Math.max(1, Math.trunc(Number(params.get('page'))) || 1);
  const people = useEmployees({
    search: params.get('search') ?? undefined,
    departmentId: params.get('department') ?? undefined,
    role: roleSchema.safeParse(params.get('role')).data,
    status: status === 'active' || status === 'inactive' ? status : undefined,
    page,
    pageSize: PAGE_SIZE,
  });
  const departments = useDepartments();

  function setFilter(name: string, value: string) {
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        if (value) next.set(name, value);
        else next.delete(name);
        if (name !== 'page') next.delete('page');
        return next;
      },
      { replace: true },
    );
  }

  const appliedSearch = params.get('search') ?? '';
  useEffect(() => {
    const trimmed = search.trim();
    if (trimmed === appliedSearch) return;
    const timer = setTimeout(() => setFilter('search', trimmed), 300);
    return () => clearTimeout(timer);
  });

  const edit = (employee: Employee) => setPanel({ open: true, employee });
  const pageCount = people.data ? Math.max(1, Math.ceil(people.data.total / PAGE_SIZE)) : 1;

  return (
    <div className="space-y-6">
      <PageHeader
        title={user.role === 'MANAGER' ? 'Your team' : 'People'}
        description={
          user.role === 'MANAGER'
            ? 'Everyone who reports to you, directly or through another manager.'
            : 'Everyone in the company, with their role and reporting line.'
        }
        action={
          isAdmin && (
            <button
              type="button"
              className="btn-primary"
              onClick={() => setPanel({ open: true, employee: null })}
            >
              <UserRoundPlus aria-hidden size={18} />
              Add person
            </button>
          )
        }
      />

      <section className="card p-0! sm:p-0!">
        <div className="grid gap-3 border-b border-ink-100 p-4 sm:grid-cols-2 lg:grid-cols-[1fr_repeat(3,11rem)]">
          <div className="relative">
            <Search
              aria-hidden
              size={18}
              className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-ink-500"
            />
            <input
              type="search"
              aria-label="Search people"
              placeholder="Name, email or code"
              className="field mt-0! pl-11"
              value={search}
              maxLength={100}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>
          <select
            aria-label="Filter by department"
            className="field mt-0!"
            value={params.get('department') ?? ''}
            onChange={(event) => setFilter('department', event.target.value)}
          >
            <option value="">All departments</option>
            {departments.data?.map((department) => (
              <option key={department.id} value={department.id}>
                {department.name}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter by role"
            className="field mt-0!"
            value={params.get('role') ?? ''}
            onChange={(event) => setFilter('role', event.target.value)}
          >
            <option value="">All roles</option>
            {ROLES.map((role) => (
              <option key={role} value={role}>
                {ROLE_LABELS[role]}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter by status"
            className="field mt-0!"
            value={status ?? ''}
            onChange={(event) => setFilter('status', event.target.value)}
          >
            <option value="">Any status</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </select>
        </div>

        {people.isError ? (
          <ErrorState error={people.error} onRetry={() => void people.refetch()} />
        ) : !people.data ? (
          <div role="status" className="space-y-3 p-4">
            <span className="sr-only">Loading…</span>
            {[0, 1, 2, 3, 4].map((key) => (
              <div key={key} className="skeleton h-14" />
            ))}
          </div>
        ) : people.data.items.length === 0 ? (
          <EmptyState
            icon={UsersRound}
            title="Nobody matches"
            text="Try a different search, or clear one of the filters."
          />
        ) : (
          <div className={`transition-opacity ${people.isPlaceholderData ? 'opacity-50' : ''}`}>
            <PeopleTable people={people.data.items} onEdit={isAdmin ? edit : undefined} />
            <PeopleCards people={people.data.items} onEdit={isAdmin ? edit : undefined} />
          </div>
        )}

        {people.data && people.data.total > 0 && (
          <div className="flex items-center justify-between gap-4 border-t border-ink-100 p-4 text-sm text-ink-600">
            <p aria-live="polite">
              {people.data.total} {people.data.total === 1 ? 'person' : 'people'}
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                aria-label="Previous page"
                className="btn-secondary px-3!"
                disabled={page <= 1}
                onClick={() => setFilter('page', String(page - 1))}
              >
                <ChevronLeft aria-hidden size={18} />
              </button>
              <span>
                {page} of {pageCount}
              </span>
              <button
                type="button"
                aria-label="Next page"
                className="btn-secondary px-3!"
                disabled={page >= pageCount}
                onClick={() => setFilter('page', String(page + 1))}
              >
                <ChevronRight aria-hidden size={18} />
              </button>
            </div>
          </div>
        )}
      </section>

      <SidePanel
        open={panel.open}
        onClose={() => setPanel((current) => ({ ...current, open: false }))}
        title={panel.employee ? `Edit ${panel.employee.fullName}` : 'Add a person'}
        description={
          panel.employee
            ? 'Changes apply immediately and are recorded in the audit log.'
            : 'They can sign in as soon as you save.'
        }
      >
        <EmployeeForm
          employee={panel.employee}
          onDone={() => setPanel((current) => ({ ...current, open: false }))}
        />
      </SidePanel>
    </div>
  );
}

interface PeopleListProps {
  people: Employee[];
  onEdit?: (employee: Employee) => void;
}

function PeopleTable({ people, onEdit }: PeopleListProps) {
  return (
    <table className="hidden w-full text-left text-sm md:table">
      <thead className="text-xs text-ink-600">
        <tr>
          <th className="px-4 py-3 font-semibold">Name</th>
          <th className="px-4 py-3 font-semibold">Role</th>
          <th className="px-4 py-3 font-semibold">Department</th>
          <th className="hidden px-4 py-3 font-semibold xl:table-cell">Reports to</th>
          <th className="px-4 py-3 font-semibold">Status</th>
          {onEdit && (
            <th className="px-4 py-3">
              <span className="sr-only">Actions</span>
            </th>
          )}
        </tr>
      </thead>
      <tbody>
        {people.map((person) => (
          <tr key={person.id} className="border-t border-ink-100 transition hover:bg-peacock-50/60">
            <td className="px-4 py-3">
              <span className="flex items-center gap-3">
                <Avatar name={person.fullName} />
                <span className="min-w-0">
                  <span className="block font-semibold">{person.fullName}</span>
                  <span className="block text-ink-600">{person.email}</span>
                </span>
              </span>
            </td>
            <td className="px-4 py-3">
              <RoleBadge role={person.role} />
            </td>
            <td className="px-4 py-3">{person.department?.name ?? '—'}</td>
            <td className="hidden px-4 py-3 xl:table-cell">{person.manager?.fullName ?? '—'}</td>
            <td className="px-4 py-3">
              <StatusBadge active={person.isActive} />
            </td>
            {onEdit && (
              <td className="px-4 py-3 text-right">
                <EditButton person={person} onEdit={onEdit} />
              </td>
            )}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function PeopleCards({ people, onEdit }: PeopleListProps) {
  return (
    <ul className="divide-y divide-ink-100 md:hidden">
      {people.map((person) => (
        <li key={person.id} className="flex items-start gap-3 p-4">
          <Avatar name={person.fullName} size="md" />
          <div className="min-w-0 flex-1 text-sm">
            <p className="font-semibold">{person.fullName}</p>
            <p className="truncate text-ink-600" title={person.email}>
              {person.email}
            </p>
            <p className="mt-1 text-ink-600">
              {person.department?.name ?? 'No department'}
              {person.manager && ` · Reports to ${person.manager.fullName}`}
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-3">
              <RoleBadge role={person.role} />
              <StatusBadge active={person.isActive} />
            </div>
          </div>
          {onEdit && <EditButton person={person} onEdit={onEdit} />}
        </li>
      ))}
    </ul>
  );
}

function EditButton({
  person,
  onEdit,
}: {
  person: Employee;
  onEdit: (employee: Employee) => void;
}) {
  return (
    <button
      type="button"
      aria-label={`Edit ${person.fullName}`}
      className="inline-flex size-11 shrink-0 items-center justify-center rounded-xl text-ink-600 transition hover:bg-white hover:text-peacock-700 hover:shadow-soft"
      onClick={() => onEdit(person)}
    >
      <Pencil aria-hidden size={17} />
    </button>
  );
}
