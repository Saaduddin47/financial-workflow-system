import { companyToday, type ExpenseDetail, expenseInputSchema } from '@finance/shared';
import { type FormEvent, useState } from 'react';
import { useCategories, useCreateExpense, useUpdateExpense } from '../api/expenses';
import { ErrorState, FormError, SubmitButton } from '../components/feedback';
import { SelectField, TextAreaField, TextField } from '../components/Field';
import { type FieldErrors, readForm, validate } from '../lib/form';

export function ExpenseForm({
  expense,
  onSaved,
  onCancel,
}: {
  expense?: ExpenseDetail;
  onSaved: (expense: ExpenseDetail) => void;
  onCancel: () => void;
}) {
  const categories = useCategories();
  const create = useCreateExpense();
  const update = useUpdateExpense(expense?.id ?? '');
  const save = expense ? update : create;
  const [errors, setErrors] = useState<FieldErrors>({});

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = readForm(event.currentTarget, ['invoiceNumber']);
    const { data, errors } = validate(expenseInputSchema, values);
    setErrors(errors ?? {});
    if (data) save.mutate(data, { onSuccess: onSaved });
  }

  if (categories.isError) {
    return <ErrorState error={categories.error} onRetry={() => void categories.refetch()} />;
  }
  if (!categories.data) return <div className="skeleton h-80" />;

  return (
    <form className="space-y-5" onSubmit={handleSubmit} noValidate>
      <div className="grid gap-5 sm:grid-cols-2">
        <TextField
          label="Amount (₹)"
          name="amount"
          inputMode="decimal"
          autoComplete="off"
          placeholder="1250.50"
          defaultValue={expense?.amount}
          error={errors.amount}
        />
        <TextField
          label="Date"
          name="expenseDate"
          type="date"
          max={companyToday()}
          defaultValue={expense?.expenseDate ?? companyToday()}
          error={errors.expenseDate}
        />
      </div>
      <SelectField
        label="Category"
        name="categoryId"
        defaultValue={expense?.category.id ?? ''}
        error={errors.categoryId}
      >
        <option value="" disabled>
          Choose a category
        </option>
        {categories.data
          .filter((category) => category.isActive || category.id === expense?.category.id)
          .map((category) => (
            <option key={category.id} value={category.id}>
              {category.name}
            </option>
          ))}
      </SelectField>
      <TextField
        label="Merchant"
        name="merchant"
        autoComplete="off"
        placeholder="Who was paid"
        defaultValue={expense?.merchant}
        error={errors.merchant}
      />
      <TextField
        label="Invoice or bill number (optional)"
        name="invoiceNumber"
        autoComplete="off"
        hint="Helps catch bills that were already claimed."
        defaultValue={expense?.invoiceNumber ?? ''}
        error={errors.invoiceNumber}
      />
      <TextAreaField
        label="What was it for?"
        name="description"
        placeholder="Client lunch with the Pune team"
        defaultValue={expense?.description}
        error={errors.description}
      />
      <FormError error={save.error} />
      <div className="flex gap-3">
        <SubmitButton pending={save.isPending}>
          {expense ? 'Save changes' : 'Save and add receipts'}
        </SubmitButton>
        <button type="button" className="btn-secondary" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}
