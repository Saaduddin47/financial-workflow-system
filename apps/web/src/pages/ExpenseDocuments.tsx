import {
  DOCUMENT_TYPES,
  type ExpenseDetail,
  MAX_DOCUMENT_BYTES,
  MAX_DOCUMENTS_PER_EXPENSE,
} from '@finance/shared';
import { FileImage, FileText, LoaderCircle, Trash2, UploadCloud } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { type DragEvent, useRef, useState } from 'react';
import { toast } from 'sonner';
import { openDocument, useAddDocument, useRemoveDocument } from '../api/expenses';
import { errorMessage } from '../lib/form';
import { formatSize } from '../lib/format';

export function ExpenseDocuments({
  expense,
  canEdit,
}: {
  expense: ExpenseDetail;
  canEdit: boolean;
}) {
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
          {documents.map((document) => {
            const Icon = document.contentType === 'application/pdf' ? FileText : FileImage;
            return (
              <motion.li
                key={document.id}
                layout
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                className="flex items-center gap-1 rounded-xl border border-ink-100 transition-colors hover:border-peacock-400 hover:bg-peacock-50"
              >
                <button
                  type="button"
                  className="flex min-w-0 flex-1 items-center gap-3 p-3 text-left text-sm"
                  onClick={() => {
                    openDocument(expense.id, document.id).catch((error: unknown) =>
                      toast.error(errorMessage(error)),
                    );
                  }}
                >
                  <Icon aria-hidden size={22} className="shrink-0 text-peacock-700" />
                  <span className="min-w-0">
                    <span className="block truncate font-semibold">{document.fileName}</span>
                    <span className="block text-ink-600">
                      {formatSize(document.size)} · Open in a new tab
                    </span>
                  </span>
                </button>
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
            );
          })}
        </AnimatePresence>
      </ul>
      {canEdit && documents.length < MAX_DOCUMENTS_PER_EXPENSE && <DropZone id={expense.id} />}
    </section>
  );
}

function DropZone({ id }: { id: string }) {
  const add = useAddDocument(id);
  const input = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  async function upload(files: FileList | null) {
    // One at a time, so each upload sees the ones before it.
    for (const file of Array.from(files ?? [])) {
      if (!(DOCUMENT_TYPES as readonly string[]).includes(file.type)) {
        toast.error(`${file.name}: use a PDF, JPEG or PNG file`);
      } else if (file.size > MAX_DOCUMENT_BYTES) {
        toast.error(`${file.name}: files can be up to ${formatSize(MAX_DOCUMENT_BYTES)}`);
      } else {
        await add
          .mutateAsync(file)
          .catch((error: unknown) => toast.error(`${file.name}: ${errorMessage(error)}`));
      }
    }
    // Lets the same file be chosen again after an error.
    if (input.current) input.current.value = '';
  }

  function handleDrop(event: DragEvent) {
    event.preventDefault();
    setDragging(false);
    if (!add.isPending) void upload(event.dataTransfer.files);
  }

  return (
    <label
      onDragOver={(event) => {
        event.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={handleDrop}
      className={`mt-4 flex cursor-pointer flex-col items-center rounded-2xl border-2 border-dashed px-4 py-8 text-center transition duration-200 focus-within:border-peacock-600 ${
        dragging
          ? 'scale-[1.01] border-peacock-600 bg-peacock-50'
          : 'border-ink-200 bg-linear-to-br from-peacock-50/60 to-marigold-50/60 hover:border-peacock-400'
      }`}
    >
      {add.isPending ? (
        <LoaderCircle aria-hidden size={28} className="animate-spin text-peacock-700" />
      ) : (
        <UploadCloud aria-hidden size={28} className="text-peacock-700" />
      )}
      <span className="mt-3 text-sm font-semibold" aria-live="polite">
        {add.isPending ? 'Uploading…' : 'Drop receipts here, or choose files'}
      </span>
      <span className="mt-1 text-xs text-ink-600">
        PDF, JPEG or PNG, up to {formatSize(MAX_DOCUMENT_BYTES)} each
      </span>
      <input
        ref={input}
        type="file"
        multiple
        accept={DOCUMENT_TYPES.join(',')}
        className="sr-only"
        disabled={add.isPending}
        onChange={(event) => void upload(event.target.files)}
      />
    </label>
  );
}
