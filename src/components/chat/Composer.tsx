// Pane-local input: draft text + agent/model selectors + send/interrupt.
// Draft state itself lives in useChatSession (persisted per paneId).

import type { AgentInfo, ModelInfo } from '@opencode/client/promise';

interface ComposerProps {
  draft: string;
  onDraftChange: (value: string) => void;
  onSend: () => void;
  onInterrupt: () => void;
  busy: boolean;
  busyAction: boolean;
  agents: AgentInfo[];
  agentValue: string;
  onAgentChange: (agentId: string) => void;
  models: ModelInfo[];
  modelValue: string;
  onModelChange: (key: string) => void;
  catalogLoaded: boolean;
}

const selectClass =
  'max-w-44 truncate rounded border border-neutral-700 bg-neutral-900 px-2 py-1 text-xs text-neutral-200 focus:border-neutral-500 focus:outline-none';

export function Composer({
  draft,
  onDraftChange,
  onSend,
  onInterrupt,
  busy,
  busyAction,
  agents,
  agentValue,
  onAgentChange,
  models,
  modelValue,
  onModelChange,
  catalogLoaded,
}: ComposerProps) {
  return (
    <div className="border-t border-neutral-800 px-3 py-3">
      <textarea
        value={draft}
        onChange={(e) => onDraftChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            onSend();
          }
        }}
        rows={3}
        placeholder={
          catalogLoaded
            ? 'Message… (Enter to send, Shift+Enter for newline)'
            : 'Message… (catalogs loading for this directory)'
        }
        className="w-full resize-y rounded border border-neutral-700 bg-neutral-900 px-3 py-2 text-sm text-neutral-100 placeholder:text-neutral-600 focus:border-neutral-500 focus:outline-none"
      />
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <select
          className={selectClass}
          value={agentValue}
          onChange={(e) => onAgentChange(e.target.value)}
          aria-label="Agent"
          title="Agent (applies to the next message)"
        >
          {agents.length === 0 && <option value="">agent…</option>}
          {agents.map((agent) => (
            <option key={agent.id} value={agent.id}>
              {agent.name || agent.id}
            </option>
          ))}
        </select>
        <select
          className={selectClass}
          value={modelValue}
          onChange={(e) => onModelChange(e.target.value)}
          aria-label="Model"
          title="Model (applies to the next message)"
        >
          {models.length === 0 && <option value="">model…</option>}
          {models.map((model) => {
            const key = `${model.providerID}/${model.modelID}`;
            return (
              <option key={key} value={key}>
                {model.name || model.modelID}
              </option>
            );
          })}
        </select>
        <span className="flex-1" />
        {busy && (
          <button
            type="button"
            onClick={onInterrupt}
            className="rounded border border-red-800 px-3 py-1.5 text-xs text-red-300 hover:bg-red-950"
          >
            Interrupt
          </button>
        )}
        <button
          type="button"
          onClick={onSend}
          disabled={busyAction || !draft.trim()}
          className="rounded bg-neutral-100 px-4 py-1.5 text-xs font-medium text-neutral-900 hover:bg-white disabled:opacity-40"
        >
          {busyAction ? 'Sending…' : 'Send'}
        </button>
      </div>
    </div>
  );
}
