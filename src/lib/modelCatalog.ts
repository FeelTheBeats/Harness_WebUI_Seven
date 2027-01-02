// Shared model-catalog helpers for the model pickers.

import type { ModelInfo } from '@opencode/client/promise';

/**
 * Providers hidden from model selectors: the Volcano Engine (Agent Plan)
 * subscription catalog is noise next to the regular providers.
 */
const HIDDEN_MODEL_PROVIDER_IDS = new Set(['agent-plan']);

export function isModelProviderHidden(providerID: string): boolean {
  return HIDDEN_MODEL_PROVIDER_IDS.has(providerID);
}

/** Models the pickers may offer (excludes hidden subscription providers). */
export function selectableModels(models: ModelInfo[]): ModelInfo[] {
  return models.filter((model) => !isModelProviderHidden(model.providerID));
}

export function modelKeyOf(model: { providerID: string; modelID: string }): string {
  return `${model.providerID}/${model.modelID}`;
}
