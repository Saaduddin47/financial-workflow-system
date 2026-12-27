import type { LucideIcon } from 'lucide-react';
import { animate, motion, useReducedMotion } from 'motion/react';
import { useEffect, useState } from 'react';
import { type Tone, TONES } from '../lib/tones';

export function StatCard({
  icon: Icon,
  label,
  value,
  tone,
}: {
  icon: LucideIcon;
  label: string;
  /** Numbers count up. Text, such as an amount of money, is shown as it is. */
  value: number | string;
  tone: Tone;
}) {
  return (
    <div className="card group relative flex items-center gap-4 overflow-hidden transition duration-300 hover:-translate-y-1 hover:shadow-lift sm:block">
      <span
        aria-hidden
        className={`absolute -top-10 -right-10 size-28 rounded-full bg-linear-to-br opacity-20 transition-transform duration-500 group-hover:scale-150 ${TONES[tone]}`}
      />
      <span
        className={`flex size-11 shrink-0 items-center justify-center rounded-xl bg-linear-to-br text-ink-950 ${TONES[tone]}`}
      >
        <Icon aria-hidden size={20} />
      </span>
      <div className="min-w-0 sm:mt-4">
        {typeof value === 'number' ? (
          <p className="text-3xl font-bold tabular-nums">
            <CountUp value={value} />
          </p>
        ) : (
          <p className="text-2xl leading-9 font-bold break-words tabular-nums">{value}</p>
        )}
        <p className="text-sm text-ink-600">{label}</p>
      </div>
    </div>
  );
}

function CountUp({ value }: { value: number }) {
  const reduceMotion = useReducedMotion();
  const [shown, setShown] = useState(value);

  useEffect(() => {
    if (reduceMotion) {
      setShown(value);
      return;
    }
    const controls = animate(0, value, {
      duration: 0.8,
      ease: 'easeOut',
      onUpdate: (latest) => setShown(Math.round(latest)),
    });
    return () => controls.stop();
  }, [value, reduceMotion]);

  return shown.toLocaleString('en-IN');
}

export interface Slice {
  label: string;
  value: number;
  color: string;
}

export function DonutChart({ slices, caption }: { slices: Slice[]; caption: string }) {
  const total = slices.reduce((sum, slice) => sum + slice.value, 0);
  let start = 0;

  return (
    <div className="flex flex-wrap items-center justify-center gap-6">
      <div className="relative size-40 shrink-0">
        <svg aria-hidden viewBox="0 0 100 100" className="size-full -rotate-90">
          <circle cx="50" cy="50" r="40" fill="none" strokeWidth="13" className="stroke-ink-100" />
          {slices.map((slice, index) => {
            const share = total ? slice.value / total : 0;
            const offset = start;
            start += share;
            if (share === 0) return null;
            return (
              <motion.circle
                key={slice.label}
                cx="50"
                cy="50"
                r="40"
                fill="none"
                strokeWidth="13"
                stroke={slice.color}
                pathLength={1}
                strokeDashoffset={-offset}
                initial={{ strokeDasharray: '0 1' }}
                animate={{ strokeDasharray: `${share} ${1 - share}` }}
                transition={{ duration: 0.8, delay: index * 0.1, ease: 'easeOut' }}
              />
            );
          })}
        </svg>
        <p className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-2xl font-bold">{total}</span>
          <span className="text-xs text-ink-600">{caption}</span>
        </p>
      </div>
      <ul className="min-w-40 flex-1 space-y-2.5">
        {slices.map((slice) => (
          <li key={slice.label} className="flex items-center gap-3 text-sm">
            <span
              aria-hidden
              className="size-3 rounded-full"
              style={{ backgroundColor: slice.color }}
            />
            <span className="flex-1 text-ink-600">{slice.label}</span>
            <span className="font-bold tabular-nums">{slice.value}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

interface Bar {
  id: string;
  label: string;
  value: number;
  /** Shown instead of the plain number. */
  display?: string;
}

export function BarList({ items }: { items: Bar[] }) {
  const max = Math.max(1, ...items.map((item) => item.value));
  return (
    <ul className="space-y-4">
      {items.map((item, index) => (
        <li key={item.id}>
          <div className="flex justify-between gap-4 text-sm">
            <span className="truncate font-medium">{item.label}</span>
            <span className="font-bold tabular-nums">{item.display ?? item.value}</span>
          </div>
          <div className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-ink-100">
            <motion.div
              className="h-full rounded-full bg-linear-to-r from-peacock-600 via-peacock-400 to-marigold-400"
              initial={{ width: 0 }}
              animate={{ width: `${(item.value / max) * 100}%` }}
              transition={{ duration: 0.8, delay: index * 0.08, ease: 'easeOut' }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}
