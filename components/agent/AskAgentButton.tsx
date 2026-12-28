'use client'

import { Sparkles } from 'lucide-react'

/** Opens the agent panel from anywhere on the page. */
export function AskAgentButton({ className }: { className?: string }) {
  return (
    <button type="button" onClick={() => window.dispatchEvent(new Event('agent:open'))} className={className}>
      <Sparkles className="h-4 w-4 text-cyan-300" aria-hidden="true" /> Ask my agent
    </button>
  )
}
