// Shortcuts reference modal: opened from the header button beside the
// changelog. Bilingual — follows the dashboard language switch, same as
// the Changelog dialog.
import { useEffect } from 'react';

import { useLanguage } from '../lib/LanguageContext';
import type { Language } from '../lib/i18n';

interface ShortcutItem {
  keys: string[];
  en: string;
  cn: string;
}

interface ShortcutSection {
  title: { en: string; cn: string };
  items: ShortcutItem[];
}

const SECTIONS: ShortcutSection[] = [
  {
    title: { en: 'Global (anywhere)', cn: '全局（任何焦点下）' },
    items: [
      { keys: ['?'], en: 'Open this shortcuts reference (outside any input)', cn: '打开快捷键参考（在任意输入框外按）' },
      { keys: ['Alt+L'], en: 'Toggle dark / light theme', cn: '切换深/浅主题' },
      { keys: ['Alt+B'], en: 'Toggle geek mode / board mode', cn: '切换极客模式 / 看板模式' },
      { keys: ['Alt+T', 'Ctrl+`'], en: 'Focus the directory / terminal prompt', cn: '聚焦顶部目录/终端输入行' },
      { keys: ['Alt+N'], en: 'New-session dialog for the focused pane directory (choose title/agent/model, Enter to create)', cn: '为当前窗格目录打开新建会话窗口（选标题/智能体/模型，回车创建）' },
      { keys: ['Alt+↓', 'Alt+↑'], en: 'Cycle Live sessions (sidebar) in the focused pane', cn: '在侧栏「存活中」会话间循环切换（当前窗格）' },
      { keys: ['Alt+I', 'Alt+P', 'Ctrl+Enter'], en: 'Focus the message composer (Alt+↑/↓ switching lands there automatically; Ctrl+Enter works outside inputs)', cn: '聚焦消息输入框（Alt+↑/↓ 切换后自动落入；Ctrl+Enter 仅在输入框外有效）' },
    ],
  },
  {
    title: { en: 'Message composer', cn: '消息输入框' },
    items: [
      { keys: ['Enter'], en: 'Send (Shift+Enter for a new line; Ctrl/⌘+Enter when “Enter sends” is off)', cn: '发送（Shift+Enter 换行；在设置里关掉「回车发送」后用 Ctrl/⌘+Enter 发送）' },
      { keys: ['Ctrl/⌘+L'], en: 'Jump focus to the directory bar', cn: '跳焦到顶部目录栏' },
      { keys: ['Ctrl+V'], en: 'Paste files / images as attachments', cn: '粘贴文件/图片为附件' },
    ],
  },
  {
    title: { en: 'Directory / terminal prompt', cn: '顶部目录/终端输入行' },
    items: [
      { keys: ['↑', '↓'], en: 'Move the session highlight', cn: '移动会话列表高亮' },
      { keys: ['Enter'], en: 'Open the highlighted session, or run the command (cd/ls/pwd/open <n>/new/fav/note/clear/help)', cn: '打开高亮会话，或执行命令（cd/ls/pwd/open <n>/new/fav/note/clear/help）' },
      { keys: ['Ctrl/⌘+Enter'], en: 'Create a new session in this directory now', cn: '直接在此目录新建会话' },
      { keys: ['Tab'], en: 'Complete path / command', cn: '路径/命令补全' },
      { keys: ['Esc'], en: 'Clear the input and unfocus', cn: '清空输入并失焦' },
    ],
  },
  {
    title: { en: 'Session browser list', cn: '会话浏览器列表' },
    items: [
      { keys: ['↑', '↓'], en: 'Move highlight', cn: '移动高亮' },
      { keys: ['Enter'], en: 'Open the highlighted session', cn: '打开高亮会话' },
      { keys: ['→', 'PageDown'], en: 'Next page', cn: '下一页' },
      { keys: ['←', 'PageUp'], en: 'Previous page', cn: '上一页' },
      { keys: ['Esc'], en: 'Back to the directory input', cn: '回到目录输入行' },
    ],
  },
  {
    title: { en: 'Dialogs & editing', cn: '弹窗与编辑状态' },
    items: [
      { keys: ['Esc'], en: 'Close Settings / Changelog / this dialog', cn: '关闭设置 / 更新日志 / 本弹窗' },
      { keys: ['Enter'], en: 'Save a note being edited', cn: '保存正在编辑的备注' },
      { keys: ['Esc'], en: 'Cancel note editing', cn: '取消备注编辑' },
    ],
  },
];

function Kbd({ children }: { children: string }) {
  return (
    <kbd className="inline-block rounded border border-neutral-600 bg-neutral-800 px-1.5 py-0.5 font-mono text-[11px] text-neutral-200 shadow-sm">
      {children}
    </kbd>
  );
}

export function ShortcutsDialog({ onClose }: { onClose: () => void }) {
  const { t, language } = useLanguage();
  const lang: Language = language;

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <div
      data-testid="shortcuts-dialog"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t('app.shortcuts')}
        className="flex max-h-[86vh] w-[min(640px,92vw)] flex-col overflow-hidden rounded-2xl border border-neutral-700 bg-neutral-950 shadow-2xl"
      >
        <div className="flex items-center gap-2 border-b border-neutral-700 px-4 py-3">
          <h2 className="text-sm font-semibold text-neutral-100">{t('app.shortcuts')}</h2>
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

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-4">
          {SECTIONS.map((section) => (
            <section key={section.title.en}>
              <h3 className="mb-2 text-xs font-semibold tracking-wide text-neutral-400">
                {lang === 'cn' ? section.title.cn : section.title.en}
              </h3>
              <ul className="space-y-2">
                {section.items.map((item) => (
                  <li key={`${item.keys.join('+')}-${item.en}`} className="flex items-baseline gap-3 text-xs leading-relaxed">
                    <span className="flex w-36 shrink-0 flex-wrap gap-1">
                      {item.keys.map((key) => (
                        <Kbd key={key}>{key}</Kbd>
                      ))}
                    </span>
                    <span className="text-neutral-300">{lang === 'cn' ? item.cn : item.en}</span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
          <p className="text-[11px] text-neutral-500">
            {lang === 'cn'
              ? '暂无快捷键：切换语言、创建分屏、打断生成。'
              : 'No shortcuts yet for: switching language, creating a split, interrupting generation.'}
          </p>
        </div>
      </div>
    </div>
  );
}
