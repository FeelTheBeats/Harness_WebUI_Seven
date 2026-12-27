// Keyboard-first directory control (cd semantics) with visual completions.
// Type an absolute/relative path or a `cd ...` command; subdirectories of the
// directory being typed complete in a dropdown (↑/↓ + Enter/Tab to accept,
// Esc to revert). Parent (`..`), home (`~`) and recent project directories
// are one-click chips. Committing a different directory detaches the pane's
// session (handled by the layout store via onCommitDirectory).

import { useEffect, useRef, useState } from 'react';

import { describeError } from '../../api/errors';
import { listSubdirectoryNames } from '../../api/fs';
import {
  HOME_DIRECTORY,
  directoryBaseName,
  parentDirectory,
  parseCdCommand,
  resolveDirectoryInput,
} from '../../lib/cdPath';
import type { ServerConfig } from '../../lib/connection';

interface DirectoryFieldProps {
  cfg: ServerConfig;
  directory: string;
  previousDirectory: string | null;
  recentDirectories?: string[];
  onCommitDirectory: (directory: string) => void;
  registerInput?: (element: HTMLInputElement | null) => void;
  /** Delegate ↑/↓ to the session list when no completions are showing. */
  onNavigateSessions?: (delta: 1 | -1) => boolean;
  /** Open the session highlighted via delegated navigation, if any. */
  onOpenHighlightedSession?: () => boolean;
  /** After an Enter-commit, move focus onward; receives the typed text for terminal logging. */
  onCommitted?: (raw: string) => void;
  /** Terminal commands handled by the parent (ls/pwd/clear/help...). Return true if handled. */
  onCommand?: (raw: string) => boolean;
  /** Invalid cd target (directory does not exist) — parent logs it to the terminal. */
  onCommandError?: (message: string) => void;
  /** Terminal commands: `open <n>` / bare `<n>` opens the n-th session. */
  onOpenSessionByIndex?: (index1Based: number) => boolean;
  /** Terminal command: bare `new` focuses the composer for a new session. */
  onNewSessionCommand?: () => boolean;
  /** Ctrl+Enter in the prompt: create a session in the current directory now. */
  onCreateSessionHere?: () => void;
}

