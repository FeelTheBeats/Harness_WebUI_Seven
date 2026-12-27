// Server connection settings for the single official OpenCode server.
// Pure TypeScript only: no React and no @opencode/client dependency.

export interface ServerConfig {
  baseUrl: string;
  username: string;
  password: string;
}

// Default for standalone `opencode serve` (port 4096).
// Note: in service mode the port is dynamic — use the port reported by
// `opencode service status` instead of this default.
export const DEFAULT_SERVER_CONFIG: ServerConfig = {
  baseUrl: 'http://127.0.0.1:4096',
  username: 'opencode',
  password: '',
};

const SERVER_CONFIG_STORAGE_KEY = 'seven.server.v1';

/** localStorage when available; undefined in SSR / blocked-storage contexts. */
function getStorage(): Storage | undefined {
  try {
    return typeof globalThis.localStorage !== 'undefined'
      ? globalThis.localStorage
      : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Load the persisted config, merging stored fields over the defaults.
 * Missing or corrupt stored data (or unavailable storage) yields defaults.
 */
export function loadServerConfig(): ServerConfig {
  try {
    const raw = getStorage()?.getItem(SERVER_CONFIG_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SERVER_CONFIG };

    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ...DEFAULT_SERVER_CONFIG };
    }

    const stored = parsed as Record<string, unknown>;
    return {
      baseUrl:
        typeof stored.baseUrl === 'string'
          ? stored.baseUrl
          : DEFAULT_SERVER_CONFIG.baseUrl,
      username:
        typeof stored.username === 'string'
          ? stored.username
          : DEFAULT_SERVER_CONFIG.username,
      password:
        typeof stored.password === 'string'
          ? stored.password
          : DEFAULT_SERVER_CONFIG.password,
    };
  } catch {
    return { ...DEFAULT_SERVER_CONFIG };
  }
}

/** Persist the config. No-ops silently when storage is unavailable. */
export function saveServerConfig(cfg: ServerConfig): void {
  try {
    getStorage()?.setItem(
      SERVER_CONFIG_STORAGE_KEY,
      JSON.stringify({
        baseUrl: cfg.baseUrl,
        username: cfg.username,
        password: cfg.password,
      }),
    );
  } catch {
    // Storage unavailable/full/blocked: persistence is best-effort.
  }
}

/** Remove the persisted config. No-ops silently when storage is unavailable. */
export function clearServerConfig(): void {
  try {
    getStorage()?.removeItem(SERVER_CONFIG_STORAGE_KEY);
  } catch {
    // Storage unavailable/blocked: nothing to clear.
  }
}

/** `Authorization` header value, or undefined when no password is set. */
export function basicAuthHeader(cfg: ServerConfig): string | undefined {
  if (!cfg.password) return undefined;
  return `Basic ${globalThis.btoa(`${cfg.username}:${cfg.password}`)}`;
}

/** Strip trailing '/' characters, but never reduce '/' (or '://') to ''. */
function stripTrailingSlashes(value: string): string {
  let result = value;
  while (
    result.length > 1 &&
    result.endsWith('/') &&
    !result.endsWith('://')
  ) {
    result = result.slice(0, -1);
  }
  return result;
}

/**
 * Normalize a user-entered base URL: trim whitespace and trailing slashes.
 * Absolute http/https URLs are returned as-is; root-relative paths are
 * resolved against the current origin when available; anything else is
 * returned unchanged for the caller to validate. Non-http(s) schemes
 * (e.g. ftp:, javascript:) throw a TypeError.
 */
export function normalizeBaseUrl(input: string): string {
  const trimmed = stripTrailingSlashes(input.trim());
  if (!trimmed) return trimmed;

  let url: URL | undefined;
  try {
    url = new URL(trimmed);
  } catch {
    url = undefined;
  }

  if (url) {
    if (url.protocol === 'http:' || url.protocol === 'https:') {
      return trimmed;
    }
    throw new TypeError(
      `Unsupported server URL scheme "${url.protocol}": baseUrl must use http or https`,
    );
  }

  if (trimmed.startsWith('/')) {
    const origin = globalThis.location?.origin;
    if (origin && origin !== 'null') {
      try {
        return stripTrailingSlashes(new URL(trimmed, origin).href);
      } catch {
        return trimmed;
      }
    }
  }

  return trimmed;
}

/** True when a base URL is present (non-empty after trimming). */
export function isServerConfigPresent(cfg: ServerConfig): boolean {
  return cfg.baseUrl.trim().length > 0;
}
