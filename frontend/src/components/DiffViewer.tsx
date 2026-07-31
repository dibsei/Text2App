import { DiffEditor } from '@monaco-editor/react'
import type { DiffEntry } from '../api'

interface Props {
  diffs: DiffEntry[]
  selectedPath: string | null
  onSelectPath: (path: string) => void
}

function languageForPath(path: string): string {
  if (path.endsWith('.tsx') || path.endsWith('.ts')) return 'typescript'
  if (path.endsWith('.jsx') || path.endsWith('.js') || path.endsWith('.mjs') || path.endsWith('.cjs'))
    return 'javascript'
  if (path.endsWith('.json')) return 'json'
  if (path.endsWith('.css')) return 'css'
  if (path.endsWith('.html')) return 'html'
  if (path.endsWith('.md')) return 'markdown'
  return 'plaintext'
}

const STATUS_LABEL: Record<string, string> = {
  added: 'Added',
  modified: 'Changed',
  deleted: 'Deleted',
}

const STATUS_COLOR: Record<string, string> = {
  added: 'text-emerald-600',
  modified: 'text-amber-600',
  deleted: 'text-red-600',
}

export default function DiffViewer({ diffs, selectedPath, onSelectPath }: Props) {
  if (diffs.length === 0) {
    return (
      <div className="grid h-[520px] place-items-center rounded-md border border-dashed border-[#e7e3dc] bg-[#faf8f4]">
        <p className="max-w-sm text-center text-sm text-neutral-500">
          No changes yet. Ask for something in chat and the latest diff will appear here.
        </p>
      </div>
    )
  }

  const active = diffs.find((d) => d.path === selectedPath) ?? diffs[0]

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-1.5 rounded-md border border-[#e7e3dc] bg-[#faf8f4] p-2">
        {diffs.map((d) => (
          <button
            key={d.path}
            onClick={() => onSelectPath(d.path)}
            className={`rounded-md border px-2 py-1 text-xs font-mono ${
              active.path === d.path
                ? 'border-violet-200 bg-violet-50 text-violet-700'
                : 'border-[#e7e3dc] bg-white text-neutral-600 hover:bg-[#f5f2ee]'
            }`}
            title={d.path}
          >
            <span className={STATUS_COLOR[d.status] ?? ''}>{STATUS_LABEL[d.status] ?? d.status}</span>
            {' - '}
            {d.path.split('/').pop()}
            {(d.additions > 0 || d.deletions > 0) && (
              <span className="ml-1">
                <span className="text-emerald-600">+{d.additions}</span>{' '}
                <span className="text-red-600">-{d.deletions}</span>
              </span>
            )}
          </button>
        ))}
      </div>

      <div className="overflow-hidden rounded-md border border-[#e7e3dc] bg-[#1e1e1e]">
        <DiffEditor
          height="520px"
          theme="vs-dark"
          language={languageForPath(active.path)}
          original={active.old_content}
          modified={active.new_content}
          options={{
            fontSize: 13,
            readOnly: true,
            minimap: { enabled: false },
            renderSideBySide: true,
            scrollBeyondLastLine: false,
          }}
        />
      </div>
    </div>
  )
}