export function DirectoryField({
  cfg,
  directory,
  previousDirectory,
  recentDirectories = [],
  onCommitDirectory,
  registerInput,
  onNavigateSessions,
  onOpenHighlightedSession,
  onCommitted,
  onOpenSessionByIndex,
  onNewSessionCommand,
  onCreateSessionHere,
  onCommand,
  onCommandError,
}: DirectoryFieldProps) {
  // Terminal-like: the prompt starts empty; the current directory shows in
  // the prompt prefix and via the `pwd` command, not as pre-filled text.
  const [text, setText] = useState('');
  const [focused, setFocused] = useState(false);
  const [completions, setCompletions] = useState<string[]>([]);
  const [highlight, setHighlight] = useState(-1);
  const [listDir, setListDir] = useState(directory);
  const inputRef = useRef<HTMLInputElement>(null);
  const sessionNavRef = useRef(false);
  const [commitError, setCommitError] = useState<string | null>(null);

  // Reflect external directory changes (e.g. /cd from the composer) when the
  // prompt is not focused: the line goes back to empty (fresh terminal line).
  // Deliberately NOT tied to focus loss — switching windows must not eat a
  // half-typed command.
  useEffect(() => {
    if (document.activeElement !== inputRef.current) setText('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [directory]);

  // Fetch completions for the directory portion of the current text.
  // Understands a leading `cd ` command prefix (`cd L<Tab>`, `cd /<Tab>`...)
  // exactly like a shell prompt would.
  useEffect(() => {
    if (!focused) return;
    const trimmed = text.trim();
    const pathText = trimmed.startsWith('cd ')
      ? trimmed.slice(3).trimStart()
      : trimmed === 'cd'
        ? ''
        : trimmed;
    const slash = pathText.lastIndexOf('/');
    const dirPart = slash >= 0 ? pathText.slice(0, slash + 1) : '.';
    const prefix = slash >= 0 ? pathText.slice(slash + 1) : pathText;
    const targetDir = resolveDirectoryInput(dirPart, directory);
    if (!targetDir) return;

    let cancelled = false;
    const timer = setTimeout(() => {
      listSubdirectoryNames(cfg, targetDir)
        .then((names) => {
          if (cancelled) return;
          const filtered = prefix
            ? names.filter((n) => n.toLowerCase().startsWith(prefix.toLowerCase()))
            : names;
          setListDir(targetDir);
          setCompletions(filtered.slice(0, 8));
          setHighlight(-1);
        })
        .catch(() => {
          if (!cancelled) setCompletions([]);
        });
    }, 180);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [cfg, directory, focused, text]);

  async function commit(raw: string, focusOnward = false) {
    const resolved =
      parseCdCommand(raw, directory, previousDirectory) ??
      resolveDirectoryInput(raw, directory);
    // Executing a command clears the prompt line (terminal-like).
    setText('');
    if (!resolved || resolved === directory) {
      // Enter in the prompt still moves focus onward to the session list.
      if (focusOnward) onCommitted?.(raw);
      return;
    }
    // Validate before switching: a typo'd relative path must not strand the
    // pane in a nonexistent location (server then errors on every load).
    try {
      await listSubdirectoryNames(cfg, resolved);
    } catch (err) {
      const message = describeError(err).title;
      setCommitError(message);
      onCommandError?.(message);
      return;
    }
    setCommitError(null);
    onCommitDirectory(resolved);
    if (focusOnward) onCommitted?.(raw);
  }

  /** Completions are "active" only while typing a path other than the current directory. */
  function completionsActive(): boolean {
    return completions.length > 0 && resolveDirectoryInput(text, directory) !== directory;
  }

  function acceptCompletion(name: string) {
    const completed = `${listDir === '/' ? '' : listDir}/${name}/`;
    // Preserve a typed `cd ` prefix, like shell completion would.
    setText(/^\s*cd\s+/.test(text) ? `cd ${completed}` : completed);
    setHighlight(-1);
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'ArrowDown') {
      if (completionsActive()) {
        e.preventDefault();
        setHighlight((h) => (h + 1) % completions.length);
      } else if (onNavigateSessions?.(1)) {
        e.preventDefault();
        sessionNavRef.current = true;
      }
    } else if (e.key === 'ArrowUp') {
      if (completionsActive()) {
        e.preventDefault();
        setHighlight((h) => (h <= 0 ? completions.length - 1 : h - 1));
      } else if (onNavigateSessions?.(-1)) {
        e.preventDefault();
        sessionNavRef.current = true;
      }
    } else if (e.key === 'Tab') {
      e.preventDefault();
      const pick = highlight >= 0 ? completions[highlight] : completions[0];
      if (pick) acceptCompletion(pick);
    } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      onCreateSessionHere?.();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const pick = completionsActive() && highlight >= 0 ? completions[highlight] : undefined;
      const trimmed = text.trim();
      const openMatch = trimmed.match(/^(?:open\s+)?(\d+)$/);
      if (pick) {
        acceptCompletion(pick);
      } else if (sessionNavRef.current && onOpenHighlightedSession?.()) {
        sessionNavRef.current = false;
        setText('');
      } else if (openMatch && onOpenSessionByIndex?.(Number(openMatch[1]))) {
        sessionNavRef.current = false;
        setText('');
      } else if (trimmed === 'new' && onNewSessionCommand?.()) {
        sessionNavRef.current = false;
        setText('');
      } else if (onCommand?.(trimmed)) {
        // Executed terminal commands (ls/pwd/help/clear...) clear the line,
        // like a real shell prompt returning empty for the next command.
        sessionNavRef.current = false;
        setText('');
      } else {
        commit(text, true);
      }
    } else if (e.key === 'Escape') {
      sessionNavRef.current = false;
      setText('');
      setCompletions([]);
      inputRef.current?.blur();
    }
  }

  const promptLabel =
    directory === HOME_DIRECTORY
      ? '~'
      : directory.startsWith(`${HOME_DIRECTORY}/`)
        ? `~${directory.slice(HOME_DIRECTORY.length)}`
        : directory;
  const parent = parentDirectory(directory);
  const chips: Array<{ label: string; value: string; title: string }> = [
    { label: '..', value: parent, title: parent },
    { label: '~', value: HOME_DIRECTORY, title: HOME_DIRECTORY },
    ...recentDirectories
      .filter((d) => d !== directory)
      .slice(0, 4)
      .map((d) => ({ label: directoryBaseName(d), value: d, title: d })),
  ];

  return (
    <div className="relative">
      <div className="flex items-center gap-1.5 rounded border border-neutral-800 bg-neutral-900/60 px-2 transition-colors focus-within:border-emerald-700">
        <span
          aria-hidden="true"
          title={directory}
          className="max-w-56 shrink-0 truncate select-none font-mono text-[11px] font-semibold text-emerald-400"
        >
          {promptLabel} $
        </span>
        <input
          ref={(el) => {
            inputRef.current = el;
            registerInput?.(el);
          }}
          value={text}
          onChange={(e) => {
            sessionNavRef.current = false;
            setCommitError(null);
            setText(e.target.value);
          }}
          onFocus={() => setFocused(true)}
          onBlur={() => {
            // Losing focus (clicking away, switching windows) must NOT
            // execute or clear the half-typed line — shells keep it.
            setFocused(false);
            setCompletions([]);
            setHighlight(-1);
          }}
          onKeyDown={onKeyDown}
          spellCheck={false}
          placeholder="cd <path> · ls · pwd · open <n> · help"
          aria-label="Pane directory (type a path or cd command, ↑↓ to complete)"
          title="Terminal prompt — type a path, relative path, or cd command. ↑/↓ complete/select, Enter accepts/commits/opens, Esc reverts."
          className="min-w-0 flex-1 truncate bg-transparent py-1 font-mono text-[11px] text-neutral-200 focus:outline-none"
        />
      </div>
      {commitError && (
        <p role="alert" className="mt-1 text-[11px] text-red-400">
          {commitError}
        </p>
      )}

      {focused && completions.length > 0 && (
        <ul className="absolute left-0 right-0 top-full z-20 mt-1 max-h-44 overflow-y-auto rounded border border-neutral-700 bg-neutral-900 py-1 shadow-xl">
          {completions.map((name, i) => (
            <li key={name}>
              <button
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  acceptCompletion(name);
                  inputRef.current?.focus();
                }}
                className={
                  i === highlight
                    ? 'block w-full truncate bg-neutral-800 px-2 py-1 text-left font-mono text-[11px] text-neutral-100'
                    : 'block w-full truncate px-2 py-1 text-left font-mono text-[11px] text-neutral-400 hover:bg-neutral-800'
                }
              >
                {name}/
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="mt-1 flex flex-wrap gap-1">
        {chips.map((chip) => (
          <button
            key={`${chip.label}:${chip.value}`}
            type="button"
            title={chip.title}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              setText(chip.value);
              if (chip.value !== directory) onCommitDirectory(chip.value);
            }}
            className="rounded border border-neutral-800 bg-neutral-900/70 px-1.5 py-0.5 font-mono text-[10px] text-neutral-400 hover:border-neutral-600 hover:text-neutral-200"
          >
            {chip.label}
          </button>
        ))}
      </div>
    </div>
  );
}
