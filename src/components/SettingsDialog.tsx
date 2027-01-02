// Settings modal: manual connection form, appearance (theme/language),
// and Phase 1 diagnostics. Opened from the header gear button; the slim
// manual-connection bar no longer occupies page flow.
import { useState } from 'react';

import { testClaudeConnection } from '../api/claudeBoard';
import { describeError, type DisplayError } from '../api/errors';
import { useModalFocus } from '../hooks/useModalFocus';
import type { AutofillNote, ConnectionStatus } from '../hooks/useServerConnection';
import { updateClaudeConfig, useClaudeConfig } from '../lib/claudeConfig';
import type { ServerConfig } from '../lib/connection';
import { useLanguage } from '../lib/LanguageContext';
import { updatePreferences, usePreferences, type MessageColumnWidth } from '../lib/preferences';
import { THEME_PRESETS, type ThemePreset } from '../lib/theme';
import { DirectoryProbe } from './DirectoryProbe';
import { LanguageToggle } from './LanguageToggle';
import { ProjectsPanel } from './ProjectsPanel';

interface SettingsDialogProps {
  onClose: () => void;
  draft: ServerConfig;
  onDraftChange: (patch: Partial<ServerConfig>) => void;
  onConnect: () => void;
  onDisconnect: () => void;
  status: ConnectionStatus;
  error: DisplayError | null;
  autofillNote?: AutofillNote;
  themeId: string;
  onThemeChange: (themeId: string) => void;
  diagConfig: ServerConfig | null;
}

