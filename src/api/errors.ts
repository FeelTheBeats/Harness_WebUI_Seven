// Error normalization: turn SDK/transport errors into display-ready shapes
// with an actionable hint. Pure functions — no React, no client dependency.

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
  return 'Unknown error';
}

export function describeError(err: unknown): DisplayError {
  const status = extractStatus(err);
  const message = extractMessage(err);

  if (status === 401 || /401|unauthorized|authentication required/i.test(message)) {
    return {
      title: 'Authentication failed (401)',
      hint: 'Fill in the server password (start the server with OPENCODE_PASSWORD, or use `opencode service get password`).',
      status: 401,
    };
  }

  if (
    err instanceof TypeError ||
    /failed to fetch|networkerror|load failed/i.test(message)
  ) {
    return {
      title: 'Cannot reach the server',
      hint: 'Check the URL/port, then run `opencode service status` (service mode, dynamic port) or `opencode serve --port 4096`.',
      status,
    };
  }

  if (err instanceof DOMException && err.name === 'TimeoutError') {
    return {
      title: 'Request timed out (60s)',
      hint: 'The server did not respond in time. Check whether it is still running and retry.',
      status,
    };
  }

  if (err instanceof DOMException && err.name === 'AbortError') {
    return { title: 'Request aborted', status };
  }

  return { title: message || 'Request failed', status };
}
