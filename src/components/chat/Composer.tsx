// Pane-local input: draft text + attachments + agent/model selectors +
// send/interrupt. Draft/attachment state lives in useChatSession.

import { useRef, useState } from 'react';

import type { AgentInfo, ModelInfo } from '@opencode/client/promise';

import type { PendingAttachment } from '../../features/chat/useChatSession';
import { useLanguage } from '../../lib/LanguageContext';
import { modelKeyOf, selectableModels } from '../../lib/modelCatalog';
import { usePreferences } from '../../lib/preferences';
import { favoriteModelsStore, useFavoriteModelKeys } from '../../store/favoriteModels';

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
  disabled?: boolean;
  sendHint?: string | null;
  agents: AgentInfo[];
  agentValue: string;
  onAgentChange: (agentId: string) => void;
  models: ModelInfo[];
  modelValue: string;
  onModelChange: (key: string) => void;
  catalogLoaded: boolean;
  skills?: Array<{ name: string; description?: string; kind: 'skill' | 'command' }>;
  skillsLoading?: boolean;
  hideSelectors?: boolean;
}

const selectClass =
  'max-w-44 truncate rounded border border-neutral-700 bg-neutral-900 px-2 py-1 text-xs text-neutral-200 focus:border-neutral-500 focus:outline-none';

const SLASH_TOKEN = /(^|\s)\/([A-Za-z0-9][A-Za-z0-9_-]*)?$/;

