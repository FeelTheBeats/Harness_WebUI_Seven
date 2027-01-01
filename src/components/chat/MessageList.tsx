// Pure rendering of SessionMessageInfo[] (discriminator: `type`).
// User text is flat `text`; assistant bodies are content[] items
// (text | reasoning | tool, tool state discriminated by `status`).

import { useEffect, useRef, useState } from 'react';
import type {
  SessionMessageInfo,
  SessionMessageAssistant,
} from '@opencode/client/promise';

import type { Language } from '../../lib/i18n';
import { useLanguage, type LanguageContextValue } from '../../lib/LanguageContext';
import { usePreferences, type MessageColumnWidth } from '../../lib/preferences';
import { Markdown } from './Markdown';

export type MessagePhaseKind =
  | 'waiting'
  | 'thinking'
  | 'tool'
  | 'generating'
  | 'permission'
  | 'retry';

export interface MessagePhase {
  kind: MessagePhaseKind;
  tool?: string;
}

const COLUMN_WIDTH_CLASS: Record<MessageColumnWidth, string> = {
  '3xl': 'max-w-3xl',
  '4xl': 'max-w-4xl',
  '5xl': 'max-w-5xl',
  full: 'max-w-none',
};

interface MessageListProps {
  messages: SessionMessageInfo[];
  liveText?: string;
  liveReasoning?: string;
  hasSession: boolean;
  isBusy?: boolean;
  /** Epoch ms when the current busy turn started; drives the elapsed counter. */
  busySince?: number;
  /** Current turn phase (waiting/thinking/tool/generating/permission/retry). */
  phase?: MessagePhase;
  /** Quote an assistant message into the composer draft. */
  onReply?: (text: string) => void;
}

function phaseLabel(phase: MessagePhase, t: LanguageContextValue['t']): string {
  switch (phase.kind) {
    case 'waiting':
      return t('messages.phaseWaiting');
    case 'thinking':
      return t('messages.phaseThinking');
    case 'tool':
      return t('messages.phaseTool', { tool: phase.tool ?? '' });
    case 'generating':
      return t('messages.phaseGenerating');
    case 'permission':
      return t('messages.phasePermission');
    case 'retry':
      return t('messages.phaseRetry');
  }
}

function useElapsed(busySince?: number): number {
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    if (busySince === undefined) return;
    const update = () => {
      setElapsed(Math.max(0, Math.floor((Date.now() - busySince) / 1000)));
    };
    update();
    const id = window.setInterval(update, 1000);
    return () => window.clearInterval(id);
  }, [busySince]);
  return busySince === undefined ? 0 : elapsed;
}

function formatTime(ms: number, language: Language): string {
  try {
    return new Date(ms).toLocaleTimeString(language === 'cn' ? 'zh-CN' : 'en-US');
  } catch {
    return '';
  }
}

function truncate(text: string, max: number, t: LanguageContextValue['t']): string {
  return text.length > max
    ? `${text.slice(0, max)}\n${t('messages.truncatedSuffix', { count: text.length })}`
    : text;
}

function ToolCard({ item }: { item: Extract<SessionMessageAssistant['content'][number], { type: 'tool' }> }) {
  const { t, language } = useLanguage();
  const state = item.state;
  const statusColor =
    state.status === 'completed'
      ? 'text-emerald-400'
      : state.status === 'error'
        ? 'text-red-400'
        : 'text-amber-400';
  const inputText =
    state.status === 'streaming'
      ? state.input
      : JSON.stringify(state.input, null, 2);

  return (
    <div className="rounded border border-neutral-800 bg-neutral-900/60 px-3 py-2">
      <p className="flex items-baseline gap-2 text-xs">
        <span className="font-mono font-medium text-neutral-200">{item.name}</span>
        <span className={statusColor}>{item.state.status}</span>
        {item.time.completed && item.time.ran ? (
          <span className="text-neutral-600">{formatTime(item.time.completed, language)}</span>
        ) : null}
      </p>
      {inputText && (
        <pre className="mt-1 max-h-32 overflow-auto whitespace-pre-wrap break-words font-mono text-[11px] text-neutral-500">
          {truncate(inputText, 1200, t)}
        </pre>
      )}
      {item.name === 'question' && state.status === 'running' && (
        <p className="mt-1 text-[11px] text-amber-300">{t('messages.questionWaiting')}</p>
      )}
      {state.status === 'completed' &&
        state.content.map((part, i) =>
          part.type === 'text' ? (
            <pre
              key={i}
              className="mt-1 max-h-48 overflow-auto whitespace-pre-wrap break-words font-mono text-[11px] text-neutral-300"
            >
              {truncate(part.text, 4000, t)}
            </pre>
          ) : (
            <p key={i} className="mt-1 font-mono text-[11px] text-neutral-500">
              {part.name ?? part.uri}
            </p>
          ),
        )}
      {state.status === 'error' && (
        <p className="mt-1 text-xs text-red-400">{state.error.message}</p>
      )}
    </div>
  );
}

