// Composer catalog of slash skills and commands for both backends.

import type { ClaudeBoardConfig } from '../lib/claudeConfig';
import type { ServerConfig } from '../lib/connection';
import { listClaudeSkills } from './claudeBoard';
import { getClient } from './client';
import { locationParam, type LocationParam } from './location';

export interface ComposerCatalogItem {
  name: string;
  description?: string;
  kind: 'skill' | 'command';
}

export async function listOpenCodeComposerCatalog(
  cfg: ServerConfig,
  directory: string,
): Promise<ComposerCatalogItem[]> {
  const client = getClient(cfg);
  let param: LocationParam;
  try {
    param = locationParam(directory);
  } catch {
    param = {};
  }
  const [skills, commands] = await Promise.allSettled([
    client.skill.list(param),
    client.command.list(param),
  ]);
  const byName = new Map<string, ComposerCatalogItem>();
  if (skills.status === 'fulfilled') {
    for (const skill of skills.value.data ?? []) {
      if (!skill.name) continue;
      byName.set(skill.name, {
        name: skill.name,
        description: skill.description,
        kind: 'skill',
      });
    }
  }
  if (commands.status === 'fulfilled') {
    for (const command of commands.value.data ?? []) {
      if (!command.name || byName.has(command.name)) continue;
      byName.set(command.name, {
        name: command.name,
        description: command.description,
        kind: 'command',
      });
    }
  }
  return [...byName.values()].sort((a, b) => a.name.localeCompare(b.name));
}

export async function listClaudeComposerCatalog(
  claudeCfg: ClaudeBoardConfig,
  cwd: string,
): Promise<ComposerCatalogItem[]> {
  const skills = await listClaudeSkills(claudeCfg, cwd);
  const byName = new Map<string, ComposerCatalogItem>();
  for (const skill of skills) {
    if (!skill.name) continue;
    byName.set(skill.name, {
      name: skill.name,
      description: skill.description,
      kind: 'skill',
    });
  }
  return [...byName.values()].sort((a, b) => a.name.localeCompare(b.name));
}
