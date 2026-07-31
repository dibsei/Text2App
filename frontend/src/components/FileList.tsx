interface Props {
  files: string[]
  selected: string | null
  onSelect: (path: string) => void
}

function iconFor(path: string): string {
  if (path.endsWith('.tsx') || path.endsWith('.jsx')) return 'R'
  if (path.endsWith('.ts') || path.endsWith('.js')) return 'JS'
  if (path.endsWith('.css')) return '#'
  if (path.endsWith('.json')) return '{}'
  return '</>'
}

export default function FileList({ files, selected, onSelect }: Props) {
  if (files.length === 0) {
    return <p className="px-1 py-2 text-xs text-neutral-500">No files generated yet.</p>
  }

  return (
    <ul className="max-h-56 space-y-0.5 overflow-y-auto text-sm">
      {files.map((f) => (
        <li key={f}>
          <button
            onClick={() => onSelect(f)}
            className={`grid w-full grid-cols-[28px_minmax(0,1fr)] items-center gap-2 rounded-md px-2 py-1.5 text-left ${
              selected === f
                ? 'bg-violet-500/15 text-violet-200'
                : 'text-neutral-300 hover:bg-white/[0.05]'
            }`}
            title={f}
          >
            <span className="rounded bg-white/[0.055] px-1.5 py-0.5 text-center font-mono text-[10px] text-neutral-500">
              {iconFor(f)}
            </span>
            <span className="truncate font-mono text-xs">{f}</span>
          </button>
        </li>
      ))}
    </ul>
  )
}
