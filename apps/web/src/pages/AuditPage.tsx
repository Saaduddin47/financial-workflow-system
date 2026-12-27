import {
  AUDIT_ENTITIES,
  type AuditEntity,
  type AuditItem,
  FINANCIAL_ENTITIES,
} from '@finance/shared';
import {
  Banknote,
  Building2,
  ChartPie,
  ChevronDown,
  FileChartColumn,
  FileText,
  History,
  Layers,
  LockKeyhole,
  type LucideIcon,
  ReceiptText,
  ShieldCheck,
  Store,
  Tag,
  UserRound,
  X,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuditLog } from '../api/reports';
import { useCurrentUser } from '../auth/auth-context';
import { EmptyState, ErrorState, PageHeader } from '../components/feedback';
import { IconTile } from '../components/IconTile';
import { ListSkeleton, Pager, SearchBox } from '../components/list-controls';
import { actionLabel, auditChanges, auditSubject, ENTITY_LABELS } from '../lib/audit';
import { formatDateTime } from '../lib/format';
import type { Tone } from '../lib/tones';
import { useFilters } from '../lib/use-filters';

const PAGE_SIZE = 20;

const LOOKS: Record<AuditEntity, { icon: LucideIcon; tone: Tone }> = {
  Expense: { icon: ReceiptText, tone: 'peacock' },
  Invoice: { icon: FileText, tone: 'plum' },
  Payment: { icon: Banknote, tone: 'marigold' },
  Budget: { icon: ChartPie, tone: 'peacock' },
  Vendor: { icon: Store, tone: 'plum' },
  PolicyRule: { icon: ShieldCheck, tone: 'coral' },
  ApprovalRule: { icon: Layers, tone: 'coral' },
  ExpenseCategory: { icon: Tag, tone: 'coral' },
  Report: { icon: FileChartColumn, tone: 'marigold' },
  User: { icon: UserRound, tone: 'coral' },
  Department: { icon: Building2, tone: 'peacock' },
};

