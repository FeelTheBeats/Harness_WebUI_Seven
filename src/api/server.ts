// Typed server operations for Phase 1. Every function takes the active
// ServerConfig explicitly (no hidden singleton state) so callers — React
// hooks now, tests/probes later — stay decoupled from storage and caching.

import type {
  AgentInfo,
  ModelInfo,
  Project,
  ProviderInfo,
  ServerInfo,
} from '@opencode/client/promise';

import type { ServerConfig } from '../lib/connection';
import { getClient } from './client';
import { locationParam } from './location';

/** GET /api/info — connectivity + auth probe. Returns unwrapped ServerInfo. */
export async function testConnection(cfg: ServerConfig): Promise<ServerInfo> {
  return getClient(cfg).server.info();
}

/** GET /api/project — unwrapped Project[]. */
export async function listProjects(cfg: ServerConfig): Promise<Project[]> {
  return getClient(cfg).project.list();
}

/**
 * Location-scoped catalogs. Returns are envelopes ({location, data}) in the
 * SDK, so we unwrap `.data` here — callers never see the envelope.
 * NOTE: a cold directory can legitimately return [] while its plugins load;
 * treat empty as "loading, retry shortly", not as an error.
 */
export async function listAgents(
  cfg: ServerConfig,
  directory: string,
): Promise<AgentInfo[]> {
  const output = await getClient(cfg).agent.list(locationParam(directory));
  return output.data;
}

export async function listModels(
  cfg: ServerConfig,
  directory: string,
): Promise<ModelInfo[]> {
  const output = await getClient(cfg).model.list(locationParam(directory));
  return output.data;
}

export async function listProviders(
  cfg: ServerConfig,
  directory: string,
): Promise<ProviderInfo[]> {
  const output = await getClient(cfg).provider.list(locationParam(directory));
  return output.data;
}
