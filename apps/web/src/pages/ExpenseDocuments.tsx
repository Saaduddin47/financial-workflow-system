import { type ExpenseDetail, MAX_DOCUMENTS_PER_EXPENSE } from '@finance/shared';
import { Trash2 } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { toast } from 'sonner';
import { useAddDocument, useRemoveDocument } from '../api/expenses';
import { DocumentButton, DropZone } from '../components/documents';
import { errorMessage } from '../lib/form';

export function ExpenseDocuments({
  expense,
  canEdit,
}: {
  expense: ExpenseDetail;
  canEdit: boolean;
}) {
  const add = useAddDocument(expense.id);
  const remove = useRemoveDocument(expense.id);
  const { documents } = expense;

  return (
    <section className="card">
      <h2 className="font-bold">Receipts and invoices</h2>
      {documents.length === 0 && !canEdit && (
        <p className="mt-3 text-sm text-ink-600">Nothing was attached.</p>
      )}
      <ul className="mt-4 space-y-3 empty:hidden">
        <AnimatePresence initial={false}>
          {documents.map((document) => (
            <motion.li
              key={document.id}
              layout
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="flex items-center gap-1 rounded-xl border border-ink-100 transition-colors hover:border-peacock-400 hover:bg-peacock-50"
            >
              <DocumentButton
                file={document}
                linkPath={`/expenses/${expense.id}/documents/${document.id}/link`}
              />
              {canEdit && (
                <button
                  type="button"
                  aria-label={`Remove ${document.fileName}`}
                  disabled={remove.isPending}
                  className="mr-1 flex size-11 shrink-0 items-center justify-center rounded-xl text-ink-600 transition hover:bg-coral-50 hover:text-coral-700"
                  onClick={() =>
                    remove.mutate(document.id, {
                      onError: (error) => toast.error(errorMessage(error)),
                    })
                  }
                >
                  <Trash2 aria-hidden size={17} />
                </button>
              )}
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>
      {canEdit && documents.length < MAX_DOCUMENTS_PER_EXPENSE && (
        <DropZone
          label="Drop receipts here, or choose files"
          multiple
          pending={add.isPending}
          onFile={add.mutateAsync}
        />
      )}
    </section>
  );
}
