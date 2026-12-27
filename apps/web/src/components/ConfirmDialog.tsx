import * as Dialog from '@radix-ui/react-dialog';
import type { ReactNode } from 'react';
import { FormError, SubmitButton } from './feedback';

export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  text,
  confirmLabel,
  pending,
  error,
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  text: ReactNode;
  confirmLabel: string;
  pending: boolean;
  error: unknown;
}) {
  return (
    <Dialog.Root open={open} onOpenChange={(next) => !next && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-ink-950/50 backdrop-blur-sm" />
        <Dialog.Content className="fixed inset-x-4 top-1/2 z-50 mx-auto max-w-md -translate-y-1/2 rounded-2xl bg-white p-6 shadow-lift">
          <Dialog.Title className="text-lg font-bold">{title}</Dialog.Title>
          <Dialog.Description className="mt-2 text-sm text-ink-600">{text}</Dialog.Description>
          <div className="mt-4">
            <FormError error={error} />
          </div>
          <div className="mt-5 flex justify-end gap-3">
            <Dialog.Close className="btn-secondary">Cancel</Dialog.Close>
            <SubmitButton
              type="button"
              pending={pending}
              className="btn-secondary border-coral-500! bg-coral-50! text-coral-700!"
              onClick={onConfirm}
            >
              {confirmLabel}
            </SubmitButton>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
