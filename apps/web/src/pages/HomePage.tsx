import { useCurrentUser } from '../auth/auth-context';
import { Aurora } from '../components/Aurora';
import { Avatar } from '../components/Avatar';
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
    <>
      <section className="surface-ink rounded-3xl p-6 shadow-lift sm:p-8">
        <Aurora />
        <p className="text-sm font-medium text-peacock-200">{today}</p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">
          {greeting(now.getHours())}, {user.fullName.split(' ')[0]}
        </h1>
      </section>

      <section className="card mt-6 flex flex-wrap items-center gap-5">
        <Avatar name={user.fullName} size="lg" />
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-bold">{user.fullName}</h2>
          <p className="text-sm break-words text-ink-600">
            {user.employeeCode} · {user.email}
          </p>
        </div>
        <RoleBadge role={user.role} />
      </section>
    </>
  );
}
