// Safe Markdown renderer for assistant/streaming messages:
// marked -> DOMPurify -> inert HTML string, plus lazily-rendered Mermaid
// diagrams (dynamic import, theme-reactive) and highlighted code blocks.

import { useEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import type { MouseEvent } from 'react';
import DOMPurify from 'dompurify';
import { Marked } from 'marked';
import type { Renderer, Tokens } from 'marked';
import hljs from 'highlight.js/lib/core';
import javascript from 'highlight.js/lib/languages/javascript';
import typescript from 'highlight.js/lib/languages/typescript';
import python from 'highlight.js/lib/languages/python';
import bash from 'highlight.js/lib/languages/bash';
import json from 'highlight.js/lib/languages/json';
import xml from 'highlight.js/lib/languages/xml';
import css from 'highlight.js/lib/languages/css';
import sql from 'highlight.js/lib/languages/sql';
import yaml from 'highlight.js/lib/languages/yaml';
import markdown from 'highlight.js/lib/languages/markdown';
import diff from 'highlight.js/lib/languages/diff';
import c from 'highlight.js/lib/languages/c';
import cpp from 'highlight.js/lib/languages/cpp';
import java from 'highlight.js/lib/languages/java';
import go from 'highlight.js/lib/languages/go';
import rust from 'highlight.js/lib/languages/rust';
import csharp from 'highlight.js/lib/languages/csharp';
import php from 'highlight.js/lib/languages/php';
import ruby from 'highlight.js/lib/languages/ruby';
import dockerfile from 'highlight.js/lib/languages/dockerfile';
import plaintext from 'highlight.js/lib/languages/plaintext';

import type { LanguageContextValue } from '../../lib/LanguageContext';
import { useLanguage } from '../../lib/LanguageContext';

import 'highlight.js/styles/github-dark.css';
import './markdown.css';

hljs.registerLanguage('javascript', javascript);
hljs.registerLanguage('typescript', typescript);
hljs.registerLanguage('python', python);
hljs.registerLanguage('bash', bash);
hljs.registerLanguage('json', json);
hljs.registerLanguage('xml', xml);
hljs.registerLanguage('css', css);
hljs.registerLanguage('sql', sql);
hljs.registerLanguage('yaml', yaml);
hljs.registerLanguage('markdown', markdown);
hljs.registerLanguage('diff', diff);
hljs.registerLanguage('c', c);
hljs.registerLanguage('cpp', cpp);
hljs.registerLanguage('java', java);
hljs.registerLanguage('go', go);
hljs.registerLanguage('rust', rust);
hljs.registerLanguage('csharp', csharp);
hljs.registerLanguage('php', php);
hljs.registerLanguage('ruby', ruby);
hljs.registerLanguage('dockerfile', dockerfile);
hljs.registerLanguage('plaintext', plaintext);

type Translate = LanguageContextValue['t'];
type DocTheme = 'dark' | 'light';

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function readDocTheme(): DocTheme {
  if (typeof document === 'undefined') return 'dark';
  return document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
}

let themeObserver: MutationObserver | null = null;
const themeListeners = new Set<() => void>();

function subscribeDocTheme(listener: () => void): () => void {
  themeListeners.add(listener);
  if (!themeObserver && typeof MutationObserver !== 'undefined' && typeof document !== 'undefined') {
    themeObserver = new MutationObserver(() => {
      for (const notify of themeListeners) notify();
    });
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme'],
    });
  }
  return () => {
    themeListeners.delete(listener);
    if (themeListeners.size === 0) {
      themeObserver?.disconnect();
      themeObserver = null;
    }
  };
}

function useDocTheme(): DocTheme {
  return useSyncExternalStore(subscribeDocTheme, readDocTheme, () => 'dark' as const);
}

