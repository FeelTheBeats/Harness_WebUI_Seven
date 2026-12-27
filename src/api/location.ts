// The ONLY place that builds Location-scoped request params.
// Official contract (v2.6.7): Location-level endpoints (agent/model/provider/
// config/fs/vcs/permission-requests) take `location: {directory}` per request;
// Session-level endpoints resolve the location server-side by sessionID and
// must NOT send a directory. Every caller goes through here so the rule lives
// in exactly one file.

export interface LocationParam {
  location?: { directory: string };
}

/** Trim and strip a trailing slash (except the filesystem root itself). */
export function normalizeDirectory(directory: string): string {
  const trimmed = directory.trim();
  if (trimmed.length > 1 && trimmed.endsWith('/')) {
    return trimmed.replace(/\/+$/, '');
  }
  return trimmed;
}

/**
 * Build the `location` input for a Location-scoped client call.
 * Empty directory -> `{}` (server default location). Non-absolute paths are
 * rejected because the wire type is an absolute path.
 */
export function locationParam(directory: string | null | undefined): LocationParam {
  if (directory == null) return {};
  const normalized = normalizeDirectory(directory);
  if (!normalized) return {};
  if (!normalized.startsWith('/')) {
    throw new Error(`Directory must be an absolute path: ${normalized}`);
  }
  return { location: { directory: normalized } };
}
