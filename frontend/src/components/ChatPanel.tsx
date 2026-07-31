import { useEffect, useRef } from 'react'
import type { ChatMessage } from '../api'

interface Props {
  messages: ChatMessage[]
  input: string
  onInputChange: (value: string) => void
  onSend: () => void
  sending: boolean
  disabled: boolean
}

export default function ChatPanel({ messages, input, onInputChange, onSend, sending, disabled }: Props) {
  const bottomRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, sending])

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      if (!sending && !disabled && input.trim().length > 0) onSend()
    }
  }

  return (
    <div className="flex h-[520px] flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto space-y-2 p-3">
        {messages.length === 0 ? (
          <div className="rounded-md bg-white/[0.035] border border-[#2a2a2f] p-3 text-xs leading-relaxed text-neutral-400">
            Start with a generated project, then ask for follow-up changes here. The builder
            remembers the conversation and only rewrites the files that need changing.
          </div>
        ) : (
          messages.map((m, i) => (
            <div key={i} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
              <div
                className={`max-w-[86%] rounded-xl px-3 py-2 text-sm leading-relaxed whitespace-pre-wrap ${
                  m.role === 'user'
                    ? 'bg-violet-600 text-white'
                    : 'bg-[#252529] border border-[#2a2a2f] text-neutral-200'
                }`}
              >
                {m.content}
              </div>
            </div>
          ))
        )}
        {sending && (
          <div className="flex justify-start">
            <div className="max-w-[86%] rounded-xl px-3 py-2 text-sm bg-[#252529] border border-[#2a2a2f] text-neutral-400 italic">
              Thinking...
            </div>
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      <div className="border-t border-[#29292d] p-2">
        <div className="rounded-lg border border-[#2a2a2f] bg-[#101012] p-2">
          <textarea
            className="h-16 w-full resize-none bg-transparent text-sm text-neutral-100 placeholder-neutral-500 focus:outline-none disabled:opacity-50"
            placeholder="Ask for a change..."
            value={input}
            onChange={(e) => onInputChange(e.target.value)}
            onKeyDown={handleKeyDown}
            disabled={disabled}
          />
          <div className="flex items-center justify-between">
            <span className="text-[10px] text-neutral-600">Enter to send</span>
            <button
              onClick={onSend}
              disabled={disabled || sending || input.trim().length === 0}
              className="h-7 rounded-md bg-violet-600 hover:bg-violet-500 disabled:bg-neutral-800 disabled:text-neutral-500 disabled:cursor-not-allowed text-white text-xs font-medium px-3 transition-colors"
            >
              {sending ? '...' : 'Send'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