function ReasoningBlock({ text }: { text: string }) {
  const { t } = useLanguage();
  const prefs = usePreferences();
  const [open, setOpen] = useState(prefs.expandReasoning);
  return (
    <div className="text-xs text-neutral-500">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex cursor-pointer items-center gap-1 select-none hover:text-neutral-300"
      >
        <span aria-hidden="true" className={`inline-block transition-transform ${open ? 'rotate-90' : ''}`}>
          ▶
        </span>
        {t('messages.reasoning')}
      </button>
      {open && <div className="mt-1 whitespace-pre-wrap break-words italic">{text}</div>}
    </div>
  );
}

function AssistantMessage({
  message,
  onReply,
}: {
  message: SessionMessageAssistant;
  onReply?: (text: string) => void;
}) {
  const { t, language } = useLanguage();
  const [copied, setCopied] = useState(false);
  const plainText = message.content
    .flatMap((item) => (item.type === 'text' ? [item.text] : []))
    .join('\n\n')
    .trim();

  async function handleCopy() {
    if (!plainText) return;
    let ok = false;
    try {
      await navigator.clipboard.writeText(plainText);
      ok = true;
    } catch {
      try {
        const ta = document.createElement('textarea');
        ta.value = plainText;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        ok = document.execCommand('copy');
        ta.remove();
      } catch {
        ok = false;
      }
    }
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    }
  }

  const actionButtonClass =
    'shrink-0 rounded border border-neutral-800 bg-neutral-950/60 px-1.5 py-0.5 text-[10px] text-neutral-400 opacity-70 transition-opacity hover:text-neutral-100 hover:opacity-100 focus-visible:opacity-100';

  return (
    <div className="group rounded-2xl rounded-bl-md border border-neutral-800 bg-neutral-900/50 px-4 py-3 shadow-sm">
      <div className="mb-2 flex items-center gap-2">
        <p className="min-w-0 flex-1 truncate text-[10px] text-neutral-500" title={message.finish ?? undefined}>
          {message.agent} · {message.model.providerID}/{message.model.id}
          {message.time.completed ? ` · ${formatTime(message.time.completed, language)}` : ''}
        </p>
        {plainText && onReply && (
          <button type="button" onClick={() => onReply(plainText)} className={actionButtonClass}>
            {t('messages.reply')}
          </button>
        )}
        {plainText && (
          <button type="button" onClick={() => void handleCopy()} className={actionButtonClass} aria-label={t('messages.copy')}>
            {copied ? t('messages.copied') : t('messages.copy')}
          </button>
        )}
      </div>
      <div className="space-y-2">
      {message.content.map((item, i) => {
        if (item.type === 'text') {
          return (
            <Markdown
              key={i}
              text={item.text}
              className="break-words text-sm leading-relaxed text-neutral-100"
            />
          );
        }
        if (item.type === 'reasoning') {
          // Some providers return encrypted reasoning only: no delta events
          // and the persisted text is empty. An expander for it opens
          // nothing, so skip empty reasoning parts entirely.
          if (!item.text.trim()) return null;
          return <ReasoningBlock key={i} text={item.text} />;
        }
        return <ToolCard key={i} item={item} />;
      })}
      {message.error && <p className="text-sm text-red-400">{message.error.message}</p>}
      </div>
    </div>
  );
}