function renderCodeBlock(code: string, info: string, t: Translate): string {
  const label = info || 'text';
  const langClass = info ? info.replace(/[^a-z0-9_+#.-]/g, '') : '';
  let highlighted: string;
  if (langClass && langClass !== 'text' && langClass !== 'plaintext' && hljs.getLanguage(langClass)) {
    try {
      highlighted = hljs.highlight(code, { language: langClass, ignoreIllegals: true }).value;
    } catch {
      highlighted = escapeHtml(code);
    }
  } else {
    highlighted = escapeHtml(code);
  }
  const cls = langClass ? `hljs language-${escapeHtml(langClass)}` : 'hljs';
  return (
    `<div class="md-codeblock">` +
    `<div class="md-code-header">` +
    `<span class="md-code-lang">${escapeHtml(label)}</span>` +
    `<button type="button" class="md-copy-btn">${escapeHtml(t('markdown.copyCode'))}</button>` +
    `</div>` +
    `<pre><code class="${cls}">${highlighted}</code></pre>` +
    `</div>`
  );
}

function renderMermaidPlaceholder(code: string, t: Translate): string {
  return (
    `<div class="md-mermaid">` +
    `<p class="md-mermaid-status">${escapeHtml(t('markdown.mermaidLoading'))}</p>` +
    `<div class="md-mermaid-output"></div>` +
    `<pre class="md-mermaid-source"><code>${escapeHtml(code)}</code></pre>` +
    `</div>`
  );
}

function renderToHtml(source: string, t: Translate): string {
  const marked = new Marked({
    gfm: true,
    breaks: true,
    silent: true,
    renderer: {
      code(this: Renderer, token: Tokens.Code): string {
        const info = (token.lang ?? '').trim().split(/\s+/)[0]?.toLowerCase() ?? '';
        if (info === 'mermaid') return renderMermaidPlaceholder(token.text, t);
        return renderCodeBlock(token.text, info, t);
      },
      link(this: Renderer, token: Tokens.Link): string {
        const href = escapeHtml(token.href);
        const title = token.title ? ` title="${escapeHtml(token.title)}"` : '';
        const body = this.parser.parseInline(token.tokens);
        return `<a href="${href}"${title} target="_blank" rel="noopener noreferrer">${body}</a>`;
      },
    },
  });

  let raw: string;
  try {
    const parsed = marked.parse(source, { async: false });
    raw = typeof parsed === 'string' ? parsed : '';
  } catch {
    raw = `<pre>${escapeHtml(source)}</pre>`;
  }

  return DOMPurify.sanitize(raw, {
    ADD_ATTR: ['target', 'rel'],
    FORBID_TAGS: ['style', 'iframe', 'object', 'embed', 'form', 'textarea', 'select'],
    FORBID_ATTR: ['style'],
  });
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch {
      return false;
    }
  }
}

// Mermaid is loaded lazily and shared across all Markdown instances. The
// promise is reset on failure so a later mount can retry.
type MermaidApi = typeof import('mermaid').default;
let mermaidPromise: Promise<MermaidApi> | null = null;
let mermaidQueue: Promise<unknown> = Promise.resolve();
let mermaidRenderSeq = 0;

function loadMermaid(): Promise<MermaidApi> {
  if (!mermaidPromise) {
    mermaidPromise = import('mermaid').then((mod) => mod.default);
    void mermaidPromise.catch(() => {
      mermaidPromise = null;
    });
  }
  return mermaidPromise;
}

function enqueueMermaid<T>(task: () => Promise<T>): Promise<T> {
  const run = mermaidQueue.then(task, task);
  mermaidQueue = run.catch(() => undefined);
  return run;
}

function markMermaidError(node: HTMLElement, message: string): void {
  node.classList.add('md-mermaid-error');
  const status = node.querySelector<HTMLElement>('.md-mermaid-status');
  if (status) status.textContent = message;
}

async function renderMermaidNode(
  node: HTMLElement,
  mermaid: MermaidApi,
  theme: DocTheme,
  errorText: string,
  isCancelled: () => boolean,
): Promise<void> {
  if (isCancelled()) return;
  const source = node.querySelector('.md-mermaid-source code')?.textContent ?? '';
  const output = node.querySelector<HTMLElement>('.md-mermaid-output');
  const status = node.querySelector<HTMLElement>('.md-mermaid-status');
  if (!output || !source.trim()) return;
  try {
    const result = await enqueueMermaid(async () => {
      mermaid.initialize({
        startOnLoad: false,
        securityLevel: 'strict',
        theme: theme === 'dark' ? 'dark' : 'default',
        fontFamily: 'Inter, ui-sans-serif, system-ui, sans-serif',
      });
      return mermaid.render(`md-mermaid-${++mermaidRenderSeq}`, source);
    });
    if (isCancelled() || !node.isConnected) return;
    output.innerHTML = result.svg;
    result.bindFunctions?.(output);
    node.classList.add('md-mermaid-rendered');
    status?.remove();
  } catch {
    if (isCancelled() || !node.isConnected) return;
    markMermaidError(node, errorText);
  }
}

export function Markdown({ text, className }: { text: string; className?: string }) {
  const { t } = useLanguage();
  const theme = useDocTheme();
  const containerRef = useRef<HTMLDivElement>(null);

  const html = useMemo(() => renderToHtml(text, t), [text, t]);

  useEffect(() => {
    const root = containerRef.current;
    if (!root) return;
    // Re-anchor to the pristine sanitized HTML for each pass so a theme
    // change re-renders every diagram and cleans up prior DOM mutations.
    root.innerHTML = html;
    const nodes = Array.from(root.querySelectorAll<HTMLElement>('.md-mermaid'));
    if (nodes.length === 0) return;

    let cancelled = false;
    const errorText = t('markdown.mermaidError');
    void (async () => {
      let mermaid: MermaidApi;
      try {
        mermaid = await loadMermaid();
      } catch {
        if (!cancelled) {
          for (const node of nodes) if (node.isConnected) markMermaidError(node, errorText);
        }
        return;
      }
      for (const node of nodes) {
        if (cancelled) return;
        await renderMermaidNode(node, mermaid, theme, errorText, () => cancelled);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [html, theme, t]);

  function handleClick(event: MouseEvent<HTMLDivElement>) {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const button = target.closest<HTMLButtonElement>('button.md-copy-btn');
    if (!button || !containerRef.current?.contains(button)) return;
    const block = button.closest('.md-codeblock');
    const code = block?.querySelector('pre code')?.textContent ?? '';
    if (!code) return;
    void copyText(code).then((ok) => {
      if (!ok) return;
      button.textContent = t('markdown.copied');
      window.setTimeout(() => {
        if (button.isConnected) button.textContent = t('markdown.copyCode');
      }, 1500);
    });
  }

  return (
    <div
      ref={containerRef}
      onClick={handleClick}
      className={className ? `md-body ${className}` : 'md-body'}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
