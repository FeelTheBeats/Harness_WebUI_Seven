// Error normalization: turn SDK/transport errors into display-ready shapes
// with an actionable hint. Templates follow the persisted UI language
// (see lib/i18n); server-provided messages pass through untouched.

import { translateStored } from '../lib/i18n';

export interface DisplayError {
  title: string;
  hint?: string;
  status?: number;
}

function extractStatus(err: unknown): number | undefined {
  if (typeof err !== 'object' || err === null) return undefined;
  const candidate = (err as { status?: unknown }).status;
  return typeof candidate === 'number' ? candidate : undefined;
}

function extractMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (typeof err === 'string') return err;
  return translateStored('error.unknown');
}

export function describeError(err: unknown): DisplayError {
  const status = extractStatus(err);
  const message = extractMessage(err);

  if (status === 401 || /401|unauthorized|authentication required/i.test(message)) {
    return {
      title: translateStored('error.authFailedTitle'),
      hint: translateStored('error.authHint'),
      status: 401,
    };
  }

  if (
    err instanceof TypeError ||
    /failed to fetch|networkerror|load failed/i.test(message)
  ) {
    return {
      title: translateStored('error.unreachableTitle'),
      hint: translateStored('error.unreachableHint'),
      status,
    };
  }

  if (err instanceof DOMException && err.name === 'TimeoutError') {
    return {
      title: translateStored('error.timeoutTitle'),
      hint: translateStored('error.timeoutHint'),
      status,
    };
  }

  if (err instanceof DOMException && err.name === 'AbortError') {
    return { title: translateStored('error.aborted'), status };
  }

  return { title: message || translateStored('error.requestFailed'), status };
}