function ToggleRow({
  label,
  checked,
  onChange,
  testId,
}: {
  label: string;
  checked: boolean;
  onChange: (next: boolean) => void;
  testId: string;
}) {
  return (
    <div className="flex items-center gap-3">
      <span className="flex-1 text-xs text-neutral-300">{label}</span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        data-testid={testId}
        onClick={() => onChange(!checked)}
        className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${checked ? 'bg-emerald-600' : 'bg-neutral-700'}`}
      >
        <span
          className={`absolute top-0.5 h-4 w-4 rounded-full bg-neutral-100 transition-all ${checked ? 'left-[18px]' : 'left-0.5'}`}
        />
      </button>
    </div>
  );
}

export function SettingsDialog({
  onClose,
  draft,
  onDraftChange,
  onConnect,
  onDisconnect,
  status,
  error,
  autofillNote,
  themeId,
  onThemeChange,
  diagConfig,
}: SettingsDialogProps) {
  const { t } = useLanguage();
  const prefs = usePreferences();
  const claudeCfg = useClaudeConfig();
  const [claudeUrlDraft, setClaudeUrlDraft] = useState(claudeCfg.baseUrl);
  const [claudeTokenDraft, setClaudeTokenDraft] = useState(claudeCfg.token);
  const [claudeTest, setClaudeTest] = useState<{
    state: 'idle' | 'testing' | 'ok' | 'error';
    message?: string;
  }>({ state: 'idle' });

  function commitClaudeDraft() {
    updateClaudeConfig({
      baseUrl: claudeUrlDraft.trim(),
      token: claudeTokenDraft.trim(),
    });
  }

  async function testClaudeDraft() {
    const nextCfg = {
      ...claudeCfg,
      baseUrl: claudeUrlDraft.trim(),
      token: claudeTokenDraft.trim(),
    };
    updateClaudeConfig({ baseUrl: nextCfg.baseUrl, token: nextCfg.token });
    setClaudeTest({ state: 'testing' });
    try {
      await testClaudeConnection(nextCfg);
      setClaudeTest({ state: 'ok' });
    } catch (err) {
      setClaudeTest({ state: 'error', message: describeError(err).title });
    }
  }
  // Diagnostics stay folded away by default; the choice persists locally.
  const [diagOpen, setDiagOpen] = useState<boolean>(() => {
    try {
      return localStorage.getItem('seven.settings.diagnostics.v1') === 'open';
    } catch {
      return false;
    }
  });
  const dialogRef = useModalFocus(onClose);
  const inputClass =
    'w-full rounded border border-neutral-700 bg-neutral-900 px-3 py-2 text-sm text-neutral-100 placeholder:text-neutral-500 focus:border-neutral-500 focus:outline-none';
  const showNote = autofillNote === 'unavailable';

  const sectionTitle = 'mb-3 text-sm font-semibold text-neutral-200';
  const segmentedButton = (active: boolean) =>
    active
      ? 'rounded-full bg-neutral-100 px-2.5 py-1 text-[11px] font-semibold text-neutral-900 shadow'
      : 'rounded-full px-2.5 py-1 text-[11px] font-medium text-neutral-400 hover:bg-neutral-800 hover:text-neutral-100';
  const segmentedGroup = 'flex shrink-0 rounded-full border border-neutral-700/70 bg-neutral-900/70 p-0.5 shadow-inner';

  function handleNotifyToggle(key: 'notifyOnComplete' | 'notifyOnPermission', next: boolean) {
    updatePreferences({ [key]: next });
    if (next && typeof Notification !== 'undefined' && Notification.permission === 'default') {
      try {
        void Promise.resolve(Notification.requestPermission()).catch(() => undefined);
      } catch {
        // Older engines without the promise form — permission prompt is best-effort.
      }
    }
  }
  const darkThemes = THEME_PRESETS.filter((preset) => preset.mode === 'dark');
  const lightThemes = THEME_PRESETS.filter((preset) => preset.mode === 'light');
  const themeCard = (preset: ThemePreset) => {
    const active = preset.id === themeId;
    return (
      <button
        key={preset.id}
        type="button"
        data-testid={`settings-theme-${preset.id}`}
        aria-pressed={active}
        title={preset.family}
        onClick={() => onThemeChange(preset.id)}
        className={`group flex flex-col gap-1.5 rounded-xl border p-2 text-left transition ${
          active
            ? 'border-emerald-600 bg-emerald-950/30 ring-1 ring-emerald-500/40'
            : 'border-neutral-700 bg-neutral-900/60 hover:border-neutral-500 hover:bg-neutral-800/70'
        }`}
      >
        <span
          className="flex h-12 overflow-hidden rounded-lg border border-neutral-700/80"
          style={{ background: preset.preview.bg }}
        >
          <span
            className="flex w-[38%] flex-col justify-center gap-1 px-1.5"
            style={{ background: preset.preview.surface }}
          >
            <span
              className="h-1 w-3/4 rounded-full"
              style={{ background: preset.preview.text }}
            />
            <span
              className="h-1 w-1/2 rounded-full"
              style={{ background: preset.preview.muted }}
            />
          </span>
          <span className="flex flex-1 items-center justify-end gap-1.5 pr-2">
            <span
              className="h-2 w-2 rounded-full"
              style={{ background: preset.preview.accent }}
            />
            <span
              className="h-2 w-2 rounded-full"
              style={{ background: preset.preview.border }}
            />
          </span>
        </span>
        <span className="flex items-center justify-between gap-1.5">
          <span className="min-w-0 truncate text-[11px] font-medium text-neutral-200">
            {preset.name}
          </span>
          {active && (
            <span aria-hidden="true" className="shrink-0 text-[10px] text-emerald-400">
              ✓
            </span>
          )}
        </span>
      </button>
    );
  };

  return (
    <div
      data-testid="settings-dialog"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={t('settings.title')}
        className="flex max-h-[86vh] w-[min(680px,92vw)] flex-col overflow-hidden rounded-2xl border border-neutral-700 bg-neutral-950 shadow-2xl"
      >
        <div className="flex items-center gap-2 border-b border-neutral-700 px-4 py-3">
          <h2 className="text-sm font-semibold text-neutral-100">{t('settings.title')}</h2>
          <span className="flex-1" />
          <button
            type="button"
            autoFocus
            onClick={onClose}
            title={t('settings.close')}
            aria-label={t('settings.close')}
            className="shrink-0 rounded border border-neutral-700 px-2 py-0.5 text-xs text-neutral-300 hover:bg-neutral-800 hover:text-neutral-100"
          >
            ✕
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-6 overflow-y-auto p-4">
          <section>
            <h3 className={sectionTitle}>{t('settings.connection')}</h3>
            {(showNote || error) && (
              <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1">
                {showNote && (
                  <span className="text-[11px] text-amber-400/90">{t('connection.autofillUnavailable')}</span>
                )}
                {error && (
                  <span className="text-xs text-red-400" title={error.hint ?? undefined}>
                    {error.title}
                    {error.hint ? <span className="text-red-400/70"> — {error.hint}</span> : null}
                  </span>
                )}
              </div>
            )}
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block sm:col-span-2">
                <span className="mb-1 block text-xs text-neutral-400">
                  {t('connection.baseUrl')} <span className="text-neutral-600">{t('connection.baseUrlHint')}</span>
                </span>
                <input
                  className={inputClass}
                  value={draft.baseUrl}
                  onChange={(e) => onDraftChange({ baseUrl: e.target.value })}
                  placeholder="http://127.0.0.1:19474"
                  spellCheck={false}
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-xs text-neutral-400">{t('connection.username')}</span>
                <input
                  className={inputClass}
                  value={draft.username}
                  onChange={(e) => onDraftChange({ username: e.target.value })}
                  spellCheck={false}
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-xs text-neutral-400">
                  {t('connection.password')} <span className="text-neutral-600">{t('connection.passwordHint')}</span>
                </span>
                <input
                  className={inputClass}
                  type="password"
                  autoComplete="current-password"
                  value={draft.password}
                  onChange={(e) => onDraftChange({ password: e.target.value })}
                  placeholder="OPENCODE_PASSWORD"
                />
              </label>
            </div>

            <div className="mt-3 flex gap-2">
              <button
                type="button"
                onClick={onConnect}
                disabled={status === 'connecting'}
                className="rounded bg-neutral-100 px-4 py-2 text-sm font-medium text-neutral-900 hover:bg-neutral-50 disabled:opacity-50"
              >
                {status === 'connecting' ? t('connection.statusConnecting') : t('connection.saveTest')}
              </button>
              <button
                type="button"
                onClick={onDisconnect}
                className="rounded border border-neutral-700 px-4 py-2 text-sm text-neutral-300 hover:bg-neutral-900"
              >
                {t('connection.disconnectClear')}
              </button>
            </div>

            <p className="mt-3 text-xs leading-relaxed text-neutral-500">
              {t('connection.helpA')}{' '}
              <code className="text-neutral-300">opencode serve --port 4096</code> {t('connection.helpB')}
              <code className="text-neutral-300">opencode service status</code> {t('connection.helpC')}{' '}
              <code className="text-neutral-300">--cors</code> {t('connection.helpD')}
            </p>
          </section>

          <section>
            <h3 className={sectionTitle}>{t('settings.claudeConnection')}</h3>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block sm:col-span-2">
                <span className="mb-1 block text-xs text-neutral-400">{t('settings.claudeBaseUrl')}</span>
                <input
                  data-testid="settings-claude-base-url"
                  className={inputClass}
                  value={claudeUrlDraft}
                  onChange={(e) => {
                    setClaudeUrlDraft(e.target.value);
                    setClaudeTest({ state: 'idle' });
                  }}
                  onBlur={commitClaudeDraft}
                  placeholder="http://127.0.0.1:8787"
                  spellCheck={false}
                />
              </label>
              <label className="block sm:col-span-2">
                <span className="mb-1 block text-xs text-neutral-400">
                  {t('settings.claudeToken')} <span className="text-neutral-600">{t('settings.claudeTokenHint')}</span>
                </span>
                <input
                  data-testid="settings-claude-token"
                  className={inputClass}
                  type="password"
                  autoComplete="off"
                  value={claudeTokenDraft}
                  onChange={(e) => {
                    setClaudeTokenDraft(e.target.value);
                    setClaudeTest({ state: 'idle' });
                  }}
                  onBlur={commitClaudeDraft}
                  placeholder="board_token.txt"
                  spellCheck={false}
                />
              </label>
            </div>
            <div className="mt-3">
              <ToggleRow
                label={t('settings.claudeEnable')}
                checked={claudeCfg.enabled}
                onChange={(next) => updateClaudeConfig({ enabled: next })}
                testId="settings-claude-enabled"
              />
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <button
                type="button"
                data-testid="settings-claude-test"
                disabled={claudeTest.state === 'testing'}
                onClick={() => void testClaudeDraft()}
                className="rounded border border-neutral-700 px-3 py-1.5 text-xs text-neutral-200 hover:bg-neutral-800 disabled:opacity-50"
              >
                {claudeTest.state === 'testing'
                  ? t('settings.claudeTesting')
                  : t('settings.claudeSaveTest')}
              </button>
              {claudeTest.state === 'ok' && (
                <span role="status" className="text-xs text-emerald-400">
                  {t('settings.claudeOk')}
                </span>
              )}
              {claudeTest.state === 'error' && (
                <span role="alert" className="text-xs text-red-400">
                  {t('settings.claudeFailed')}
                  {claudeTest.message ? `: ${claudeTest.message}` : ''}
                </span>
              )}
            </div>
            <p className="mt-3 text-xs leading-relaxed text-neutral-500">{t('settings.claudeHelp')}</p>
          </section>

          <section>
            <h3 className={sectionTitle}>{t('settings.appearance')}</h3>
            <div className="space-y-4">
              <div>
                <div className="mb-2 flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="text-xs text-neutral-400">{t('settings.theme')}</span>
                  <span className="text-[11px] text-neutral-500">{t('settings.themeHint')}</span>
                </div>
                <div className="space-y-3">
                  <div>
                    <p className="mb-1.5 text-[11px] font-medium tracking-wide text-neutral-500">
                      {t('settings.darkThemes')}
                    </p>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                      {darkThemes.map(themeCard)}
                    </div>
                  </div>
                  <div>
                    <p className="mb-1.5 text-[11px] font-medium tracking-wide text-neutral-500">
                      {t('settings.lightThemes')}
                    </p>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                      {lightThemes.map(themeCard)}
                    </div>
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                <span className="w-14 shrink-0 text-xs text-neutral-400">{t('settings.language')}</span>
                <LanguageToggle />
              </div>
            </div>
          </section>

          <section>
            <h3 className={sectionTitle}>{t('settings.general')}</h3>
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-3">
                <span className="w-36 shrink-0 text-xs text-neutral-400">{t('settings.pageSize')}</span>
                <div className={segmentedGroup}>
                  {[25, 50, 100, 200].map((n) => (
                    <button
                      key={n}
                      type="button"
                      data-testid={`settings-pagesize-${n}`}
                      aria-pressed={prefs.messagePageSize === n}
                      onClick={() => updatePreferences({ messagePageSize: n })}
                      className={segmentedButton(prefs.messagePageSize === n)}
                    >
                      {n}
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <span className="w-36 shrink-0 text-xs text-neutral-400">{t('settings.columnWidth')}</span>
                <div className={segmentedGroup}>
                  {(
                    [
                      ['3xl', t('settings.colNarrow')],
                      ['4xl', t('settings.colStandard')],
                      ['5xl', t('settings.colWide')],
                      ['full', t('settings.colFull')],
                    ] as Array<[MessageColumnWidth, string]>
                  ).map(([value, label]) => (
                    <button
                      key={value}
                      type="button"
                      data-testid={`settings-col-${value}`}
                      aria-pressed={prefs.messageColumnWidth === value}
                      onClick={() => updatePreferences({ messageColumnWidth: value })}
                      className={segmentedButton(prefs.messageColumnWidth === value)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
              <ToggleRow
                label={t('settings.enterToSend')}
                checked={prefs.enterToSend}
                onChange={(next) => updatePreferences({ enterToSend: next })}
                testId="settings-pref-enter"
              />
              <ToggleRow
                label={t('settings.followStreaming')}
                checked={prefs.followStreaming}
                onChange={(next) => updatePreferences({ followStreaming: next })}
                testId="settings-pref-follow"
              />
              <ToggleRow
                label={t('settings.expandReasoning')}
                checked={prefs.expandReasoning}
                onChange={(next) => updatePreferences({ expandReasoning: next })}
                testId="settings-pref-reasoning"
              />
              <ToggleRow
                label={t('settings.notifyComplete')}
                checked={prefs.notifyOnComplete}
                onChange={(next) => handleNotifyToggle('notifyOnComplete', next)}
                testId="settings-pref-notify"
              />
              <ToggleRow
                label={t('settings.notifyPermission')}
                checked={prefs.notifyOnPermission}
                onChange={(next) => handleNotifyToggle('notifyOnPermission', next)}
                testId="settings-pref-notify-permission"
              />
              <ToggleRow
                label={t('settings.alertSound')}
                checked={prefs.alertSound}
                onChange={(next) => updatePreferences({ alertSound: next })}
                testId="settings-pref-alert-sound"
              />
              <ToggleRow
                label={t('settings.autoShowChangelog')}
                checked={prefs.autoShowChangelog}
                onChange={(next) => updatePreferences({ autoShowChangelog: next })}
                testId="settings-pref-auto-changelog"
              />
            </div>
          </section>

          {diagConfig && (
            <section>
              <details
                open={diagOpen}
                onToggle={(e) => {
                  const open = (e.currentTarget as HTMLDetailsElement).open;
                  setDiagOpen(open);
                  try {
                    localStorage.setItem('seven.settings.diagnostics.v1', open ? 'open' : 'closed');
                  } catch {
                    // storage unavailable — fold state just won't persist
                  }
                }}
              >
                <summary className={`${sectionTitle} cursor-pointer hover:text-neutral-100`}>
                  {t('settings.diagnostics')}
                </summary>
                {diagOpen && (
                  <div className="mt-3 space-y-4">
                    <ProjectsPanel config={diagConfig} />
                    <DirectoryProbe config={diagConfig} />
                  </div>
                )}
              </details>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