/** Persisted attachments store raw base64 + mime (Prompt.FileAttachment). */
function fileDataUrl(file: { data: string; mime: string }): string {
  return file.data.startsWith('data:') ? file.data : `data:${file.mime};base64,${file.data}`;
}

const SYSTEM_INLINE_MAX_CHARS = 400;

function SystemNotice({ description, text }: { description?: string; text: string }) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const lineCount = text.split('\n').length;
  if (text.length <= SYSTEM_INLINE_MAX_CHARS && lineCount <= 3) {
    return (
      <p className="text-center text-xs text-neutral-600">
        {description ? `${description}: ` : ''}
        <span className="whitespace-pre-wrap">{text}</span>
      </p>
    );
  }
  // Long system/synthetic notices (e.g. instruction-catalog updates) are
  // server bookkeeping, not conversation: collapse to one line by default
  // instead of dumping the whole payload into the transcript.
  const firstLine = text.split('\n').find((line) => line.trim()) ?? text;
  const head = description ? `${description}: ${firstLine}` : firstLine;
  const label = head.length > 160 ? `${head.slice(0, 160)}…` : head;
  return (
    <div className="text-center text-xs text-neutral-500">
      <p className="truncate" title={head}>
        <span>{label}</span>{' '}
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className="shrink-0 text-neutral-400 underline underline-offset-2 hover:text-neutral-100"
        >
          {open ? t('messages.hideDetail') : t('messages.showDetail')}
        </button>
      </p>
      {open && (
        <div className="mx-auto mt-1 max-h-96 overflow-auto whitespace-pre-wrap break-words rounded border border-neutral-800 bg-neutral-900/60 px-3 py-2 text-left text-[11px] text-neutral-400">
          {description ? `${description}:\n` : ''}
          {text}
        </div>
      )}
    </div>
  );
}

function MessageRow({
  message,
  onReply,
}: {
  message: SessionMessageInfo;
  onReply?: (text: string) => void;
}) {
  const { t } = useLanguage();
  switch (message.type) {
    case 'user':
      return (
        <div className="flex justify-end">
          <div className="max-w-[85%] rounded-2xl rounded-br-md bg-gradient-to-br from-neutral-800 to-neutral-900 px-3.5 py-2.5 shadow-md">
            <div className="whitespace-pre-wrap break-words text-sm text-neutral-100">
              {message.text}
            </div>
            {(message.files?.length ?? 0) > 0 && (
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {message.files!.map((file, i) =>
                  file.mime.startsWith('image/') ? (
                    <img
                      key={i}
                      src={fileDataUrl(file)}
                      alt={file.name ?? ''}
                      title={file.name}
                      className="max-h-40 max-w-full rounded-md border border-neutral-700 object-contain"
                    />
                  ) : (
                    <span
                      key={i}
                      title={`${file.name ?? file.mime} (${file.mime})`}
                      className="max-w-full truncate rounded border border-neutral-700 bg-neutral-900/70 px-1.5 py-0.5 text-[11px] text-neutral-400"
                    >
                      {file.name ?? file.mime}
                    </span>
                  ),
                )}
              </div>
            )}
          </div>
        </div>
      );
    case 'assistant':
      return <AssistantMessage message={message} onReply={onReply} />;
    case 'system':
    case 'synthetic':
      return <SystemNotice description={message.description} text={message.text} />;
    case 'skill':
      return (
        <p className="text-center text-xs text-neutral-500">
          {t('messages.skill')} <span className="text-neutral-300">{message.name}</span>
        </p>
      );
    case 'shell': {
      const output = message.output?.output;
      return (
        <div className="rounded border border-neutral-800 bg-neutral-900/60 px-3 py-2">
          <p className="font-mono text-xs text-neutral-300">$ {message.command}</p>
          <p className="mt-1 text-[11px] text-neutral-600">
            {message.status}
            {message.exit !== undefined ? t('messages.exitCode', { code: message.exit }) : ''}
          </p>
          {output && (
            <pre className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap break-words font-mono text-[11px] text-neutral-400">
              {truncate(output, 4000, t)}
            </pre>
          )}
        </div>
      );
    }
    case 'agent-switched':
      return <p className="text-center text-[11px] text-neutral-600">{t('messages.agentSwitched', { agent: message.agent })}</p>;
    case 'model-switched':
      return (
        <p className="text-center text-[11px] text-neutral-600">
          {t('messages.modelSwitched', { model: `${message.model.providerID}/${message.model.id}` })}
        </p>
      );
    case 'location-switched':
      return (
        <p className="truncate text-center text-[11px] text-neutral-600" title={message.location.directory}>
          {t('messages.directorySwitched', { directory: message.location.directory })}
        </p>
      );
    case 'compaction':
      if (message.status === 'failed') {
        return <p className="text-center text-xs text-red-400">{t('messages.compactionFailed', { message: message.error.message })}</p>;
      }
      return (
        <div className="rounded border border-neutral-800 bg-neutral-900/40 px-3 py-2">
          <p className="text-[11px] text-neutral-600">
            {t('messages.compactionLabel')}{message.reason}
            {message.status === 'completed' ? t('messages.compactionDone') : t('messages.compactionRunning')})
          </p>
          <div className="mt-1 whitespace-pre-wrap break-words text-xs text-neutral-400">
            {truncate(message.summary, 2000, t)}
          </div>
        </div>
      );
    case 'idle':
      if (message.outcome === 'succeeded') return null;
      return (
        <p className="text-center text-xs text-red-400">
          {message.outcome}
          {message.error ? `: ${message.error.message}` : ''}
        </p>
      );
    default:
      return null;
  }
}

