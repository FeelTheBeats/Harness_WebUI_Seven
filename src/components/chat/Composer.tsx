// Pane-local input: draft text + attachments + agent/model selectors +
// send/interrupt. Draft/attachment state lives in useChatSession.

import { useRef } from 'react';

import type { AgentInfo, ModelInfo } from '@opencode/client/promise';

import type { PendingAttachment } from '../../features/chat/useChatSession';
import { useLanguage } from '../../lib/LanguageContext';
import { usePreferences } from '../../lib/preferences';

interface ComposerProps {
  draft: string;
  onDraftChange: (value: string) => void;
  attachments: PendingAttachment[];
  onAddFiles: (files: File[]) => void;
  onRemoveAttachment: (index: number) => void;
  onSend: () => void;
  onInterrupt: () => void;
  onFocusDirectory?: () => void;
  registerTextarea?: (element: HTMLTextAreaElement | null) => void;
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
  attachments,
  onAddFiles,
  onRemoveAttachment,
  onSend,
  onInterrupt,
  onFocusDirectory,
  registerTextarea,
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
  const { t } = useLanguage();
  const prefs = usePreferences();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  function addFilesFromList(list: FileList | null) {
    if (list && list.length > 0) onAddFiles(Array.from(list));
  }

  return (
    <div
      className="border-t border-neutral-700 px-3 py-2"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        addFilesFromList(e.dataTransfer.files);
      }}
    >
      {attachments.length > 0 && (
        <div className="mb-2 flex flex-wrap gap-1.5">
          {attachments.map((attachment, i) => (
            <span
              key={i}
              className="flex items-center gap-1.5 rounded border border-neutral-700 bg-neutral-900 px-1.5 py-1 text-[11px] text-neutral-300"
            >
              {attachment.mime.startsWith('image/') && (
                <img src={attachment.uri} alt="" className="h-6 w-6 rounded object-cover" />
              )}
              <span className="max-w-40 truncate" title={attachment.name ?? attachment.mime}>
                {attachment.name ?? attachment.mime}
              </span>
              <button
                type="button"
                onClick={() => onRemoveAttachment(i)}
                title={t('composer.removeAttachment')}
                aria-label={t('composer.removeAttachment')}
                className="shrink-0 text-neutral-500 hover:text-neutral-100"
              >
                ✕
              </button>
            </span>
          ))}
        </div>
      )}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        className="hidden"
        onChange={(e) => {
          addFilesFromList(e.target.files);
          e.target.value = '';
        }}
      />
      <textarea
        ref={registerTextarea}
        value={draft}
        onChange={(e) => onDraftChange(e.target.value)}
        onPaste={(e) => {
          if (e.clipboardData.files.length > 0) {
            e.preventDefault();
            addFilesFromList(e.clipboardData.files);
          }
        }}
        onKeyDown={(e) => {
          if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'l' && onFocusDirectory) {
            e.preventDefault();
            onFocusDirectory();
          } else if (e.key === 'Enter' && !e.shiftKey) {
            const shouldSend = prefs.enterToSend || e.ctrlKey || e.metaKey;
            if (shouldSend) {
              e.preventDefault();
              onSend();
            }
          }
        }}
        rows={2}
        placeholder={
          catalogLoaded
            ? prefs.enterToSend
              ? t('composer.placeholderReady')
              : t('composer.placeholderCtrlEnter')
            : t('composer.placeholderLoading')
        }
        className="w-full resize-y rounded-xl border border-neutral-700 bg-neutral-900/80 px-3 py-2 text-sm text-neutral-100 shadow-inner placeholder:text-neutral-600 focus:border-emerald-600 focus:shadow-[0_0_0_3px_rgba(16,185,129,0.15)] focus:outline-none"
      />
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          title={t('composer.attachTitle')}
          aria-label={t('composer.attachTitle')}
          className="shrink-0 rounded border border-neutral-700 bg-neutral-900 px-2 py-1 text-xs text-neutral-300 hover:bg-neutral-800 hover:text-neutral-100"
        >
          📎 {t('composer.attach')}
        </button>
        <select
          className={selectClass}
          value={agentValue}
          onChange={(e) => onAgentChange(e.target.value)}
          aria-label={t('composer.agent')}
          title={t('composer.agentTitle')}
        >
          {agents.length === 0 && <option value="">{t('composer.agentPlaceholder')}</option>}
          {agentValue &&
            !agents.some((a) => a.id === agentValue) && (
              <option value={agentValue}>{agentValue}</option>
            )}
          {(() => {
            const visible = agents.filter((a) => !a.hidden);
            const primary = visible.filter((a) => a.mode === 'primary' || a.mode === 'all');
            const subagents = visible.filter((a) => a.mode === 'subagent');
            const opt = (a: AgentInfo) => (
              <option key={a.id} value={a.id}>
                {a.name || a.id}
              </option>
            );
            return (
              <>
                {primary.length > 0 && (
                  <optgroup label={t('composer.primaryGroup')}>{primary.map(opt)}</optgroup>
                )}
                {subagents.length > 0 && (
                  <optgroup label={t('composer.subagentGroup')}>{subagents.map(opt)}</optgroup>
                )}
              </>
            );
          })()}
        </select>
        <select
          className={selectClass}
          value={modelValue}
          onChange={(e) => onModelChange(e.target.value)}
          aria-label={t('composer.model')}
          title={t('composer.modelTitle')}
        >
          {models.length === 0 && <option value="">{t('composer.modelPlaceholder')}</option>}
          {modelValue &&
            !models.some((m) => `${m.providerID}/${m.modelID}` === modelValue) && (
              <option value={modelValue}>{modelValue}</option>
            )}
          {(() => {
            const byProvider = new Map<string, ModelInfo[]>();
            for (const model of models) {
              const list = byProvider.get(model.providerID) ?? [];
              list.push(model);
              byProvider.set(model.providerID, list);
            }
            return [...byProvider.entries()].map(([providerID, list]) => (
              <optgroup key={providerID} label={providerID}>
                {list.map((model) => {
                  const key = `${model.providerID}/${model.modelID}`;
                  return (
                    <option key={key} value={key}>
                      {model.name || model.modelID}
                    </option>
                  );
                })}
              </optgroup>
            ));
          })()}
        </select>
        <span className="flex-1" />
        {busy && (
          <button
            type="button"
            onClick={onInterrupt}
            className="rounded border border-red-800 px-3 py-1.5 text-xs text-red-300 hover:bg-red-950"
          >
            {t('composer.interrupt')}
          </button>
        )}
        <button
          type="button"
          onClick={onSend}
          disabled={busyAction || (!draft.trim() && attachments.length === 0)}
          className="rounded bg-neutral-100 px-4 py-1.5 text-xs font-medium text-neutral-900 hover:bg-white disabled:opacity-40"
        >
          {busyAction ? t('composer.sending') : t('composer.send')}
        </button>
      </div>
      <p className="mt-1.5 text-[10px] text-neutral-600">{t('composer.shortcutsHint')}</p>
    </div>
  );
}
