import type { LucideIcon } from 'lucide-react';
import { type Tone, TONES } from '../lib/tones';

export function IconTile({
  icon: Icon,
  tone,
  large = false,
}: {
  icon: LucideIcon;
  tone: Tone;
  large?: boolean;
}) {
  return (
    <span
      aria-hidden
      className={`flex shrink-0 items-center justify-center bg-linear-to-br text-ink-950 ${TONES[tone]} ${large ? 'size-14 rounded-2xl' : 'size-11 rounded-xl'}`}
    >
      <Icon size={large ? 24 : 19} />
    </span>
  );
}
