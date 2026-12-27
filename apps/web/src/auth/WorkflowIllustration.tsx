import { BadgeCheck, Banknote, ReceiptText, UserRoundCheck } from 'lucide-react';
import { motion } from 'motion/react';

const STEPS = [
  { icon: ReceiptText, title: 'Submit', text: 'Add an expense and its receipt', color: '#2cc5b4' },
  {
    icon: UserRoundCheck,
    title: 'Manager review',
    text: 'Your manager approves or asks for details',
    color: '#ffb42e',
  },
  {
    icon: BadgeCheck,
    title: 'Finance check',
    text: 'Policy and budget are verified',
    color: '#ff9d8f',
  },
  {
    icon: Banknote,
    title: 'Reimbursed',
    text: 'Payment is recorded and traceable',
    color: '#dba0da',
  },
];

export function WorkflowIllustration() {
  return (
    <ol className="relative space-y-3">
      <motion.span
        aria-hidden
        className="absolute top-8 bottom-8 left-[2.35rem] w-0.5 origin-top bg-linear-to-b from-peacock-400 via-marigold-400 to-plum-500"
        initial={{ scaleY: 0 }}
        animate={{ scaleY: 1 }}
        transition={{ duration: 1.4, ease: 'easeInOut', delay: 0.3 }}
      />
      {STEPS.map(({ icon: Icon, title, text, color }, index) => (
        <motion.li
          key={title}
          className="relative flex items-center gap-4 rounded-2xl border border-white/10 bg-white/5 p-4 backdrop-blur-sm"
          initial={{ opacity: 0, x: -24 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.5, delay: 0.25 + index * 0.25, ease: 'easeOut' }}
        >
          <span
            className="z-10 flex size-11 shrink-0 items-center justify-center rounded-xl text-ink-950"
            style={{ backgroundColor: color }}
          >
            <Icon aria-hidden size={20} />
          </span>
          <span>
            <span className="block font-semibold">{title}</span>
            <span className="block text-sm text-white/75">{text}</span>
          </span>
        </motion.li>
      ))}
    </ol>
  );
}
