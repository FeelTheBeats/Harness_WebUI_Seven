// Keyboard-first directory control (cd semantics) with silent Tab completion.
// Type an absolute/relative path or a `cd ...` command; subdirectories of the
// directory being typed complete in a dropdown (↑/↓ + Enter/Tab to accept,
// Esc to revert). Parent (`..`), home (`~`) and recent project directories
// are one-click chips. Committing a different directory detaches the pane's
// session (handled by the layout store via onCommitDirectory).

import { useEffect, useRef, useState } from 'react';

import { describeError } from '../../api/errors';
import { listSubdirectoryNames } from '../../api/fs';
import {
  directoryBaseName,
  getHomeDirectory,
  parentDirectory,
  parseCdCommand,
  resolveDirectoryInput,
} from '../../lib/cdPath';
import type { ServerConfig } from '../../lib/connection';
import { useLanguage } from '../../lib/LanguageContext';
import type { TerminalLine } from '../../store/terminalStore';
import { TerminalLog } from './TerminalLog';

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
  /** After an Enter-commit; receives the typed text for terminal logging. */
  onCommitted?: (raw: string) => void;
  /** Move focus to the session list (empty/same-directory Enter only; a real cd keeps the cursor here). */
  onMoveFocusToSessions?: () => void;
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
  /** Focused pane's terminal lines, shown in the popup while the prompt is focused. */
  terminalLines?: TerminalLine[];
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
  onMoveFocusToSessions,
  onOpenSessionByIndex,
  onNewSessionCommand,
  onCreateSessionHere,
  onCommand,
  onCommandError,
  terminalLines,
}: DirectoryFieldProps) {
  const { t } = useLanguage();
  // Terminal-like: the prompt starts empty; the current directory shows in
  // the prompt prefix and via the `pwd` command, not as pre-filled text.
  const [text, setText] = useState('');
  const [focused, setFocused] = useState(false);

  // Track focus with native listeners (not React synthetic onFocus/onBlur):
  // programmatic focus() from the Dashboard autofocus must expand the
  // prompt just like a real click does.
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    const onFocus = () => setFocused(true);
    const onBlur = () => setFocused(false);
    el.addEventListener('focus', onFocus);
    el.addEventListener('blur', onBlur);
    return () => {
      el.removeEventListener('focus', onFocus);
      el.removeEventListener('blur', onBlur);
    };
  }, []);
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

  // No completion popup: Tab completes silently (below), and `ls` is the
  // way to look at a directory — like a plain shell prompt.

  async function commit(raw: string, focusOnward = false) {
    const resolved =
      parseCdCommand(raw, directory, previousDirectory) ??
      resolveDirectoryInput(raw, directory);
    // Executing a command clears the prompt line (terminal-like).
    setText('');
    if (!resolved || resolved === directory) {
      // Empty/same-directory Enter: move focus onward to the session list.
      if (focusOnward) {
        onCommitted?.(raw);
        onMoveFocusToSessions?.();
      }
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
    // A real cd keeps the cursor in the prompt (like a shell): only log it.
    if (focusOnward) onCommitted?.(raw);
  }

  /** Silent Tab completion: fill the unique match (with `/`), or the common
   *  prefix of several matches; if neither progresses, leave the line alone
   *  (the user can `ls` to look). Understands a leading `cd ` prefix. */
  async function completeWithTab() {
    const trimmed = text.trim();

    // Command-position completion (no space typed yet): complete command
    // names first, like a shell. `l` -> `ls`, `pw` -> `pwd`, `open` -> `open `.
    if (trimmed && !/\s/.test(trimmed)) {
      const COMMANDS = ['cd', 'ls', 'pwd', 'open', 'new', 'clear', 'help'];
      const cmdMatches = COMMANDS.filter((c) => c.startsWith(trimmed.toLowerCase()));
      if (cmdMatches.length === 1) {
        const m = cmdMatches[0];
        setText(m === 'cd' || m === 'open' ? `${m} ` : m);
        return;
      }
      if (cmdMatches.length > 1) {
        let common = cmdMatches[0];
        for (const m of cmdMatches.slice(1)) {
          let i = 0;
          while (i < common.length && i < m.length && common[i] === m[i]) i++;
          common = common.slice(0, i);
          if (!common) break;
        }
        if (common.length > trimmed.length) {
          setText(common);
          return;
        }
        if (common) return; // ambiguous (e.g. `c` -> cd/clear): let user `ls`/type more
      }
      // No command match: fall through to path completion (bare directory name).
    }

    const hasCdPrefix = /^\s*cd\s+/.test(text);
    const pathText = trimmed.startsWith('cd ')
      ? trimmed.slice(3).trimStart()
      : trimmed === 'cd'
        ? ''
        : trimmed;
    const slash = pathText.lastIndexOf('/');
    const dirPart = slash >= 0 ? pathText.slice(0, slash + 1) : '';
    const prefix = slash >= 0 ? pathText.slice(slash + 1) : pathText;
    const targetDir = resolveDirectoryInput(dirPart === '' ? '.' : dirPart, directory);
    if (!targetDir) return;
    let names: string[];
    try {
      names = await listSubdirectoryNames(cfg, targetDir);
    } catch {
      return;
    }
    const matches = prefix
      ? names.filter((n) => n.toLowerCase().startsWith(prefix.toLowerCase()))
      : names;
    if (matches.length === 0) return;
    let completedName: string;
    if (matches.length === 1) {
      completedName = `${matches[0]}/`;
    } else {
      let common = matches[0];
      for (const m of matches.slice(1)) {
        let i = 0;
        while (i < common.length && i < m.length && common[i] === m[i]) i++;
        common = common.slice(0, i);
        if (!common) break;
      }
      if (common === prefix) return; // no progress — user can `ls`
      completedName = common;
    }
    const completedPath = `${dirPart}${completedName}`;
    setText(hasCdPrefix ? `cd ${completedPath}` : completedPath);
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    const native = e.nativeEvent;
    if (native.isComposing || e.keyCode === 229 || native.keyCode === 229) return;
    if (e.key === 'ArrowDown') {
      if (onNavigateSessions?.(1)) {
        e.preventDefault();
        sessionNavRef.current = true;
      }
    } else if (e.key === 'ArrowUp') {
      if (onNavigateSessions?.(-1)) {
        e.preventDefault();
        sessionNavRef.current = true;
      }
    } else if (e.key === 'Tab') {
      e.preventDefault();
      void completeWithTab();
    } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      onCreateSessionHere?.();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const trimmed = text.trim();
      const openMatch = trimmed.match(/^(?:open\s+)?(\d+)$/);
      if (sessionNavRef.current && onOpenHighlightedSession?.()) {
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
      inputRef.current?.blur();
    }
  }

  const homeDirectory = getHomeDirectory();
  const promptLabel =
    directory === homeDirectory
      ? '~'
      : directory.startsWith(`${homeDirectory}/`)
        ? `~${directory.slice(homeDirectory.length)}`
        : directory;
  const parent = parentDirectory(directory);
  const chips: Array<{ label: string; value: string; title: string }> = [
    { label: '..', value: parent, title: parent },
    { label: '~', value: homeDirectory, title: homeDirectory },
    ...recentDirectories
      .filter((d) => d !== directory)
      .slice(0, 4)
      .map((d) => ({ label: directoryBaseName(d), value: d, title: d })),
  ];

  return (
    <div className="relative">
      <div
        onClick={() => {
          if (document.activeElement !== inputRef.current) inputRef.current?.focus();
        }}
        className="flex cursor-text items-center gap-1.5 rounded-xl border border-neutral-700 bg-neutral-900/70 px-2 shadow-inner transition-all focus-within:border-emerald-600 focus-within:shadow-[0_0_0_3px_var(--focus-ring-soft)]"
      >
        <span
          aria-hidden="true"
          title={directory}
          className="max-w-40 shrink-0 truncate select-none font-mono text-[11px] font-semibold text-emerald-400"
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
          onKeyDown={onKeyDown}
          data-testid="directory-input"
          spellCheck={false}
          placeholder={t('dir.placeholder')}
          aria-label={t('dir.ariaLabel')}
          title={t('dir.title')}
          className={`${focused ? 'min-w-0 flex-1' : 'w-0 min-w-0 flex-none'} truncate bg-transparent py-1 font-mono text-[11px] text-neutral-200 focus:outline-none`}
        />
        <div className="flex max-w-[42%] shrink-0 items-center gap-1 overflow-x-auto py-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {chips.map((chip) => (
            <button
              key={`${chip.label}:${chip.value}`}
              type="button"
              title={chip.title}
              onMouseDown={(e) => e.preventDefault()}
              onClick={(e) => {
                e.stopPropagation();
                setText('');
                if (chip.value !== directory) onCommitDirectory(chip.value);
              }}
              className="max-w-28 shrink-0 truncate rounded border border-neutral-700 bg-neutral-900/70 px-1.5 py-0.5 font-mono text-[10px] text-neutral-400 hover:border-neutral-600 hover:text-neutral-200"
            >
              {chip.label}
            </button>
          ))}
        </div>
      </div>
      {commitError && (
        <p role="alert" className="mt-1 text-[11px] text-red-400">
          {commitError}
        </p>
      )}
      {focused && terminalLines && terminalLines.length > 0 && (
        <div className="absolute inset-x-0 top-full z-30 mt-1 overflow-hidden rounded-xl border border-neutral-700 bg-neutral-950 shadow-2xl">
          <TerminalLog lines={terminalLines} currentDirectory={directory} bare />
        </div>
      )}

    </div>
  );
}