export function AuditPage() {
  const isAdmin = useCurrentUser().role === 'ADMIN';
  const { params, page, setFilter, search, setSearch } = useFilters();
  const entities = isAdmin ? AUDIT_ENTITIES : FINANCIAL_ENTITIES;
  const entityType = entities.find((value) => value === params.get('type'));
  const entityId = params.get('entityId') ?? undefined;
  const log = useAuditLog({
    search: params.get('search') ?? undefined,
    entityType,
    entityId,
    from: params.get('from') ?? undefined,
    to: params.get('to') ?? undefined,
    page,
    pageSize: PAGE_SIZE,
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Audit trail"
        description="Who did what, and when. Entries can never be changed or removed."
      />
      {entityId && (
        <p className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-2xl bg-peacock-50 px-5 py-3 text-sm font-semibold text-peacock-800">
          You are looking at the history of one record.
          <button type="button" className="btn-secondary" onClick={() => setFilter('entityId', '')}>
            <X aria-hidden size={16} />
            Show everything
          </button>
        </p>
      )}
      <section className="card p-0! sm:p-0!">
        <div className="grid grid-cols-2 gap-3 border-b border-ink-100 p-4 xl:grid-cols-[1fr_14rem_11rem_11rem]">
          <div className="col-span-2 md:col-span-1">
            <SearchBox
              label="Search by person"
              placeholder="Name of a person"
              value={search}
              onChange={setSearch}
            />
          </div>
          <select
            aria-label="Filter by kind of record"
            className="field col-span-2 mt-0! md:col-span-1"
            value={entityType ?? ''}
            onChange={(event) => setFilter('type', event.target.value)}
          >
            <option value="">All records</option>
            {entities.map((value) => (
              <option key={value} value={value}>
                {ENTITY_LABELS[value]}
              </option>
            ))}
          </select>
          {(['from', 'to'] as const).map((name) => (
            <label key={name} className="flex min-w-0 flex-col text-xs font-semibold xl:flex-row">
              <span className="mb-1 text-ink-600 xl:sr-only">
                {name === 'from' ? 'From' : 'To'}
              </span>
              <input
                type="date"
                className="field mt-0! min-w-0"
                value={params.get(name) ?? ''}
                onChange={(event) => setFilter(name, event.target.value)}
              />
            </label>
          ))}
        </div>

        {log.isError ? (
          <ErrorState error={log.error} onRetry={() => void log.refetch()} />
        ) : !log.data ? (
          <ListSkeleton />
        ) : log.data.items.length === 0 ? (
          <EmptyState
            icon={History}
            title="No entries found"
            text="Try other dates, or clear one of the filters."
          />
        ) : (
          <ol
            className={`divide-y divide-ink-100 transition-opacity ${log.isPlaceholderData ? 'opacity-50' : ''}`}
          >
            {log.data.items.map((item) => (
              <Entry key={item.id} item={item} />
            ))}
          </ol>
        )}
        {log.data && log.data.total > 0 && (
          <Pager
            page={page}
            pageSize={PAGE_SIZE}
            total={log.data.total}
            noun={['entry', 'entries']}
            onPage={(next) => setFilter('page', String(next))}
          />
        )}
      </section>
    </div>
  );
}

const LINKS: Partial<Record<string, string>> = { Expense: '/expenses', Invoice: '/invoices' };

function Entry({ item }: { item: AuditItem }) {
  const { icon, tone } = LOOKS[item.entityType as AuditEntity] ?? LOOKS.Report;
  const subject = auditSubject(item);
  const changes = auditChanges(item);
  const path = LINKS[item.entityType];
  const canOpen = path && item.entityId && !item.isPrivate && item.action !== 'expense.deleted';

  return (
    <li className="flex gap-3 p-4 sm:gap-4 sm:px-6">
      <IconTile icon={icon} tone={tone} />
      <div className="min-w-0 flex-1 text-sm">
        <div className="flex flex-col sm:flex-row sm:justify-between sm:gap-4">
          <p className="min-w-0 font-semibold break-words">
            {actionLabel(item.action)}
            {subject && <span className="font-normal text-ink-600"> · {subject}</span>}
          </p>
          <time dateTime={item.createdAt} className="shrink-0 text-xs text-ink-600 sm:text-sm">
            {formatDateTime(item.createdAt)}
          </time>
        </div>
        <p className="text-ink-600">
          {item.actor ? item.actor.fullName : 'The system'}
          {item.ipAddress && ` · from ${item.ipAddress}`}
        </p>
        {item.isPrivate && (
          <p className="mt-2 flex items-start gap-2 text-xs text-ink-600">
            <LockKeyhole aria-hidden size={14} className="shrink-0" />
            This is about a private draft, so its details are hidden.
          </p>
        )}
        {(changes.length > 0 || canOpen) && (
          <div className="flex flex-wrap items-start gap-x-5">
            {changes.length > 0 && (
              <details className="group min-w-0 open:w-full">
                <summary className="flex min-h-10 w-fit cursor-pointer list-none items-center gap-1.5 font-semibold text-peacock-700 [&::-webkit-details-marker]:hidden">
                  Details
                  <ChevronDown
                    aria-hidden
                    size={16}
                    className="transition-transform group-open:rotate-180"
                  />
                </summary>
                <dl className="mb-2 animate-enter space-y-2 rounded-xl bg-ink-50 p-4">
                  {changes.map(({ label, before, after }) => (
                    <div key={label} className="sm:grid sm:grid-cols-[11rem_1fr] sm:gap-4">
                      <dt className="text-ink-600">{label}</dt>
                      <dd className="min-w-0 font-semibold break-words whitespace-pre-line">
                        {before !== null && (
                          <>
                            <span className="font-normal text-ink-600 line-through">{before}</span>
                            <span aria-hidden> → </span>
                            <span className="sr-only"> changed to </span>
                          </>
                        )}
                        {after}
                      </dd>
                    </div>
                  ))}
                </dl>
              </details>
            )}
            {canOpen && (
              <Link
                to={`${path}/${item.entityId}`}
                className="inline-flex min-h-10 items-center font-semibold text-peacock-700 hover:underline"
              >
                Open
              </Link>
            )}
          </div>
        )}
      </div>
    </li>
  );
}
