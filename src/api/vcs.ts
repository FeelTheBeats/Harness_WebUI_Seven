// Git/VCS read operations (Phase 6). All Location-scoped; outputs are
// envelopes ({location, data}) so we unwrap `.data` at this boundary.

import type { FileDiffInfo } from '@opencode/client/promise';

import type { ServerConfig } from '../lib/connection';
import { getClient } from './client';
import { locationParam } from './location';

export interface VcsStatusEntry {
  file: string;
  additions: number;
  deletions: number;
  status: 'added' | 'deleted' | 'modified';
}

/** Working-tree status for a directory. */
export async function getVcsStatus(
  cfg: ServerConfig,
  directory: string,
): Promise<VcsStatusEntry[]> {
  const output = await getClient(cfg).vcs.status(locationParam(directory));
  return output.data;
}

/** Current branch name for a directory, or null when unavailable/detached. */
export async function getVcsBranch(
  cfg: ServerConfig,
  directory: string,
): Promise<string | null> {
  const output = await getClient(cfg).vcs.branch.list(locationParam(directory));
  // branch.list returns matching branch names; the checked-out branch is not
  // distinguished in the envelope, so this is a best-effort label only.
  return output.data[0] ?? null;
}

/** Working-tree diff (patch text per file) for a directory. */
export async function getVcsWorkingDiff(
  cfg: ServerConfig,
  directory: string,
): Promise<FileDiffInfo[]> {
  const output = await getClient(cfg).vcs.diff({
    ...locationParam(directory),
    mode: 'working',
    context: 3,
    untracked: 'files',
  });
  return output.data;
}
