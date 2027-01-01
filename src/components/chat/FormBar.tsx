// Per-pane pending-form bar: renders agent-initiated forms (notably the
// `question` tool, which blocks until answered) and replies/cancels them.
// Without this the tool call runs forever and the session looks stuck.

import { useState } from 'react';
import type { FormInfo, FormField } from '@opencode/client/promise';

import type { FormAnswerInput } from '../../api/forms';
import { useLanguage } from '../../lib/LanguageContext';

interface FormBarProps {
  pending: FormInfo[];
  onReply: (formID: string, answer: FormAnswerInput) => void | Promise<void>;
  onCancel: (formID: string) => void | Promise<void>;
}

type AnswerValue = string | number | boolean | string[];

function isQuestionForm(form: FormInfo): boolean {
  return form.metadata?.kind === 'question';
}

function fieldRequired(field: FormField, question: boolean): boolean {
  if (field.type === 'external') return false;
  return field.required ?? question;
}

function whenMatches(field: FormField, answers: Record<string, AnswerValue>): boolean {
  if (!('when' in field) || !field.when) return true;
  return field.when.every((cond) => {
    const actual = answers[cond.key];
    const matches =
      Array.isArray(actual)
        ? actual.some((v) => String(v) === String(cond.value))
        : String(actual ?? '') === String(cond.value);
    return cond.op === 'eq' ? matches : !matches;
  });
}

function fieldAnswered(field: FormField, value: AnswerValue | undefined): boolean {
  if (value === undefined) return false;
  if (typeof value === 'string') {
    const min = field.type === 'string' ? (field.minLength ?? 1) : 1;
    return value.trim().length >= min;
  }
  if (Array.isArray(value)) {
    const min = field.type === 'multiselect' ? (field.minItems ?? 1) : 1;
    return value.length >= min;
  }
  return true;
}