export function MessageList({
  messages,
  liveText,
  liveReasoning,
  hasSession,
  isBusy,
  busySince,
  phase,
  onReply,
}: MessageListProps) {
  const { t } = useLanguage();
  const prefs = usePreferences();
  const elapsed = useElapsed(busySince);
  const scrollRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  // "Pinned" = the viewport is stuck to the latest message. While pinned,
  // every content-height change (streaming text, finished tool cards,
  // late-loading images) re-scrolls to the bottom; scrolling up unpins.
  const pinnedRef = useRef(true);
  // scrollHeight captured before prepending older messages, so the
  // viewport can be re-anchored to the same message after the prepend.
  const anchorHeightRef = useRef<number | null>(null);
  const [showJump, setShowJump] = useState(false);

  // Cap the rendered history: only the latest page is shown by default,
  // earlier messages load on demand via the button at the top.
  const pageSize = prefs.messagePageSize;
  const [visibleCount, setVisibleCount] = useState(pageSize);
  const firstMessageId = messages[0]?.id;
  const [prevFirstMessageId, setPrevFirstMessageId] = useState(firstMessageId);
  if (firstMessageId !== prevFirstMessageId) {
    setPrevFirstMessageId(firstMessageId);
    setVisibleCount(pageSize);
  }
  useEffect(() => {
    setVisibleCount(pageSize);
  }, [pageSize]);
  const hiddenCount = Math.max(0, messages.length - visibleCount);
  const visibleMessages = hiddenCount > 0 ? messages.slice(-visibleCount) : messages;

  // A different conversation's history replaces the list wholesale:
  // start pinned to its latest message again.
  const prevFirstRef = useRef(firstMessageId);
  useEffect(() => {
    if (prevFirstRef.current !== firstMessageId) {
      prevFirstRef.current = firstMessageId;
      pinnedRef.current = true;
    }
  }, [firstMessageId]);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const lastIsUser = messages[messages.length - 1]?.type === 'user';
    if (lastIsUser) pinnedRef.current = true;
    if (prefs.followStreaming || pinnedRef.current) {
      el.scrollTop = el.scrollHeight;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [messages.length, liveText?.length, liveReasoning?.length, prefs.followStreaming]);

  // Follow *height* changes, not just message-count changes: finished
  // tool cards, late-loading images and the sliding pagination window
  // all change the content height without changing the deps above.
  useEffect(() => {
    const content = contentRef.current;
    const el = scrollRef.current;
    if (!content || !el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      if (anchorHeightRef.current !== null) {
        const delta = el.scrollHeight - anchorHeightRef.current;
        anchorHeightRef.current = null;
        if (delta !== 0) el.scrollTop += delta;
        return;
      }
      if (pinnedRef.current) {
        el.scrollTop = el.scrollHeight;
      }
    });
    observer.observe(content);
    return () => observer.disconnect();
  }, [hasSession]);

  function handleScroll() {
    const el = scrollRef.current;
    if (!el) return;
    const remaining = el.scrollHeight - el.scrollTop - el.clientHeight;
    pinnedRef.current = remaining < 150;
    setShowJump((prev) => {
      const far = remaining > 250;
      return prev === far ? prev : far;
    });
  }

  function jumpToLatest() {
    const el = scrollRef.current;
    if (!el) return;
    pinnedRef.current = true;
    el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
  }

  if (!hasSession) {
    return (
      <div className="flex h-full items-center justify-center px-6">
        <p className="max-w-sm text-center text-sm text-neutral-500">
          {t('messages.noSession')}
        </p>
      </div>
    );
  }

  return (
    <div className="relative h-full">
    <div
      ref={scrollRef}
      data-msg-list
      onScroll={handleScroll}
      onWheel={(e) => {
        // Intent to read older history unpins immediately, before the
        // resulting scroll event (and any in-flight auto-scroll) races it.
        if (e.deltaY < 0) pinnedRef.current = false;
      }}
      className="h-full overflow-y-auto px-4 py-3"
    >
      <div ref={contentRef} className={`mx-auto w-full ${COLUMN_WIDTH_CLASS[prefs.messageColumnWidth]} space-y-3`}>
      {hiddenCount > 0 && (
        <div className="flex justify-center">
          <button
            type="button"
            onClick={() => {
              anchorHeightRef.current = scrollRef.current?.scrollHeight ?? null;
              setVisibleCount((c) => c + pageSize);
            }}
            className="rounded-full border border-neutral-700 bg-neutral-900/70 px-3 py-1 text-[11px] text-neutral-300 hover:bg-neutral-800 hover:text-neutral-100"
          >
            {t('messages.showEarlier', { count: hiddenCount })}
          </button>
        </div>
      )}
      {visibleMessages.map((message) => (
        <MessageRow key={message.id} message={message} onReply={onReply} />
      ))}
      {isBusy && (
        <div
          data-testid="msg-waiting"
          className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-neutral-500"
        >
          <span className="flex gap-1" aria-hidden="true">
            <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-emerald-400" />
            <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-emerald-400 [animation-delay:150ms]" />
            <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-emerald-400 [animation-delay:300ms]" />
          </span>
          <span>{phase ? phaseLabel(phase, t) : t('messages.waiting')}</span>
          {busySince !== undefined && (
            <span data-testid="msg-elapsed" className="text-neutral-600">
              {elapsed < 60
                ? t('messages.elapsed', { seconds: elapsed })
                : t('messages.elapsedMin', {
                    minutes: Math.floor(elapsed / 60),
                    seconds: elapsed % 60,
                  })}
            </span>
          )}
        </div>
      )}
      {liveReasoning && (
        <div className="whitespace-pre-wrap break-words text-xs italic text-neutral-500">
          {liveReasoning}
        </div>
      )}
      {liveText && (
        <Markdown
          text={liveText}
          className="break-words text-sm leading-relaxed text-neutral-100"
        />
      )}
      {messages.length === 0 && !liveText && (
        <p className="pt-8 text-center text-sm text-neutral-600">{t('messages.noMessages')}</p>
      )}
      </div>
    </div>
    {showJump && (
      <button
        type="button"
        data-testid="msg-jump-latest"
        onClick={jumpToLatest}
        className="absolute right-4 bottom-4 z-10 rounded-full border border-neutral-600 bg-neutral-900 px-3 py-1.5 text-[11px] text-neutral-200 shadow-lg hover:bg-neutral-800"
      >
        ↓ {t('messages.jumpToLatest')}
      </button>
    )}
    </div>
  );
}
