import { formatMoney } from '@finance/shared';
import {
  ArrowRight,
  Building2,
  ClipboardCheck,
  ReceiptText,
  UserRoundCheck,
  UserRoundX,
  Users,
  Waypoints,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { useWaitingCount } from '../api/approvals';
import { useExpenseSummary } from '../api/expenses';
import { useDepartments, useEmployees, usePeopleSummary, useProfile } from '../api/people';
import { useCurrentUser } from '../auth/auth-context';
import { Aurora } from '../components/Aurora';
import { Avatar } from '../components/Avatar';
import { BarList, DonutChart, StatCard } from '../components/charts';
import { EmptyState, ErrorState } from '../components/feedback';
import { RoleBadge } from '../components/RoleBadge';

function greeting(hour: number): string {
  if (hour < 12) return 'Good morning';
  return hour < 17 ? 'Good afternoon' : 'Good evening';
}

export function HomePage() {
  const user = useCurrentUser();
  const now = new Date();
  const today = new Intl.DateTimeFormat('en-IN', { dateStyle: 'full' }).format(now);

  return (
    <div className="space-y-6">
      <section className="surface-ink rounded-3xl p-6 shadow-lift sm:p-8">
        <Aurora />
        <p className="text-sm font-medium text-peacock-200">{today}</p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">
          {greeting(now.getHours())}, {user.fullName.split(' ')[0]}
        </h1>
      </section>
      {user.role !== 'EMPLOYEE' && <WaitingApprovals />}
      <ExpenseOverview />
      {(user.role === 'ADMIN' || user.role === 'FINANCE') && <OrganisationOverview />}
      {user.role === 'MANAGER' && <TeamOverview />}
      <ProfileCard />
    </div>
  );
}

function WaitingApprovals() {
  const waiting = useWaitingCount(true);
  if (waiting === 0) return null;
  return (
    <Link
      to="/approvals"
      className="group flex items-center gap-4 rounded-2xl bg-linear-to-r from-marigold-400 to-[#ffd98a] p-5 shadow-soft transition duration-300 hover:-translate-y-1 hover:shadow-lift sm:p-6"
    >
      <span
        aria-hidden
        className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-ink-950 text-marigold-400"
      >
        <ClipboardCheck size={22} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-lg font-bold">
          {waiting} {waiting === 1 ? 'expense needs' : 'expenses need'} your decision
        </span>
        <span className="block text-sm">Review the details and receipts</span>
      </span>
      <ArrowRight
        aria-hidden
        size={22}
        className="shrink-0 transition-transform group-hover:translate-x-1"
      />
    </Link>
  );
}

function ExpenseOverview() {
  const summary = useExpenseSummary();

  if (summary.isError) {
    return (
      <div className="card">
        <ErrorState error={summary.error} onRetry={() => void summary.refetch()} />
      </div>
    );
  }
  if (!summary.data) return <div className="skeleton h-52 rounded-2xl" />;

  const { drafts, inReview, needsReply, monthTotal, monthByCategory } = summary.data;
  return (
    <section className="card grid gap-8 lg:grid-cols-2">
      <div className="flex flex-col">
        <h2 className="font-bold">Your expenses</h2>
        <p className="mt-4 text-3xl font-bold tracking-tight tabular-nums sm:text-4xl">
          {formatMoney(monthTotal)}
        </p>
        <p className="mt-1 text-sm text-ink-600">Submitted for this month</p>
        <div className="mt-5 flex flex-wrap gap-2 text-sm font-semibold">
          <Link
            to="/expenses?status=DRAFT"
            className="flex min-h-11 items-center gap-2 rounded-xl bg-ink-50 text-ink-900 px-4 transition hover:-translate-y-0.5 hover:shadow-soft"
          >
            <span className="tabular-nums">{drafts}</span> {drafts === 1 ? 'draft' : 'drafts'}
          </Link>
          <Link
            to="/expenses?status=SUBMITTED"
            className="flex min-h-11 items-center gap-2 rounded-xl bg-plum-50 text-plum-700 px-4 transition hover:-translate-y-0.5 hover:shadow-soft"
          >
            <span className="tabular-nums">{inReview}</span> in review
          </Link>
          {needsReply > 0 && (
            <Link
              to="/expenses?status=INFO_REQUESTED"
              className="flex min-h-11 items-center gap-2 rounded-xl bg-marigold-50 text-marigold-700 px-4 transition hover:-translate-y-0.5 hover:shadow-soft"
            >
              <span className="tabular-nums">{needsReply}</span>{' '}
              {needsReply === 1 ? 'needs' : 'need'} your reply
            </Link>
          )}
        </div>
      </div>
      {monthByCategory.length ? (
        <div>
          <h3 className="mb-4 text-sm font-semibold text-ink-600">By category</h3>
          <BarList
            items={monthByCategory.map(({ name, amount }) => ({
              id: name,
              label: name,
              value: Number(amount),
              display: formatMoney(amount),
            }))}
          />
        </div>
      ) : (
        <div className="flex flex-col items-center justify-center rounded-2xl bg-linear-to-br from-peacock-50 to-marigold-50 p-6 text-center">
          <ReceiptText aria-hidden size={28} className="text-peacock-700" />
          <p className="mt-3 font-semibold">Nothing submitted this month</p>
          <Link to="/expenses?new=1" className="btn-primary mt-4">
            Add an expense
          </Link>
        </div>
      )}
    </section>
  );
}

function OrganisationOverview() {
  const summary = usePeopleSummary();
  const departments = useDepartments();

  if (summary.isError || departments.isError) {
    return (
      <div className="card">
        <ErrorState
          error={summary.error ?? departments.error}
          onRetry={() => {
            void summary.refetch();
            void departments.refetch();
          }}
        />
      </div>
    );
  }
  if (!summary.data || !departments.data) return <OverviewSkeleton />;

  const { active, inactive, withoutManager, byRole } = summary.data;
  const open = departments.data.filter((department) => department.isActive);

  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard icon={UserRoundCheck} label="Active people" value={active} tone="peacock" />
        <StatCard icon={Building2} label="Open departments" value={open.length} tone="marigold" />
        <StatCard icon={Waypoints} label="Without a manager" value={withoutManager} tone="plum" />
        <StatCard icon={UserRoundX} label="Inactive accounts" value={inactive} tone="coral" />
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="card">
          <h2 className="font-bold">People by role</h2>
          <div className="mt-5">
            <DonutChart
              caption="active"
              slices={[
                { label: 'Employees', value: byRole.EMPLOYEE, color: '#2cc5b4' },
                { label: 'Managers', value: byRole.MANAGER, color: '#ffb42e' },
                { label: 'Finance', value: byRole.FINANCE, color: '#b04fae' },
                { label: 'Administrators', value: byRole.ADMIN, color: '#ff6b57' },
              ]}
            />
          </div>
        </section>
        <section className="card">
          <h2 className="font-bold">People by department</h2>
          <div className="mt-5">
            {open.length ? (
              <BarList
                items={open.map(({ id, name, memberCount }) => ({
                  id,
                  label: name,
                  value: memberCount,
                }))}
              />
            ) : (
              <EmptyState
                icon={Building2}
                title="No open departments"
                text="Departments appear here once an administrator adds them."
              />
            )}
          </div>
        </section>
      </div>
    </>
  );
}

