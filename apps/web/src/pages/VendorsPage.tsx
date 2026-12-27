import { formatMoney, type VendorListItem, vendorInputSchema } from '@finance/shared';
import { Mail, Pencil, Phone, Plus, Store } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { useSaveVendor, useVendors } from '../api/finance';
import { EmptyState, ErrorState, FormError, PageHeader, StatusBadge } from '../components/feedback';
import { ActiveField, FormButtons, TextField } from '../components/Field';
import { Pager, SearchBox } from '../components/list-controls';
import { SidePanel } from '../components/SidePanel';
import { type FieldErrors, readForm, validate } from '../lib/form';
import { TONES } from '../lib/tones';
import { useFilters } from '../lib/use-filters';

const PAGE_SIZE = 12;
const ACCENTS = Object.values(TONES);

export function VendorsPage() {
  const { params, page, setFilter, search, setSearch } = useFilters();
  const vendors = useVendors({
    search: params.get('search') ?? undefined,
    page,
    pageSize: PAGE_SIZE,
  });
  const [editing, setEditing] = useState<{ open: boolean; vendor?: VendorListItem }>({
    open: false,
  });
  const adding = params.get('new') === '1';
  const vendor = adding ? undefined : editing.vendor;

  function close() {
    setEditing((current) => ({ ...current, open: false }));
    if (adding) setFilter('new', '');
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Vendors"
        description="Businesses that send invoices to the company."
        action={
          <button
            type="button"
            className="btn-primary"
            onClick={() => {
              setEditing({ open: false });
              setFilter('new', '1');
            }}
          >
            <Plus aria-hidden size={18} />
            Add vendor
          </button>
        }
      />
      <div className="max-w-md">
        <SearchBox
          label="Search vendors"
          placeholder="Name or GSTIN"
          value={search}
          onChange={setSearch}
        />
      </div>

      {vendors.isError ? (
        <div className="card">
          <ErrorState error={vendors.error} onRetry={() => void vendors.refetch()} />
        </div>
      ) : !vendors.data ? (
        <div role="status" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          <span className="sr-only">Loading…</span>
          {[0, 1, 2].map((key) => (
            <div key={key} className="skeleton h-52 rounded-2xl" />
          ))}
        </div>
      ) : vendors.data.items.length === 0 ? (
        <div className="card">
          <EmptyState
            icon={Store}
            title={params.get('search') ? 'Nothing matches' : 'No vendors yet'}
            text={
              params.get('search')
                ? 'Try part of the name instead.'
                : 'Add a vendor before recording its first invoice.'
            }
          />
        </div>
      ) : (
        <>
          <ul
            className={`grid grid-cols-1 gap-4 transition-opacity sm:grid-cols-2 xl:grid-cols-3 ${vendors.isPlaceholderData ? 'opacity-50' : ''}`}
          >
            {vendors.data.items.map((item, index) => (
              <VendorCard
                key={item.id}
                vendor={item}
                accent={ACCENTS[index % ACCENTS.length] ?? ''}
                onEdit={() => setEditing({ open: true, vendor: item })}
              />
            ))}
          </ul>
          {vendors.data.total > PAGE_SIZE && (
            <div className="card p-0! *:border-t-0">
              <Pager
                page={page}
                pageSize={PAGE_SIZE}
                total={vendors.data.total}
                noun={['vendor', 'vendors']}
                onPage={(next) => setFilter('page', String(next))}
              />
            </div>
          )}
        </>
      )}

      <SidePanel
        open={adding || editing.open}
        onClose={close}
        title={vendor ? `Edit ${vendor.name}` : 'Add a vendor'}
        description="Changes are recorded in the audit log."
      >
        <VendorForm key={vendor?.id ?? 'new'} vendor={vendor} onDone={close} />
      </SidePanel>
    </div>
  );
}

function VendorCard({
  vendor,
  accent,
  onEdit,
}: {
  vendor: VendorListItem;
  accent: string;
  onEdit: () => void;
}) {
  return (
    <li className="card relative flex flex-col overflow-hidden transition duration-300 hover:-translate-y-1 hover:shadow-lift">
      <span aria-hidden className={`absolute inset-x-0 top-0 h-1.5 bg-linear-to-r ${accent}`} />
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-bold break-words">{vendor.name}</h2>
          <p className="text-sm text-ink-600">{vendor.taxId ?? 'No GSTIN'}</p>
        </div>
        <button
          type="button"
          aria-label={`Edit ${vendor.name}`}
          className="-mt-2 -mr-2 flex size-11 shrink-0 items-center justify-center rounded-xl text-ink-600 transition hover:bg-peacock-50 hover:text-peacock-700"
          onClick={onEdit}
        >
          <Pencil aria-hidden size={17} />
        </button>
      </div>
      <div className="mt-3 space-y-1.5 text-sm text-ink-600">
        {vendor.email && (
          <p className="flex items-center gap-2">
            <Mail aria-hidden size={15} className="shrink-0" />
            <span className="truncate">{vendor.email}</span>
          </p>
        )}
        {vendor.phone && (
          <p className="flex items-center gap-2">
            <Phone aria-hidden size={15} className="shrink-0" />
            {vendor.phone}
          </p>
        )}
      </div>
      <div className="mt-auto flex items-end justify-between gap-3 pt-5">
        <div>
          <p className="text-xl font-bold tabular-nums">{formatMoney(vendor.unpaidTotal)}</p>
          <p className="text-sm text-ink-600">verified and unpaid</p>
        </div>
        <StatusBadge active={vendor.isActive} />
      </div>
      <Link
        to={`/invoices?vendor=${vendor.id}`}
        className="mt-3 flex min-h-11 items-center border-t border-ink-100 pt-3 text-sm font-semibold text-peacock-700 hover:underline"
      >
        {vendor.invoiceCount} {vendor.invoiceCount === 1 ? 'invoice' : 'invoices'}
      </Link>
    </li>
  );
}

function VendorForm({ vendor, onDone }: { vendor?: VendorListItem; onDone: () => void }) {
  const save = useSaveVendor(vendor?.id);
  const [errors, setErrors] = useState<FieldErrors>({});

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = readForm(event.currentTarget, ['taxId', 'email', 'phone']);
    const { data, errors } = validate(vendorInputSchema, {
      ...values,
      isActive: vendor ? values.isActive === 'on' : true,
    });
    setErrors(errors ?? {});
    if (!data) return;
    save.mutate(data, {
      onSuccess: () => {
        toast.success(`${data.name} was ${vendor ? 'updated' : 'added'}`);
        onDone();
      },
    });
  }

  return (
    <form className="space-y-5" onSubmit={handleSubmit} noValidate>
      <TextField
        label="Name"
        name="name"
        autoComplete="off"
        defaultValue={vendor?.name}
        error={errors.name}
      />
      <TextField
        label="GSTIN (optional)"
        name="taxId"
        autoComplete="off"
        placeholder="29ABCDE1234F1Z5"
        hint="Stops the same business from being added twice."
        defaultValue={vendor?.taxId ?? ''}
        error={errors.taxId}
      />
      <TextField
        label="Email (optional)"
        name="email"
        type="email"
        autoComplete="off"
        defaultValue={vendor?.email ?? ''}
        error={errors.email}
      />
      <TextField
        label="Phone (optional)"
        name="phone"
        type="tel"
        autoComplete="off"
        defaultValue={vendor?.phone ?? ''}
        error={errors.phone}
      />
      {vendor && <ActiveField label="Can receive new invoices" defaultChecked={vendor.isActive} />}
      <FormError error={save.error} />
      <FormButtons pending={save.isPending} onCancel={onDone} />
    </form>
  );
}