function FormCard({
  form,
  onReply,
  onCancel,
}: {
  form: FormInfo;
  onReply: (formID: string, answer: FormAnswerInput) => void | Promise<void>;
  onCancel: (formID: string) => void | Promise<void>;
}) {
  const { t } = useLanguage();
  const question = isQuestionForm(form);
  const [answers, setAnswers] = useState<Record<string, AnswerValue>>(() => {
    const initial: Record<string, AnswerValue> = {};
    for (const field of form.fields) {
      if ('default' in field && field.default !== undefined) {
        initial[field.key] = field.default as AnswerValue;
      }
    }
    return initial;
  });
  // Custom free-text per field (string options with custom=true, and
  // multiselect custom entries). Non-empty custom text wins over the
  // picked option for single-value string fields.
  const [customText, setCustomText] = useState<Record<string, string>>({});
  const [busyAction, setBusyAction] = useState<'reply' | 'cancel' | null>(null);

  const effective = (field: FormField): AnswerValue | undefined => {
    if (field.key in customText && customText[field.key]?.trim()) {
      if (field.type === 'multiselect') return answers[field.key];
      return customText[field.key];
    }
    return answers[field.key];
  };

  const visibleFields = form.fields.filter(
    (field) => field.type !== 'external' && !('hidden' in field && field.hidden) && whenMatches(field, answers),
  );
  const allAnswered = visibleFields.every(
    (field) => !fieldRequired(field, question) || fieldAnswered(field, effective(field)),
  );

  function setAnswer(key: string, value: AnswerValue): void {
    setAnswers((prev) => ({ ...prev, [key]: value }));
  }

  function setCustom(key: string, value: string): void {
    setCustomText((prev) => ({ ...prev, [key]: value }));
  }

  async function submit(): Promise<void> {
    if (busyAction || !allAnswered) return;
    const answer: FormAnswerInput = {};
    for (const field of visibleFields) {
      const value = effective(field);
      if (value !== undefined) answer[field.key] = value;
    }
    setBusyAction('reply');
    try {
      await Promise.resolve(onReply(form.id, answer));
    } catch {
      // Caller surfaces the error banner alongside the pane.
    } finally {
      setBusyAction(null);
    }
  }

  async function cancel(): Promise<void> {
    if (busyAction) return;
    setBusyAction('cancel');
    try {
      await Promise.resolve(onCancel(form.id));
    } catch {
      // Caller surfaces the error banner alongside the pane.
    } finally {
      setBusyAction(null);
    }
  }

  const optionButtonClass = (selected: boolean) =>
    `w-full rounded border px-2.5 py-1.5 text-left text-xs transition-colors ${
      selected
        ? 'border-emerald-600 bg-emerald-950/50 text-emerald-200'
        : 'border-neutral-700 bg-neutral-900/70 text-neutral-300 hover:border-neutral-500 hover:text-neutral-100'
    }`;

  function renderField(field: FormField) {
    const value = answers[field.key];
    if (field.type === 'external') {
      return (
        <a
          key={field.key}
          href={field.url}
          target="_blank"
          rel="noreferrer"
          className="block text-xs text-sky-300 underline underline-offset-2 hover:text-sky-200"
        >
          {field.title ?? field.url}
        </a>
      );
    }
    const required = fieldRequired(field, question);
    const answered = !required || fieldAnswered(field, effective(field));
    return (
      <div key={field.key} className="space-y-1.5">
        <p className="text-xs font-medium text-neutral-200">
          {field.title ?? field.key}
          {required && <span className="ml-1 text-red-400">*</span>}
        </p>
        {field.description && <p className="text-[11px] leading-snug text-neutral-400">{field.description}</p>}
        {field.type === 'string' && field.options && (
          <div className={`space-y-1 ${field.options.length > 4 ? 'max-h-44 overflow-y-auto pe-1' : ''}`}>
            {field.options.map((option) => (
              <button
                key={option.value}
                type="button"
                data-testid="form-option"
                onClick={() => {
                  setAnswer(field.key, option.value);
                  setCustom(field.key, '');
                }}
                className={optionButtonClass(value === option.value && !customText[field.key]?.trim())}
              >
                <span className="font-medium">{option.label}</span>
                {option.description && (
                  <span className="mt-0.5 block text-[11px] font-normal text-neutral-400">{option.description}</span>
                )}
              </button>
            ))}
          </div>
        )}
        {field.type === 'multiselect' && (
          <div className={`space-y-1 ${field.options.length > 4 ? 'max-h-44 overflow-y-auto pe-1' : ''}`}>
            {field.options.map((option) => {
              const selected = Array.isArray(value) && value.includes(option.value);
              return (
                <button
                  key={option.value}
                  type="button"
                  data-testid="form-option"
                  onClick={() => {
                    const current = Array.isArray(value) ? value : [];
                    setAnswer(
                      field.key,
                      selected ? current.filter((v) => v !== option.value) : [...current, option.value],
                    );
                  }}
                  className={optionButtonClass(selected)}
                >
                  <span className="font-medium">{selected ? '✓ ' : ''}{option.label}</span>
                  {option.description && (
                    <span className="mt-0.5 block text-[11px] font-normal text-neutral-400">{option.description}</span>
                  )}
                </button>
              );
            })}
          </div>
        )}
        {(field.type === 'number' || field.type === 'integer') && (
          <input
            type="number"
            value={value === undefined ? '' : String(value)}
            onChange={(e) =>
              setAnswer(field.key, e.target.value === '' ? '' : Number(e.target.value))
            }
            className="w-full rounded border border-neutral-700 bg-neutral-900/80 px-2.5 py-1.5 text-xs text-neutral-100 focus:border-emerald-600 focus:outline-none"
          />
        )}
        {field.type === 'string' && (!field.options || field.custom) && (
          <input
            type="text"
            value={
              field.options
                ? (customText[field.key] ?? '')
                : value === undefined
                  ? ''
                  : String(value)
            }
            placeholder={
              field.placeholder ??
              (field.custom ? t('form.customPlaceholder') : undefined)
            }
            onChange={(e) => {
              if (field.options) setCustom(field.key, e.target.value);
              else setAnswer(field.key, e.target.value);
            }}
            className="w-full rounded border border-neutral-700 bg-neutral-900/80 px-2.5 py-1.5 text-xs text-neutral-100 focus:border-emerald-600 focus:outline-none"
          />
        )}
        {field.type === 'multiselect' && field.custom && (
          <div className="flex gap-1.5">
            <input
              type="text"
              value={customText[field.key] ?? ''}
              placeholder={t('form.customPlaceholder')}
              onChange={(e) => setCustom(field.key, e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== 'Enter') return;
                e.preventDefault();
                const text = (customText[field.key] ?? '').trim();
                if (!text) return;
                const current = Array.isArray(value) ? value : [];
                if (!current.includes(text)) setAnswer(field.key, [...current, text]);
                setCustom(field.key, '');
              }}
              className="min-w-0 flex-1 rounded border border-neutral-700 bg-neutral-900/80 px-2.5 py-1.5 text-xs text-neutral-100 focus:border-emerald-600 focus:outline-none"
            />
            <button
              type="button"
              onClick={() => {
                const text = (customText[field.key] ?? '').trim();
                if (!text) return;
                const current = Array.isArray(value) ? value : [];
                if (!current.includes(text)) setAnswer(field.key, [...current, text]);
                setCustom(field.key, '');
              }}
              className="shrink-0 rounded border border-neutral-700 px-2 py-1.5 text-xs text-neutral-300 hover:bg-neutral-800"
            >
              {t('form.addCustom')}
            </button>
          </div>
        )}
        {field.type === 'boolean' && (
          <input
            type="checkbox"
            checked={value === true}
            onChange={(e) => setAnswer(field.key, e.target.checked)}
            className="h-4 w-4 accent-emerald-500"
          />
        )}
        {!answered && (
          <p className="text-[11px] text-red-400">{t('form.requiredHint')}</p>
        )}
      </div>
    );
  }

  return (
    <div
      data-testid="form-bar"
      className="rounded border border-amber-800 bg-amber-950/30 px-3 py-2"
    >
      <p className="mb-2 text-xs font-medium text-amber-200">{form.title}</p>
      <div className="space-y-3">
        {form.fields.filter((f) => !('hidden' in f && f.hidden)).map((field) =>
          whenMatches(field, answers) ? renderField(field) : null,
        )}
      </div>
      <div className="sticky bottom-0 -mx-3 mt-3 flex flex-wrap gap-2 border-t border-amber-900/70 bg-amber-950/95 px-3 py-2">
        <button
          type="button"
          data-testid="form-submit"
          disabled={!allAnswered || busyAction !== null}
          onClick={() => void submit()}
          className="rounded bg-amber-500 px-3 py-1 text-xs font-medium text-black hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-40"
        >
          {busyAction === 'reply' ? t('common.loading') : t('form.submit')}
        </button>
        <button
          type="button"
          data-testid="form-cancel"
          disabled={busyAction !== null}
          onClick={() => void cancel()}
          className="rounded border border-red-800 px-3 py-1 text-xs font-medium text-red-300 hover:bg-red-950 disabled:cursor-not-allowed disabled:opacity-40"
        >
          {busyAction === 'cancel' ? t('common.loading') : t('form.cancel')}
        </button>
      </div>
    </div>
  );
}

export function FormBar({ pending, onReply, onCancel }: FormBarProps) {
  if (pending.length === 0) return null;
  return (
    <div data-testid="form-scroll" className="max-h-[60vh] space-y-2 overflow-y-auto px-4 py-2">
      {pending.map((form) => (
        <FormCard key={form.id} form={form} onReply={onReply} onCancel={onCancel} />
      ))}
    </div>
  );
}
