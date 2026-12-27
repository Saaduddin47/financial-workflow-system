import { DOCUMENT_TYPES } from '@finance/shared';
import { FileImage, FileText, LoaderCircle, UploadCloud } from 'lucide-react';
import { type DragEvent, useRef, useState } from 'react';
import { toast } from 'sonner';
import { openDocument } from '../api/documents';
import { errorMessage } from '../lib/form';
import { formatSize } from '../lib/format';
import { UPLOAD_LIMIT_BYTES } from '../lib/upload-limit';

export function DocumentButton({
  file,
  linkPath,
}: {
  file: { fileName: string; contentType: string; size: number };
  linkPath: string;
}) {
  const Icon = file.contentType === 'application/pdf' ? FileText : FileImage;
  return (
    <button
      type="button"
      className="flex min-w-0 flex-1 items-center gap-3 p-3 text-left text-sm"
      onClick={() => {
        openDocument(linkPath).catch((error: unknown) => toast.error(errorMessage(error)));
      }}
    >
      <Icon aria-hidden size={22} className="shrink-0 text-peacock-700" />
      <span className="min-w-0">
        <span className="block truncate font-semibold">{file.fileName}</span>
        <span className="block text-ink-600">{formatSize(file.size)} · Open in a new tab</span>
      </span>
    </button>
  );
}

export function DropZone({
  label,
  multiple = false,
  pending,
  onFile,
}: {
  label: string;
  multiple?: boolean;
  pending: boolean;
  onFile: (file: File) => Promise<unknown>;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  async function upload(files: FileList | null) {
    const chosen = Array.from(files ?? []).slice(0, multiple ? undefined : 1);
    // One at a time, so each upload sees the ones before it.
    for (const file of chosen) {
      if (!(DOCUMENT_TYPES as readonly string[]).includes(file.type)) {
        toast.error(`${file.name}: use a PDF, JPEG or PNG file`);
      } else if (file.size > UPLOAD_LIMIT_BYTES) {
        toast.error(`${file.name}: files can be up to ${formatSize(UPLOAD_LIMIT_BYTES)}`);
      } else {
        await onFile(file).catch((error: unknown) =>
          toast.error(`${file.name}: ${errorMessage(error)}`),
        );
      }
    }
    // Lets the same file be chosen again after an error.
    if (input.current) input.current.value = '';
  }

  function handleDrop(event: DragEvent) {
    event.preventDefault();
    setDragging(false);
    if (!pending) void upload(event.dataTransfer.files);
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
      {pending ? (
        <LoaderCircle aria-hidden size={28} className="animate-spin text-peacock-700" />
      ) : (
        <UploadCloud aria-hidden size={28} className="text-peacock-700" />
      )}
      <span className="mt-3 text-sm font-semibold" aria-live="polite">
        {pending ? 'Uploading…' : label}
      </span>
      <span className="mt-1 text-xs text-ink-600">
        PDF, JPEG or PNG, up to {formatSize(UPLOAD_LIMIT_BYTES)}
        {multiple && ' each'}
      </span>
      <input
        ref={input}
        type="file"
        multiple={multiple}
        accept={DOCUMENT_TYPES.join(',')}
        className="sr-only"
        disabled={pending}
        onChange={(event) => void upload(event.target.files)}
      />
    </label>
  );
}
