interface Props {
  url: string | null
  refreshKey: number
  onRefresh: () => void
}

export default function PreviewPanel({ url, refreshKey, onRefresh }: Props) {
  if (!url) {
    return (
      <div className="grid h-[520px] place-items-center rounded-md border border-dashed border-[#e7e3dc] bg-[#faf8f4]">
        <p className="text-sm text-neutral-500">Preview will appear here once the app is running.</p>
      </div>
    )
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2 rounded-md border border-[#e7e3dc] bg-[#faf8f4] px-3 py-2">
        <a
          href={url}
          target="_blank"
          rel="noreferrer"
          className="truncate font-mono text-xs text-neutral-600 hover:text-violet-600"
        >
          {url}
        </a>
        <div className="flex shrink-0 items-center gap-2">
          <button
            onClick={onRefresh}
            className="h-7 rounded-md border border-[#e7e3dc] bg-white px-3 text-xs text-neutral-700 hover:bg-[#f5f2ee]"
            title="Reload the embedded preview"
          >
            Refresh
          </button>
          <a
            href={url}
            target="_blank"
            rel="noreferrer"
            className="h-7 rounded-md border border-[#e7e3dc] bg-white px-3 text-xs text-neutral-700 hover:bg-[#f5f2ee] inline-flex items-center"
          >
            Open
          </a>
        </div>
      </div>

      <div className="overflow-hidden rounded-md border border-[#e7e3dc] bg-white">
        <iframe key={refreshKey} src={url} title="Generated app preview" className="h-[520px] w-full" />
      </div>
    </div>
  )
}
