// Filesystem directory listing (Location-scoped).
// Verified wire shape (SDK v2.6.7, packages/client/src/promise/generated/):
// `client.file.list(input?: FileListInput) => Promise<FileListOutput>` —
// namespace is `file`, not `fs`. FileListInput is
// `{ location?: {directory?}, path? }`; omitting `path` defaults to the
// location directory (protocol groups/fs.ts; server cores/filesystem.ts
// `input.path ?? "."`). The generated client does NOT unwrap the envelope
// (no `.then(value => value.data)`), so it returns
// `FileListOutput = { location, data }` and we unwrap `.data` here.
// Each entry is `FileSystemEntry = { path: RelativePath, type: "file" |
// "directory" }`: `path` is relative to `location.directory` (not absolute),
// and directories carry a trailing separator — since location == the listed
// directory, stripping that separator / taking the last segment yields the
// child name only.

import type { ServerConfig } from '../lib/connection';
import { getClient } from './client';
import { locationParam } from './location';

export interface DirectoryEntry {
  name: string;
  isDirectory: boolean;
}

/** Child name from a location-relative entry path. */
function entryName(relativePath: string): string {
  const trimmed = relativePath.replace(/[/\\]+$/, '');
  const sepIndex = Math.max(trimmed.lastIndexOf('/'), trimmed.lastIndexOf('\\'));
  return sepIndex >= 0 ? trimmed.slice(sepIndex + 1) : trimmed;
}

/**
 * Direct children of `directory`, sorted directories-first then by name
 * (case-insensitive). `name` is the entry's base name only.
 */
export async function listDirectoryEntries(
  cfg: ServerConfig,
  directory: string,
): Promise<DirectoryEntry[]> {
  const output = await getClient(cfg).file.list(locationParam(directory));
  return output.data
    .map((entry) => ({
      name: entryName(entry.path),
      isDirectory: entry.type === 'directory',
    }))
    .sort((a, b) => {
      if (a.isDirectory !== b.isDirectory) return a.isDirectory ? -1 : 1;
      const byName = a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
      return byName !== 0 ? byName : a.name.localeCompare(b.name);
    });
}

/** Names of the subdirectories of `directory` (same ordering as above). */
export async function listSubdirectoryNames(
  cfg: ServerConfig,
  directory: string,
): Promise<string[]> {
  const entries = await listDirectoryEntries(cfg, directory);
  return entries.filter((entry) => entry.isDirectory).map((entry) => entry.name);
}
