import type { ProjectSummary } from '../api'

interface Props {
  projects: ProjectSummary[]
  activeId: string | null
  loading: boolean
  onResume: (id: string) => void
}

function formatWhen(iso: string): string {
  try {
    return new Date(iso).toLocaleString()
  } catch {
    return iso
  }
}

export default function ProjectHistory({ projects, activeId, loading, onResume }: Props) {
  return (
    <section className="rounded-lg border border-[#29292d] bg-[#1b1b1f]">
      <div className="h-10 px-3 border-b border-[#29292d] flex items-center justify-between">
        <h2 className="text-xs font-medium text-neutral-300">History</h2>
        <span className="text-[10px] text-neutral-500">{projects.length}</span>
      </div>

      <div className="p-2">
        {projects.length === 0 ? (
          <p className="px-1 py-2 text-xs text-neutral-500">Generated projects will appear here.</p>
        ) : (
          <ul className="max-h-48 space-y-1 overflow-y-auto">
            {projects.map((p) => (
              <li key={p.project_id}>
                <button
                  onClick={() => onResume(p.project_id)}
                  disabled={loading}
                  className={`w-full rounded-md px-2 py-2 text-left text-xs disabled:opacity-50 ${
                    activeId === p.project_id
                      ? 'bg-violet-500/15 text-violet-200'
                      : 'text-neutral-300 hover:bg-white/[0.05]'
                  }`}
                >
                  <span className="block truncate">{p.prompt}</span>
                  <span className="mt-1 block truncate text-[10px] text-neutral-500">
                    {p.status} - {formatWhen(p.created_at)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  )
}
