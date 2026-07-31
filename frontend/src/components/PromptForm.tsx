interface Props {
  prompt: string
  onChange: (value: string) => void
  onSubmit: () => void
  loading: boolean
}

export default function PromptForm({ prompt, onChange, onSubmit, loading }: Props) {
  return (
    <div className="rounded-lg border border-[#29292d] bg-[#1b1b1f] p-3 space-y-3">
      <label className="block text-xs font-medium text-neutral-300">
        What would you like to build?
      </label>
      <textarea
        className="w-full h-28 resize-none rounded-md bg-[#101012] border border-[#2a2a2f] p-3 text-sm text-neutral-100 placeholder-neutral-500 focus:outline-none focus:ring-2 focus:ring-violet-500/70"
        placeholder='e.g. "Build a todo app with add, delete, and completed status"'
        value={prompt}
        onChange={(e) => onChange(e.target.value)}
      />
      <button
        onClick={onSubmit}
        disabled={loading || prompt.trim().length < 3}
        className="w-full h-9 rounded-md bg-violet-600 hover:bg-violet-500 disabled:bg-neutral-800 disabled:text-neutral-500 disabled:cursor-not-allowed text-white text-sm font-medium transition-colors"
      >
        {loading ? 'Generating...' : 'Generate app'}
      </button>
    </div>
  )
}
