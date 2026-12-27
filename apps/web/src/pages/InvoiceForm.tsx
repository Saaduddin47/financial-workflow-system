import { companyToday, type InvoiceDetail, invoiceInputSchema } from '@finance/shared';
import { type FormEvent, useState } from 'react';
import { Link } from 'react-router-dom';
import { useSaveInvoice, useVendorOptions } from '../api/finance';
import { useDepartments } from '../api/people';
import { ErrorState, FormError, SubmitButton } from '../components/feedback';
import { SelectField, TextAreaField, TextField } from '../components/Field';
import { type FieldErrors, readForm, validate } from '../lib/form';

interface Option {
  id: string;
  name: string;
}

/** Keeps the current choice selectable after it was closed. */
const withCurrent = (options: Option[], current?: Option) =>
  !current || options.some((option) => option.id === current.id) ? options : [current, ...options];

export function InvoiceForm({
  invoice,
  onSaved,
  onCancel,
}: {
  invoice?: InvoiceDetail;
  onSaved: (invoice: InvoiceDetail) => void;
  onCancel: () => void;
}) {
  const vendors = useVendorOptions();
  const departments = useDepartments();
  const save = useSaveInvoice(invoice?.id);
  const [errors, setErrors] = useState<FieldErrors>({});

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const { data, errors } = validate(invoiceInputSchema, readForm(event.currentTarget));
    setErrors(errors ?? {});
    if (data) save.mutate(data, { onSuccess: onSaved });
  }

  if (vendors.isError || departments.isError) {
    return (
      <ErrorState
        error={vendors.error ?? departments.error}
        onRetry={() => {
          void vendors.refetch();
          void departments.refetch();
        }}
      />
    );
  }
  if (!vendors.data || !departments.data) return <div className="skeleton h-96" />;

  const open = departments.data.filter((department) => department.isActive);
  return (
    <form className="space-y-5" onSubmit={handleSubmit} noValidate>
      <div>
        <SelectField
          label="Vendor"
          name="vendorId"
          defaultValue={invoice?.vendor.id ?? ''}
          error={errors.vendorId}
        >
          <option value="" disabled>
            Choose a vendor
          </option>
          {withCurrent(vendors.data, invoice?.vendor).map(({ id, name }) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </SelectField>
        <Link
          to="/vendors?new=1"
          className="mt-1 inline-flex min-h-10 items-center text-sm font-semibold text-peacock-700 hover:underline"
        >
          Add a new vendor
        </Link>
      </div>
      <TextField
        label="Invoice number"
        name="invoiceNumber"
        autoComplete="off"
        hint="Exactly as printed. The same number from this vendor is refused."
        defaultValue={invoice?.invoiceNumber}
        error={errors.invoiceNumber}
      />
      <TextField
        label="Amount (₹)"
        name="amount"
        inputMode="decimal"
        autoComplete="off"
        placeholder="1250.50"
        defaultValue={invoice?.amount}
        error={errors.amount}
      />
      <div className="grid gap-5 sm:grid-cols-2">
        <TextField
          label="Invoice date"
          name="invoiceDate"
          type="date"
          max={companyToday()}
          defaultValue={invoice?.invoiceDate ?? companyToday()}
          error={errors.invoiceDate}
        />
        <TextField
          label="Due date"
          name="dueDate"
          type="date"
          defaultValue={invoice?.dueDate}
          error={errors.dueDate}
        />
      </div>
      <SelectField
        label="Department"
        name="departmentId"
        hint="Whose budget this belongs to."
        defaultValue={invoice?.department.id ?? ''}
        error={errors.departmentId}
      >
        <option value="" disabled>
          Choose a department
        </option>
        {withCurrent(open, invoice?.department).map(({ id, name }) => (
          <option key={id} value={id}>
            {name}
          </option>
        ))}
      </SelectField>
      <TextAreaField
        label="What was it for?"
        name="description"
        placeholder="Cloud hosting for December"
        defaultValue={invoice?.description}
        error={errors.description}
      />
      <FormError error={save.error} />
      <div className="flex gap-3">
        <SubmitButton pending={save.isPending}>
          {invoice ? 'Save changes' : 'Save and add document'}
        </SubmitButton>
        <button type="button" className="btn-secondary" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}
