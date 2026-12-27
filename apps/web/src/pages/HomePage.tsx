import { useCurrentUser } from '../auth/auth-context';
import { ROLE_LABELS } from '../lib/labels';

export function HomePage() {
  const user = useCurrentUser();
  const details = [
    ['Employee code', user.employeeCode],
    ['Email', user.email],
    ['Role', ROLE_LABELS[user.role]],
  ];

  return (
    <>
      <h1 className="text-2xl font-semibold">Welcome, {user.fullName}</h1>
      <section className="card mt-6 max-w-xl">
        <h2 className="font-medium">Your account</h2>
        <dl className="mt-4 grid grid-cols-[8rem_1fr] gap-y-2 text-sm">
          {details.map(([label, value]) => (
            <div key={label} className="contents">
              <dt className="text-slate-600">{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      </section>
    </>
  );
}
