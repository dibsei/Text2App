import { useEffect, useRef } from 'react'

export default function LogsPanel({ logs }: { logs: string[] }) {
  const bottomRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [logs])

  return (
    <div className="h-44 overflow-y-auto bg-[#101011] p-3 font-mono text-xs text-emerald-300">
      {logs.length === 0 ? (
        <p className="text-neutral-500">Terminal output will appear here...</p>
      ) : (
        logs.map((line, i) => <div key={i}>{line}</div>)
      )}
      <div ref={bottomRef} />
    </div>
  )
}
