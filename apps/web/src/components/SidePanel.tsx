import * as Dialog from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import type { ReactNode } from 'react';

interface SidePanelProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description: string;
  children: ReactNode;
}

/** Slides in from the right on larger screens and fills the width on phones. */
export function SidePanel({ open, onClose, title, description, children }: SidePanelProps) {
  return (
    <Dialog.Root open={open} onOpenChange={(next) => !next && onClose()}>
      <AnimatePresence>
        {open && (
          <Dialog.Portal forceMount>
            <Dialog.Overlay asChild forceMount>
              <motion.div
                className="fixed inset-0 z-40 bg-ink-950/50 backdrop-blur-sm"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
              />
            </Dialog.Overlay>
            <Dialog.Content asChild forceMount>
              <motion.div
                className="fixed inset-y-0 right-0 z-50 flex w-full max-w-lg flex-col bg-white shadow-lift"
                initial={{ x: '100%' }}
                animate={{ x: 0 }}
                exit={{ x: '100%' }}
                transition={{ type: 'spring', stiffness: 380, damping: 40 }}
              >
                <div className="flex items-start justify-between gap-4 border-b border-ink-100 p-5 sm:p-6">
                  <div>
                    <Dialog.Title className="text-xl font-bold">{title}</Dialog.Title>
                    <Dialog.Description className="mt-1 text-sm text-ink-600">
                      {description}
                    </Dialog.Description>
                  </div>
                  <Dialog.Close
                    aria-label="Close"
                    className="-mt-2 -mr-2 flex size-11 shrink-0 items-center justify-center rounded-xl text-ink-600 transition hover:bg-ink-50 hover:text-ink-950"
                  >
                    <X aria-hidden size={20} />
                  </Dialog.Close>
                </div>
                <div className="flex-1 overflow-y-auto p-5 sm:p-6">{children}</div>
              </motion.div>
            </Dialog.Content>
          </Dialog.Portal>
        )}
      </AnimatePresence>
    </Dialog.Root>
  );
}
