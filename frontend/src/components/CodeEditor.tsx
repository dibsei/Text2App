import Editor from '@monaco-editor/react'

interface Props {
  filePath: string | null
  content: string
  loading: boolean
  dirty: boolean
  saving: boolean
  onChange: (value: string) => void
  onSave: () => void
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

export default function CodeEditor({ filePath, content, loading, dirty, saving, onChange, onSave }: Props) {
  if (!filePath) {
    return (
      <div className="grid h-[520px] place-items-center rounded-md border border-dashed border-[#e7e3dc] bg-[#faf8f4]">
        <p className="text-sm text-neutral-500">Select a file from the left sidebar to view or edit it.</p>
      </div>
    )
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3 rounded-md border border-[#e7e3dc] bg-[#faf8f4] px-3 py-2">
        <span className="truncate font-mono text-xs text-neutral-600" title={filePath}>
          {filePath}
          {dirty && <span className="text-amber-600"> * unsaved</span>}
        </span>
        <button
          onClick={onSave}
          disabled={!dirty || saving || loading}
          className="h-7 shrink-0 rounded-md bg-violet-600 hover:bg-violet-500 disabled:bg-neutral-200 disabled:text-neutral-400 disabled:cursor-not-allowed text-white px-3 text-xs font-medium transition-colors"
        >
          {saving ? 'Saving...' : 'Save'}
        </button>
      </div>

      <div className="overflow-hidden rounded-md border border-[#e7e3dc] bg-[#1e1e1e]">
        {loading ? (
          <div className="grid h-[520px] place-items-center text-sm text-neutral-500">
            Loading file...
          </div>
        ) : (
          <Editor
            height="520px"
            theme="vs-dark"
            language={languageForPath(filePath)}
            value={content}
            onChange={(value) => onChange(value ?? '')}
            options={{
              fontSize: 13,
              minimap: { enabled: false },
              automaticLayout: true,
              scrollBeyondLastLine: false,
              wordWrap: 'on',
            }}
          />
        )}
      </div>
    </div>
  )
}
