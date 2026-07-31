const COLORS: Record<string, string> = {
  idle: 'border-[#2a2a2e] bg-[#1a1a1d] text-neutral-400',
  pending: 'border-[#2a2a2e] bg-[#1a1a1d] text-neutral-400',
  generating: 'border-amber-400/20 bg-amber-400/10 text-amber-300',
  installing: 'border-amber-400/20 bg-amber-400/10 text-amber-300',
  starting: 'border-amber-400/20 bg-amber-400/10 text-amber-300',
  ready: 'border-emerald-400/20 bg-emerald-400/10 text-emerald-300',
  stopped: 'border-[#2a2a2e] bg-[#1a1a1d] text-neutral-400',
  error: 'border-red-400/20 bg-red-400/10 text-red-300',
}

export default function StatusBadge({ status }: { status: string }) {
  const classes = COLORS[status] ?? COLORS.idle
  return (
    <span className={`inline-flex h-7 items-center rounded-md border px-2.5 text-xs font-medium ${classes}`}>
      {status}
    </span>
  )
}
