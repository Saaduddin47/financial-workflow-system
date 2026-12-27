const GRADIENTS = [
  'from-peacock-400 to-peacock-200',
  'from-marigold-400 to-[#ffd98a]',
  'from-[#ff9d8f] to-[#ffc9a3]',
  'from-[#dba0da] to-[#f3c6e4]',
];

const SIZES = {
  sm: 'size-9 text-xs',
  md: 'size-11 text-sm',
  lg: 'size-16 text-xl',
};

export function Avatar({ name, size = 'sm' }: { name: string; size?: keyof typeof SIZES }) {
  const words = name.trim().split(/\s+/);
  const initials = [words[0], words.length > 1 ? words.at(-1) : undefined]
    .map((word) => word?.[0] ?? '')
    .join('')
    .toUpperCase();
  // The same name always gets the same colour.
  const hash = [...name].reduce((total, char) => total + char.charCodeAt(0), 0);

  return (
    <span
      aria-hidden
      className={`inline-flex shrink-0 items-center justify-center rounded-full bg-linear-to-br font-bold text-ink-950 ${SIZES[size]} ${GRADIENTS[hash % GRADIENTS.length]}`}
    >
      {initials}
    </span>
  );
}