function TeamOverview() {
  const team = useEmployees({ status: 'active', pageSize: 6 });

  return (
    <section className="card">
      <div className="flex items-center justify-between gap-4">
        <h2 className="font-bold">Your team{team.data ? ` (${team.data.total})` : ''}</h2>
        <Link
          to="/people"
          className="group flex min-h-11 items-center gap-1.5 text-sm font-semibold text-peacock-700"
        >
          View everyone
          <ArrowRight
            aria-hidden
            size={16}
            className="transition-transform group-hover:translate-x-1"
          />
        </Link>
      </div>
      {team.isError ? (
        <ErrorState error={team.error} onRetry={() => void team.refetch()} />
      ) : !team.data ? (
        <div className="skeleton mt-4 h-24" />
      ) : team.data.total === 0 ? (
        <EmptyState
          icon={Users}
          title="Nobody reports to you yet"
          text="An administrator can assign people to your team."
        />
      ) : (
        <ul className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {team.data.items.map((person) => (
            <li
              key={person.id}
              className="flex items-center gap-3 rounded-xl border border-ink-100 p-3 transition hover:border-peacock-400 hover:bg-peacock-50"
            >
              <Avatar name={person.fullName} />
              <span className="min-w-0 text-sm">
                <span className="block truncate font-semibold">{person.fullName}</span>
                <span className="block truncate text-ink-600">
                  {person.jobTitle ?? person.employeeCode}
                </span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function ProfileCard() {
  const user = useCurrentUser();
  const profile = useProfile();
  const details = [
    ['Department', profile.data?.department?.name],
    ['Reports to', profile.data?.manager?.fullName],
    ['Job title', profile.data?.jobTitle],
  ];

  return (
    <section className="card">
      <div className="flex flex-wrap items-center gap-4">
        <Avatar name={user.fullName} size="lg" />
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-bold">{user.fullName}</h2>
          <p className="text-sm break-words text-ink-600">
            {user.employeeCode} · {user.email}
          </p>
        </div>
        <RoleBadge role={user.role} />
      </div>
      {profile.data && (
        <dl className="mt-5 grid gap-4 border-t border-ink-100 pt-5 text-sm sm:grid-cols-3">
          {details.map(([label, value]) => (
            <div key={label}>
              <dt className="text-ink-600">{label}</dt>
              <dd className="mt-0.5 font-semibold">{value ?? 'Not set'}</dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}

function OverviewSkeleton() {
  return (
    <div role="status" className="space-y-6">
      <span className="sr-only">Loading…</span>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((key) => (
          <div key={key} className="skeleton h-40 rounded-2xl" />
        ))}
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="skeleton h-64 rounded-2xl" />
        <div className="skeleton h-64 rounded-2xl" />
      </div>
    </div>
  );
}
