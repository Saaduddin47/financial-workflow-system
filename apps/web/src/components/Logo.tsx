import { useId } from 'react';

export function Logo() {
  // Unique per copy: a gradient defined in a hidden logo cannot be used by a visible one.
  const gradientId = useId();
  return (
    <span className="flex items-center gap-3">
      <svg aria-hidden viewBox="0 0 36 36" className="size-9 shrink-0">
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#2cc5b4" />
            <stop offset="1" stopColor="#ffb42e" />
          </linearGradient>
        </defs>
        <rect width="36" height="36" rx="11" fill={`url(#${gradientId})`} />
        <path
          d="M10 25V14.5A3.5 3.5 0 0 1 13.5 11H26M10 19h11"
          fill="none"
          stroke="#04202b"
          strokeWidth="3.4"
          strokeLinecap="round"
        />
        <circle cx="26" cy="25" r="2.6" fill="#04202b" />
      </svg>
      <span className="leading-tight">
        <span className="block text-sm font-bold">Financial Workflow</span>
        <span className="block text-xs text-peacock-200">Expenses and approvals</span>
      </span>
    </span>
  );
}
