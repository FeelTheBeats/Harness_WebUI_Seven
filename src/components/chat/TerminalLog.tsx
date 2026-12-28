import { useEffect, useRef } from 'react'

import type { TerminalLine } from '../../store/terminalStore'

export type { TerminalLine }

export function TerminalLog({ lines, currentDirectory, bare }: { lines: TerminalLine[]; currentDirectory: string; bare?: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  void currentDirectory

  useEffect(() => {
    const el = ref.current
    if (el) el.scrollTop = el.scrollHeight
  }, [lines])

  if (lines.length === 0) return null

  return (
    <div
      ref={ref}
      data-testid="terminal-log"
      className={`max-h-40 overflow-y-auto px-3 py-1.5 font-mono text-[11px] leading-relaxed space-y-0.5 ${bare ? '' : 'border-t border-neutral-700'}`}
    >
      {lines.map((line) => {
        if (line.kind === 'cmd') {
          return (
            <div key={line.id} className="text-neutral-200">
              <span className="select-none text-emerald-400">$ </span>
              {line.text}
            </div>
          )
        }
        if (line.kind === 'err') {
          return (
            <div key={line.id} className="text-red-400 whitespace-pre-wrap break-words">
              {line.text}
            </div>
          )
        }
        return (
          <div key={line.id} className="text-neutral-400 whitespace-pre-wrap break-words">
            {line.text}
          </div>
        )
      })}
    </div>
  )
}
