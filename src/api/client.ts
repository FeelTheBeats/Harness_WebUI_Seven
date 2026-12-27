// SDK factory: one cached @opencode/client per server config.
// Depends only on src/lib/connection.ts (config/auth) — no React here.

import { OpenCode } from '@opencode/client/promise';
import type { OpenCodeClient } from '@opencode/client/promise';

import {
  basicAuthHeader,
  normalizeBaseUrl,
  type ServerConfig,
} from '../lib/connection';

const REQUEST_TIMEOUT_MS = 60_000;
// Long-lived streams must not be killed by the request timeout.
const TIMEOUT_EXEMPT = ['/api/event', '/wait'];

let generation = 0;
let generationController = new AbortController();
let cached: { fingerprint: string; client: OpenCodeClient } | null = null;

export function configFingerprint(cfg: ServerConfig): string {
  // In-memory cache key only; a cheap non-crypto mix so we never need to
  // store the raw config string as a long-lived key.
  const raw = `${cfg.baseUrl}\n${cfg.username}\n${cfg.password}`;
  let hash = 5381;
  for (let i = 0; i < raw.length; i++) {
    hash = ((hash << 5) + hash + raw.charCodeAt(i)) >>> 0;
  }
  return `${raw.length}:${hash.toString(36)}`;
}

function combineSignals(
  signals: Array<AbortSignal | null | undefined>,
): AbortSignal | undefined {
  const present = signals.filter((s): s is AbortSignal => s != null);
  if (present.length === 0) return undefined;
  if (present.length === 1) return present[0];
  const anyFn = (
    AbortSignal as unknown as {
      any?: (signals: AbortSignal[]) => AbortSignal;
    }
  ).any;
  if (anyFn) return anyFn(present);
  const controller = new AbortController();
  for (const signal of present) {
    if (signal.aborted) controller.abort(signal.reason);
    else signal.addEventListener('abort', () => controller.abort(signal.reason), { once: true });
  }
  return controller.signal;
}

function isTimeoutExempt(input: RequestInfo | URL): boolean {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  return TIMEOUT_EXEMPT.some((fragment) => url.includes(fragment));
}

/** Fetch wrapper: per-generation abort + 60s header timeout (streams exempt). */
async function trackedFetch(
  input: RequestInfo | URL,
  init?: RequestInit,
): Promise<Response> {
  const timeoutSignal = isTimeoutExempt(input)
    ? undefined
    : AbortSignal.timeout(REQUEST_TIMEOUT_MS);
  const signal = combineSignals([generationController.signal, init?.signal, timeoutSignal]);
  return fetch(input, { ...init, signal });
}

/** Drop the cached client and abort everything in flight for the old config. */
export function invalidateClient(): void {
  generation += 1;
  generationController.abort(new Error('Server config changed'));
  generationController = new AbortController();
  cached = null;
}

export function currentGeneration(): number {
  return generation;
}

/** Create a fresh (uncached) client for a config. Prefer getClient(). */
export function createClient(cfg: ServerConfig): OpenCodeClient {
  const baseUrl = normalizeBaseUrl(cfg.baseUrl);
  const auth = basicAuthHeader(cfg);
  return OpenCode.make({
    baseUrl,
    headers: auth ? { Authorization: auth } : undefined,
    fetch: trackedFetch,
  });
}

/** Cached client for the current config; rebuilds when the config changes. */
export function getClient(cfg: ServerConfig): OpenCodeClient {
  const key = configFingerprint(cfg);
  if (!cached || cached.fingerprint !== key) {
    cached = { fingerprint: key, client: createClient(cfg) };
  }
  return cached.client;
}
