// Error normalization: turn SDK/transport errors into display-ready shapes
// with an actionable hint. Templates follow the persisted UI language
// (see lib/i18n); server-provided messages pass through untouched.

import { translateStored } from '../lib/i18n';

export interface DisplayError {
  title: string;
  hint?: string;
  status?: number;
}

function candidateRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null
    ? (value as Record<string, unknown>)
    : null;
}

function extractStatus(err: unknown, depth = 0): number | undefined {
  if (depth > 6) return undefined;
  const record = candidateRecord(err);
  if (!record) return undefined;
  for (const key of ['status', 'statusCode', 'status_code']) {
    const value = record[key];
    if (typeof value === 'number' && Number.isFinite(value)) return value;
  }
  if ('cause' in record) return extractStatus(record.cause, depth + 1);
  return undefined;
}

function extractMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (typeof err === 'string') return err;
  const record = candidateRecord(err);
  if (record) {
    for (const key of ['message', 'error']) {
      if (typeof record[key] === 'string' && record[key]) return record[key] as string;
    }
  }
  return translateStored('error.unknown');
}

function walkCauseChain(err: unknown, visit: (value: unknown, depth: number) => boolean, depth = 0): boolean {
  if (depth > 6 || err === null || err === undefined) return false;
  if (visit(err, depth)) return true;
  const record = candidateRecord(err);
  if (!record) return false;
  if ('cause' in record && walkCauseChain(record.cause, visit, depth + 1)) return true;
  if (Array.isArray(record.errors)) {
    return record.errors.some((item) => walkCauseChain(item, visit, depth + 1));
  }
  return false;
}

function hasName(err: unknown, names: string[]): boolean {
  return walkCauseChain(err, (value) => {
    if (value instanceof DOMException) return names.includes(value.name);
    const record = candidateRecord(value);
    return !!record && typeof record.name === 'string' && names.includes(record.name);
  });
}

function hasTypeError(err: unknown): boolean {
  return walkCauseChain(err, (value) => value instanceof TypeError);
}

function statusFromMessage(message: string): number | undefined {
  const match = /(?:UnexpectedStatus|HTTP|status)[:\s]+(\d{3})\b/i.exec(message);
  return match ? Number(match[1]) : undefined;
}

export function describeError(err: unknown): DisplayError {
  const message = extractMessage(err);
  const status = extractStatus(err) ?? statusFromMessage(message);

  if (status === 401 || /401|unauthorized|authentication required/i.test(message)) {
    return {
      title: translateStored('error.authFailedTitle'),
      hint: translateStored('error.authHint'),
      status: 401,
    };
  }

  if (hasTypeError(err) || /failed to fetch|networkerror|load failed|fetch failed/i.test(message)) {
    return {
      title: translateStored('error.unreachableTitle'),
      hint: translateStored('error.unreachableHint'),
      status,
    };
  }

  if (hasName(err, ['TimeoutError']) || /timed out|timeout/i.test(message)) {
    return {
      title: translateStored('error.timeoutTitle'),
      hint: translateStored('error.timeoutHint'),
      status,
    };
  }

  if (hasName(err, ['AbortError']) || /aborted/i.test(message)) {
    return { title: translateStored('error.aborted'), status };
  }

  return { title: message || translateStored('error.requestFailed'), status };
}
