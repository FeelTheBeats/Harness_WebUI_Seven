// Server event subscription over the SDK's shared event stream.
// The promise layer has no auto-reconnect, so this module owns the retry
// loop: exponential backoff, a single onReconnect per re-established
// stream, and silent exit when the server config is swapped underneath
// us (client.ts aborts in-flight streams on invalidation — the caller
// resubscribes with the new config).

import type { OpenCodeEvent } from '@opencode/client/promise';

import type { ServerConfig } from '../lib/connection';
import { getClient } from './client';

export interface EventSubscription {
  close(): void;
  readonly closed: boolean;
}

export interface SubscribeHandlers {
  onEvent: (event: OpenCodeEvent) => void;
  /** Fired once when a stream is re-established after a drop (not the first connect). */
  onReconnect?: () => void;
  onStreamError?: (error: unknown) => void;
}

const INITIAL_DELAY_MS = 1_000;
const MAX_DELAY_MS = 15_000;
const STABLE_CONNECTION_MS = 5_000;
const RECONNECT_NOTIFY_THROTTLE_MS = 1_000;

/** True when the error signals a server-config change (see client.ts). */
function isConfigChangedError(error: unknown): boolean {
  if (/config changed/i.test(String(error ?? ''))) return true;
  let current: unknown = error;
  for (let depth = 0; depth < 5; depth += 1) {
    if (current instanceof Error && /config changed/i.test(current.message)) return true;
    if (current === null || typeof current !== 'object' || !('cause' in current)) break;
    current = (current as { cause?: unknown }).cause;
  }
  return false;
}

export function subscribeServerEvents(
  cfg: ServerConfig,
  handlers: SubscribeHandlers,
): EventSubscription {
  const controller = new AbortController();
  let closed = false;
  let everConnected = false;
  let delayMs = INITIAL_DELAY_MS;
  let connectedAt = 0;
  let lastReconnectAt = 0;

  /** Wait out the backoff, waking early if close() aborts the controller. */
  function sleep(ms: number): Promise<void> {
    return new Promise((resolve) => {
      if (controller.signal.aborted) {
        resolve();
        return;
      }
      const timer = setTimeout(() => {
        controller.signal.removeEventListener('abort', onAbort);
        resolve();
      }, ms);
      const onAbort = (): void => {
        clearTimeout(timer);
        resolve();
      };
      controller.signal.addEventListener('abort', onAbort, { once: true });
    });
  }

  async function backoff(hadEvent: boolean): Promise<void> {
    const stable =
      hadEvent && connectedAt > 0 && Date.now() - connectedAt >= STABLE_CONNECTION_MS;
    connectedAt = 0;
    if (stable) delayMs = INITIAL_DELAY_MS;
    const jitter = 0.8 + Math.random() * 0.4;
    await sleep(Math.round(delayMs * jitter));
    delayMs = Math.min(delayMs * 2, MAX_DELAY_MS);
  }

  async function run(): Promise<void> {
    while (!closed) {
      let hadEvent = false;
      try {
        const stream = getClient(cfg).event.subscribe({ signal: controller.signal });
        let firstOfThisStream = true;
        for await (const event of stream) {
          if (closed) break;
          hadEvent = true;
          if (firstOfThisStream) {
            firstOfThisStream = false;
            connectedAt = Date.now();
            const now = Date.now();
            if (everConnected && now - lastReconnectAt >= RECONNECT_NOTIFY_THROTTLE_MS) {
              lastReconnectAt = now;
              try {
                handlers.onReconnect?.();
              } catch {
                // Swallow: a faulty reconnect callback must not kill the stream.
              }
            }
            everConnected = true;
          }
          try {
            handlers.onEvent(event);
          } catch {
            // Swallow silently: a faulty onEvent handler must not kill the stream.
          }
        }
        if (closed || controller.signal.aborted) break;
        // Stream ended cleanly — treat as a drop: back off, then reconnect.
        await backoff(hadEvent);
      } catch (error) {
        if (closed || controller.signal.aborted) break;
        // Config changed: caller resubscribes with the new config.
        if (isConfigChangedError(error)) break;
        try {
          handlers.onStreamError?.(error);
        } catch {
          // Swallow: a faulty error callback must not kill the retry loop.
        }
        await backoff(hadEvent);
      }
    }
  }

  void run()
    .catch(() => {
      // No unhandled rejection escapes the subscription loop.
    })
    .finally(() => {
      closed = true;
    });

  return {
    get closed(): boolean {
      return closed;
    },
    close(): void {
      if (closed) return;
      closed = true;
      controller.abort();
    },
  };
}

/** The session an event belongs to, if it carries one. */
export function sessionIdOfEvent(event: OpenCodeEvent): string | undefined {
  const sessionID = (event as { data?: { sessionID?: unknown } }).data?.sessionID;
  return typeof sessionID === 'string' ? sessionID : undefined;
}

export function eventTypeOf(event: OpenCodeEvent): string {
  return event.type;
}
