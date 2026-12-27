import { changePasswordSchema, type Employee, updateProfileSchema } from '@finance/shared';
import { type FormEvent, useState } from 'react';
import { toast } from 'sonner';
import { useChangePassword, useProfile, useUpdateProfile } from '../api/people';
import { useAuth } from '../auth/auth-context';
import { Aurora } from '../components/Aurora';
import { Avatar } from '../components/Avatar';
import { ErrorState, FormError, SubmitButton } from '../components/feedback';
import { TextField } from '../components/Field';
import { RoleBadge } from '../components/RoleBadge';
import { type FieldErrors, readForm, validate } from '../lib/form';

export function ProfilePage() {
  const profile = useProfile();

  if (profile.isError) {
    return (
      <div className="card">
        <ErrorState error={profile.error} onRetry={() => void profile.refetch()} />
      </div>
    );
  }
  if (!profile.data) return <div className="skeleton h-96 rounded-3xl" />;

  const person = profile.data;
  return (
    <div className="space-y-6">
      <section className="surface-ink flex flex-wrap items-center gap-5 rounded-3xl p-6 shadow-lift sm:p-8">
        <Aurora />
        <Avatar name={person.fullName} size="lg" />
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{person.fullName}</h1>
          <p className="break-words text-white/80">
            {[person.jobTitle, person.department?.name].filter(Boolean).join(' · ') || person.email}
          </p>
        </div>
        <RoleBadge role={person.role} />
      </section>
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <DetailsForm person={person} />
        <PasswordForm />
      </div>
    </div>
  );
}

function DetailsForm({ person }: { person: Employee }) {
  const { updateUser } = useAuth();
  const update = useUpdateProfile();
  const [errors, setErrors] = useState<FieldErrors>({});

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const { data, errors } = validate(
      updateProfileSchema,
      readForm(event.currentTarget, ['phone']),
    );
    setErrors(errors ?? {});
    if (!data) return;
    update.mutate(data, {
      onSuccess: ({ fullName }) => {
        updateUser({ fullName });
        toast.success('Your details were saved');
      },
    });
  }

  return (
    <form className="card space-y-5" onSubmit={handleSubmit} noValidate>
      <h2 className="text-lg font-bold">Your details</h2>
      <TextField
        label="Full name"
        name="fullName"
        autoComplete="name"
        defaultValue={person.fullName}
        error={errors.fullName}
      />
      <TextField
        label="Phone"
        name="phone"
        type="tel"
        autoComplete="tel"
        defaultValue={person.phone ?? ''}
        error={errors.phone}
      />
      <TextField label="Work email" value={person.email} disabled />
      <TextField
        label="Reports to"
        value={person.manager?.fullName ?? 'Nobody'}
        disabled
        hint="An administrator can change your email, role, department and manager."
      />
      <FormError error={update.error} />
      <SubmitButton pending={update.isPending}>Save details</SubmitButton>
    </form>
  );
}

function PasswordForm() {
  const { signOut } = useAuth();
  const change = useChangePassword();
  const [errors, setErrors] = useState<FieldErrors>({});

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = readForm(event.currentTarget);
    const { data, errors } = validate(changePasswordSchema, values);
    if (!data) {
      setErrors(errors);
      return;
    }
    if (values.confirmPassword !== data.newPassword) {
      setErrors({ confirmPassword: 'The passwords do not match' });
      return;
    }
    setErrors({});
    change.mutate(data, {
      onSuccess: () => {
        toast.success('Password changed. Sign in with your new password.');
        void signOut();
      },
    });
  }

  return (
    <form className="card space-y-5" onSubmit={handleSubmit} noValidate>
      <div>
        <h2 className="text-lg font-bold">Password</h2>
        <p className="mt-1 text-sm text-ink-600">
          Changing it ends your sessions, so you will sign in again.
        </p>
      </div>
      <TextField
        label="Current password"
        name="currentPassword"
        type="password"
        autoComplete="current-password"
        error={errors.currentPassword}
      />
      <TextField
        label="New password"
        name="newPassword"
        type="password"
        autoComplete="new-password"
        hint="At least 12 characters."
        error={errors.newPassword}
      />
      <TextField
        label="Confirm new password"
        name="confirmPassword"
        type="password"
        autoComplete="new-password"
        error={errors.confirmPassword}
      />
      <FormError error={change.error} />
      <SubmitButton pending={change.isPending}>Change password</SubmitButton>
    </form>
  );
}