function isImeComposing(e: React.KeyboardEvent): boolean {
  const native = e.nativeEvent;
  return native.isComposing || e.keyCode === 229 || native.keyCode === 229;
}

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
  disabled = false,
  sendHint,
  agents,
  agentValue,
  onAgentChange,
  models,
  modelValue,
  onModelChange,
  catalogLoaded,
  skills,
  skillsLoading,
  hideSelectors = false,
}: ComposerProps) {
  const { t } = useLanguage();
  const prefs = usePreferences();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const [caret, setCaret] = useState<number | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [dismissed, setDismissed] = useState(false);

  const beforeCursor = caret == null ? draft : draft.slice(0, caret);
  const slashMatch = SLASH_TOKEN.exec(beforeCursor);
  const slashToken = slashMatch ? (slashMatch[2] ?? '') : '';
  const tokenLower = slashToken.toLowerCase();
  const catalog = skills ?? [];
  const matches = slashMatch
    ? catalog.filter((item) => item.name.toLowerCase().includes(tokenLower))
    : [];
  const ordered = [
    ...matches.filter((item) => item.kind === 'skill'),
    ...matches.filter((item) => item.kind === 'command'),
  ];
  const skillCount = ordered.length - matches.filter((item) => item.kind === 'command').length;
  const menuOpen =
    slashMatch != null && !dismissed && (skills !== undefined || skillsLoading === true);
  const activeSafe = ordered.length === 0 ? 0 : Math.min(activeIndex, ordered.length - 1);

  const favoriteKeys = useFavoriteModelKeys();
  const availableModels = selectableModels(models);
  const modelByKey = new Map(availableModels.map((model) => [modelKeyOf(model), model]));
  const favoriteModels = favoriteKeys
    .map((key) => modelByKey.get(key))
    .filter((model): model is ModelInfo => model !== undefined);
  const favoriteSet = new Set(favoriteModels.map((model) => modelKeyOf(model)));
  const remainingModels = availableModels.filter((model) => !favoriteSet.has(modelKeyOf(model)));
  const selectedModel = availableModels.find((model) => modelKeyOf(model) === modelValue);
  const selectedIsFavorite = modelValue !== '' && favoriteKeys.includes(modelValue);
  const modelOption = (model: ModelInfo) => {
    const key = modelKeyOf(model);
    return (
      <option key={key} value={key}>
        {model.name || model.modelID}
      </option>
    );
  };

  function addFilesFromList(list: FileList | null) {
    if (list && list.length > 0) onAddFiles(Array.from(list));
  }

  function completeSlash(item: { name: string }) {
    if (!slashMatch) return;
    const cursor = caret ?? draft.length;
    const start = cursor - slashToken.length - 1;
    const next = `${draft.slice(0, start)}/${item.name} ${draft.slice(cursor)}`;
    const nextCaret = start + item.name.length + 2;
    onDraftChange(next);
    setCaret(nextCaret);
    setActiveIndex(0);
    setDismissed(true);
    requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(nextCaret, nextCaret);
    });
  }

  return (
    <div
      className="relative border-t border-neutral-700 px-3 py-2"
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
      {sendHint && (
        <p data-testid="composer-send-hint" role="status" className="mb-1.5 text-[11px] text-amber-400/90">
          {sendHint}
        </p>
      )}
      <div className="relative">
        {menuOpen && (
          <div
            role="listbox"
            aria-label={t('composer.slashMenuAria')}
            className="absolute inset-x-0 bottom-full z-30 mb-1 max-h-60 overflow-y-auto rounded-xl border border-neutral-700 bg-neutral-950 shadow-2xl"
          >
            {ordered.length === 0 ? (
              <div className="px-3 py-2 text-xs text-neutral-500">{t('composer.slashEmpty')}</div>
            ) : (
              <>
                {(['skill', 'command'] as const).map((kind) => {
                  const items = matches.filter((item) => item.kind === kind);
                  if (items.length === 0) return null;
                  const offset = kind === 'skill' ? 0 : skillCount;
                  return (
                    <div key={kind}>
                      <div className="px-2 pt-1.5 pb-0.5 text-[10px] font-semibold uppercase tracking-wide text-neutral-500">
                        {t(kind === 'skill' ? 'composer.slashSkills' : 'composer.slashCommands')}
                      </div>
                      {items.map((item, i) => {
                        const index = offset + i;
                        const active = index === activeSafe;
                        return (
                          <button
                            key={`${item.kind}:${item.name}`}
                            type="button"
                            role="option"
                            aria-selected={active}
                            onMouseDown={(e) => e.preventDefault()}
                            onMouseEnter={() => setActiveIndex(index)}
                            onClick={() => completeSlash(item)}
                            className={`flex w-full items-baseline gap-2 px-2 py-1 text-left text-xs ${
                              active
                                ? 'bg-emerald-900/40 text-neutral-100'
                                : 'text-neutral-300 hover:bg-neutral-800'
                            }`}
                          >
                            <span className="shrink-0 font-mono text-emerald-300">/{item.name}</span>
                            {item.description && (
                              <span className="min-w-0 truncate text-[11px] text-neutral-500">
                                {item.description}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  );
                })}
              </>
            )}
            <div className="border-t border-neutral-800 px-2 py-1 text-[10px] text-neutral-600">
              {t('composer.slashHint')}
            </div>
          </div>
        )}
        <textarea
          ref={(el) => {
            textareaRef.current = el;
            registerTextarea?.(el);
          }}
          value={draft}
          onChange={(e) => {
            setDismissed(false);
            setActiveIndex(0);
            setCaret(e.target.selectionStart);
            onDraftChange(e.target.value);
          }}
          onSelect={(e) => setCaret(e.currentTarget.selectionStart)}
          onBlur={() => setDismissed(true)}
          onPaste={(e) => {
            if (e.clipboardData.files.length > 0) {
              e.preventDefault();
              addFilesFromList(e.clipboardData.files);
            }
          }}
          onKeyDown={(e) => {
            if (isImeComposing(e)) return;
            if (menuOpen) {
              if (e.key === 'Escape') {
                e.preventDefault();
                e.stopPropagation();
                setDismissed(true);
                return;
              }
              if (ordered.length > 0) {
                if (e.key === 'ArrowDown') {
                  e.preventDefault();
                  setActiveIndex((activeSafe + 1) % ordered.length);
                  return;
                }
                if (e.key === 'ArrowUp') {
                  e.preventDefault();
                  setActiveIndex((activeSafe - 1 + ordered.length) % ordered.length);
                  return;
                }
                if (e.key === 'Tab' || (e.key === 'Enter' && !e.shiftKey)) {
                  e.preventDefault();
                  completeSlash(ordered[activeSafe]);
                  return;
                }
              }
            }
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'l' && onFocusDirectory) {
              e.preventDefault();
              onFocusDirectory();
            } else if (e.key === 'Enter' && !e.shiftKey) {
              const shouldSend = prefs.enterToSend || e.ctrlKey || e.metaKey;
              if (shouldSend) {
                e.preventDefault();
                if (!disabled && !busyAction) onSend();
              }
            }
          }}
          rows={2}
          aria-label={t('composer.inputAria')}
          placeholder={
            catalogLoaded
              ? prefs.enterToSend
                ? t('composer.placeholderReady')
                : t('composer.placeholderCtrlEnter')
              : t('composer.placeholderLoading')
          }
          className="w-full resize-y rounded-xl border border-neutral-700 bg-neutral-900/80 px-3 py-2 text-sm text-neutral-100 shadow-inner placeholder:text-neutral-600 focus:border-emerald-600 focus:shadow-[0_0_0_3px_var(--focus-ring-soft)] focus:outline-none"
        />
      </div>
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
        {!hideSelectors && (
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
        )}
        {!hideSelectors && (
        <div className="flex items-center gap-1">
          <select
            className={selectClass}
            value={modelValue}
            onChange={(e) => onModelChange(e.target.value)}
            aria-label={t('composer.model')}
            title={t('composer.modelTitle')}
          >
            {availableModels.length === 0 && <option value="">{t('composer.modelPlaceholder')}</option>}
            {modelValue && !selectedModel && (
              <option value={modelValue}>
                {models.find((m) => modelKeyOf(m) === modelValue)?.name || modelValue}
              </option>
            )}
            {favoriteModels.length > 0 && (
              <optgroup label={t('composer.favoriteModelsGroup')}>
                {favoriteModels.map(modelOption)}
              </optgroup>
            )}
            {(() => {
              const byProvider = new Map<string, ModelInfo[]>();
              for (const model of remainingModels) {
                const list = byProvider.get(model.providerID) ?? [];
                list.push(model);
                byProvider.set(model.providerID, list);
              }
              return [...byProvider.entries()].map(([providerID, list]) => (
                <optgroup key={providerID} label={providerID}>
                  {list.map(modelOption)}
                </optgroup>
              ));
            })()}
          </select>
          {modelValue && (selectedModel || selectedIsFavorite) && (
            <button
              type="button"
              data-testid="model-favorite"
              aria-pressed={selectedIsFavorite}
              aria-label={selectedIsFavorite ? t('composer.unfavoriteModel') : t('composer.favoriteModel')}
              title={
                selectedIsFavorite
                  ? t('composer.unfavoriteModelTitle')
                  : t('composer.favoriteModelTitle')
              }
              onClick={() => favoriteModelsStore.toggle(modelValue)}
              className={`shrink-0 rounded border border-neutral-700 bg-neutral-900 px-1.5 py-1 text-xs leading-none hover:bg-neutral-800 ${
                selectedIsFavorite ? 'text-amber-400' : 'text-neutral-400 hover:text-amber-300'
              }`}
            >
              {selectedIsFavorite ? '★' : '☆'}
            </button>
          )}
        </div>
        )}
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
          disabled={disabled || busyAction || (!draft.trim() && attachments.length === 0)}
          className="rounded bg-neutral-100 px-4 py-1.5 text-xs font-medium text-neutral-900 hover:bg-neutral-50 disabled:opacity-40"
        >
          {busyAction ? t('composer.sending') : t('composer.send')}
        </button>
      </div>
      <p className="mt-1.5 text-[10px] text-neutral-600">{t('composer.shortcutsHint')}</p>
    </div>
  );
}
