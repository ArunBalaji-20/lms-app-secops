/** Circular initials avatar derived from a display name. */
export default function Avatar({ name, className = '' }: { name: string; className?: string }) {
  const initials = name
    .split(' ')
    .map((part) => part[0] ?? '')
    .slice(0, 2)
    .join('')
    .toUpperCase()

  return (
    <span
      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-cyan-500/15 to-teal-500/10 font-mono text-xs font-semibold text-cyan-700 ring-1 ring-cyan-500/20 dark:from-cyan-400/20 dark:to-teal-400/10 dark:text-cyan-300 dark:ring-white/10 ${className}`}
    >
      {initials || '?'}
    </span>
  )
}
