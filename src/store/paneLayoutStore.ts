// Binary-split pane layout: a recursive PaneNode tree plus a singleton
// external store persisted to localStorage. Pure tree transforms are
// immutable (unchanged subtrees keep their references).

import { useSyncExternalStore } from 'react';

import { onStorageKey } from '../lib/storageSync';

export interface PaneLeaf {
  type: 'leaf';
  id: string;
  directory: string;
  sessionId: string | null;
}

export interface PaneSplit {
  type: 'split';
  id: string;
  direction: 'horizontal' | 'vertical';
  ratio: number;
  first: PaneNode;
  second: PaneNode;
}

export type PaneNode = PaneLeaf | PaneSplit;

/** Hard cap on simultaneous panes (3 columns × 2 rows at most). */
export const MAX_PANES = 6;

// Always a readable directory: fresh panes are upgraded to the local user's
// home (dev) or first project once known, but must never point at a host-
// specific nonexistent path on first launch.
const DEFAULT_DIRECTORY = '/';
// Panes persisted under old host-specific defaults sit at '/root' or
// '/root/Lab' unbound; migrate only those untouched leaves (bound sessions
// keep their directory).
const LEGACY_DEFAULT_DIRECTORIES = new Set(['/root', '/root/Lab']);
const STORAGE_KEY = 'seven.panes.v1';
const MIN_RATIO = 0.15;
const MAX_RATIO = 0.85;

let idCounter = 0;

function generateId(): string {
  try {
    const cryptoObj = globalThis.crypto;
    if (cryptoObj && typeof cryptoObj.randomUUID === 'function') {
      return cryptoObj.randomUUID();
    }
  } catch {
    // Fall through to the counter-based id below.
  }
  idCounter += 1;
  return `pane-${Date.now()}-${idCounter}`;
}

function clampRatio(ratio: number): number {
  return Math.min(MAX_RATIO, Math.max(MIN_RATIO, ratio));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

// --- Creation ---------------------------------------------------------------

export function createLeaf(
  directory: string,
  sessionId: string | null = null,
): PaneLeaf {
  return { type: 'leaf', id: generateId(), directory, sessionId };
}

export function createDefaultTree(directory: string): PaneNode {
  return createLeaf(directory);
}

// --- Queries ----------------------------------------------------------------

export function allLeaves(node: PaneNode): PaneLeaf[] {
  if (node.type === 'leaf') return [node];
  return [...allLeaves(node.first), ...allLeaves(node.second)];
}

export function findLeaf(node: PaneNode, paneId: string): PaneLeaf | null {
  if (node.type === 'leaf') return node.id === paneId ? node : null;
  return findLeaf(node.first, paneId) ?? findLeaf(node.second, paneId);
}

export function leafCount(node: PaneNode): number {
  if (node.type === 'leaf') return 1;
  return leafCount(node.first) + leafCount(node.second);
}

// --- Immutable updates ------------------------------------------------------

function updateLeaf(
  node: PaneNode,
  paneId: string,
  update: (leaf: PaneLeaf) => PaneLeaf,
): PaneNode {
  if (node.type === 'leaf') {
    return node.id === paneId ? update(node) : node;
  }
  const first = updateLeaf(node.first, paneId, update);
  const second = updateLeaf(node.second, paneId, update);
  if (first === node.first && second === node.second) return node;
  return { ...node, first, second };
}

function splitLeafRecursive(
  node: PaneNode,
  paneId: string,
  direction: PaneSplit['direction'],
  newDirectory: string,
): { node: PaneNode; newPaneId: string | null } {
  if (node.type === 'leaf') {
    if (node.id !== paneId) return { node, newPaneId: null };
    const newLeaf = createLeaf(newDirectory, null);
    const split: PaneSplit = {
      type: 'split',
      id: generateId(),
      direction,
      ratio: 0.5,
      first: node,
      second: newLeaf,
    };
    return { node: split, newPaneId: newLeaf.id };
  }
  const firstResult = splitLeafRecursive(
    node.first,
    paneId,
    direction,
    newDirectory,
  );
  if (firstResult.newPaneId !== null) {
    return { node: { ...node, first: firstResult.node }, newPaneId: firstResult.newPaneId };
  }
  const secondResult = splitLeafRecursive(
    node.second,
    paneId,
    direction,
    newDirectory,
  );
  if (secondResult.newPaneId !== null) {
    return {
      node: { ...node, second: secondResult.node },
      newPaneId: secondResult.newPaneId,
    };
  }
  return { node, newPaneId: null };
}

export function splitLeaf(
  node: PaneNode,
  paneId: string,
  direction: PaneSplit['direction'],
  newDirectory: string,
): { tree: PaneNode; newPaneId: string } {
  if (leafCount(node) >= MAX_PANES) return { tree: node, newPaneId: '' };
  const result = splitLeafRecursive(node, paneId, direction, newDirectory);
  if (result.newPaneId === null) return { tree: result.node, newPaneId: '' };
  return { tree: equalizePaneRatios(result.node), newPaneId: result.newPaneId };
}

/**
 * Rebalance every split ratio by subtree leaf counts so all panes get
 * equal area (3×2 grid etc.) instead of accumulating nested-split drift.
 */
export function equalizePaneRatios(node: PaneNode): PaneNode {
  if (node.type === 'leaf') return node;
  const firstCount = leafCount(node.first);
  const secondCount = leafCount(node.second);
  return {
    ...node,
    ratio: firstCount / (firstCount + secondCount),
    first: equalizePaneRatios(node.first),
    second: equalizePaneRatios(node.second),
  };
}

export function closeLeaf(node: PaneNode, paneId: string): PaneNode {
  if (node.type === 'leaf') {
    // Root / last leaf: the layout can never have zero panes.
    return node.id === paneId ? { ...node, sessionId: null } : node;
  }
  if (node.first.type === 'leaf' && node.first.id === paneId) {
    return node.second;
  }
  if (node.second.type === 'leaf' && node.second.id === paneId) {
    return node.first;
  }
  const first = closeLeaf(node.first, paneId);
  const second = closeLeaf(node.second, paneId);
  if (first === node.first && second === node.second) return node;
  return { ...node, first, second };
}

export function setLeafSession(
  node: PaneNode,
  paneId: string,
  sessionId: string | null,
): PaneNode {
  return updateLeaf(node, paneId, (leaf) =>
    leaf.sessionId === sessionId ? leaf : { ...leaf, sessionId },
  );
}

export function setLeafDirectory(
  node: PaneNode,
  paneId: string,
  directory: string,
): PaneNode {
  return updateLeaf(node, paneId, (leaf) =>
    leaf.directory === directory && leaf.sessionId === null
      ? leaf
      : { ...leaf, directory, sessionId: null },
  );
}

export function resetLeafSession(node: PaneNode, paneId: string): PaneNode {
  return setLeafSession(node, paneId, null);
}

/** Drop trailing leaves (in traversal order) until the tree fits the cap. */
export function pruneToMaxPanes(node: PaneNode): PaneNode {
  if (leafCount(node) <= MAX_PANES) return node;
  let tree = node;
  for (const leaf of allLeaves(tree).slice(MAX_PANES)) {
    tree = closeLeaf(tree, leaf.id);
  }
  return arrangeGrid(tree, isLandscapeViewport());
}

function isLandscapeViewport(): boolean {
  return typeof window === 'undefined' || window.innerWidth >= window.innerHeight;
}

function gridColumns(count: number, landscape: boolean): number {
  if (count <= 1) return 1;
  if (count === 2) return landscape ? 2 : 1;
  if (count === 3) return landscape ? 3 : 2;
  if (count === 4) return 2;
  return landscape ? 3 : 2;
}

/**
 * Rebuild the tree as an even grid over the leaves in traversal order:
 * landscape (w>=h) packs 3/2 columns, portrait packs 2/1 — a flat
 * vertical stack in a wide window (or vice versa) never happens.
 */
export function arrangeGrid(node: PaneNode, landscape: boolean): PaneNode {
  const leaves = allLeaves(node);
  if (leaves.length <= 1) return node;
  const cols = gridColumns(leaves.length, landscape);
  const rows: PaneLeaf[][] = [];
  for (let i = 0; i < leaves.length; i += cols) {
    rows.push(leaves.slice(i, i + cols));
  }
  const buildRow = (row: PaneLeaf[]): PaneNode => {
    if (row.length === 1) return row[0];
    const [first, ...rest] = row;
    return {
      type: 'split',
      id: generateId(),
      direction: 'horizontal',
      ratio: 1 / row.length,
      first,
      second: buildRow(rest),
    };
  };
  const buildRows = (list: PaneLeaf[][]): PaneNode => {
    if (list.length === 1) return buildRow(list[0]);
    const [first, ...rest] = list;
    return {
      type: 'split',
      id: generateId(),
      direction: 'vertical',
      ratio: 1 / list.length,
      first: buildRow(first),
      second: buildRows(rest),
    };
  };
  return buildRows(rows);
}

export function setSplitRatio(
  node: PaneNode,
  splitId: string,
  ratio: number,
): PaneNode {
  if (!Number.isFinite(ratio)) return node;
  const clamped = clampRatio(ratio);
  if (node.type === 'leaf') return node;
  if (node.id === splitId) {
    return node.ratio === clamped ? node : { ...node, ratio: clamped };
  }
  const first = setSplitRatio(node.first, splitId, clamped);
  const second = setSplitRatio(node.second, splitId, clamped);
  if (first === node.first && second === node.second) return node;
  return { ...node, first, second };
}

export function swapLeafSessions(
  node: PaneNode,
  paneAId: string,
  paneBId: string,
): PaneNode {
  if (paneAId === paneBId) return node;
  const leafA = findLeaf(node, paneAId);
  const leafB = findLeaf(node, paneBId);
  if (!leafA || !leafB) return node;
  const sessionA = leafA.sessionId;
  const sessionB = leafB.sessionId;

  function recurse(current: PaneNode): PaneNode {
    if (current.type === 'leaf') {
      if (current.id === paneAId) return { ...current, sessionId: sessionB };
      if (current.id === paneBId) return { ...current, sessionId: sessionA };
      return current;
    }
    return {
      ...current,
      first: recurse(current.first),
      second: recurse(current.second),
    };
  }

  return recurse(node);
}

// --- Serialization ----------------------------------------------------------

export function serializeTree(node: PaneNode): string {
  return JSON.stringify(node);
}

function parseNode(value: unknown): PaneNode | null {
  if (!isRecord(value)) return null;

  if (value.type === 'leaf') {
    const { id, directory, sessionId } = value;
    if (typeof id !== 'string' || id.length === 0) return null;
    if (typeof directory !== 'string') return null;
    if (sessionId !== null && typeof sessionId !== 'string') return null;
    return { type: 'leaf', id, directory, sessionId };
  }

  if (value.type === 'split') {
    const { id, direction, ratio } = value;
    if (typeof id !== 'string' || id.length === 0) return null;
    if (direction !== 'horizontal' && direction !== 'vertical') return null;
    if (typeof ratio !== 'number' || !Number.isFinite(ratio)) return null;
    const first = parseNode(value.first);
    if (!first) return null;
    const second = parseNode(value.second);
    if (!second) return null;
    return {
      type: 'split',
      id,
      direction,
      ratio: clampRatio(ratio),
      first,
      second,
    };
  }

  return null;
}

export function deserializeTree(json: string): PaneNode | null {
  try {
    return parseNode(JSON.parse(json) as unknown);
  } catch {
    return null;
  }
}

// --- Persistence ------------------------------------------------------------

function getStorage(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    // Fall through to the globalThis check below.
  }
  try {
    return typeof globalThis.localStorage !== 'undefined'
      ? globalThis.localStorage
      : null;
  } catch {
    return null;
  }
}

function migrateLegacyDefaultDirectory(node: PaneNode): PaneNode {
  if (node.type === 'leaf') {
    return LEGACY_DEFAULT_DIRECTORIES.has(node.directory) && node.sessionId === null
      ? { ...node, directory: DEFAULT_DIRECTORY }
      : node;
  }
  const first = migrateLegacyDefaultDirectory(node.first);
  const second = migrateLegacyDefaultDirectory(node.second);
  return first === node.first && second === node.second
    ? node
    : { ...node, first, second };
}

function loadPersistedTree(): PaneNode | null {
  try {
    const raw = getStorage()?.getItem(STORAGE_KEY);
    if (!raw) return null;
    const tree = deserializeTree(raw);
    return tree ? migrateLegacyDefaultDirectory(tree) : null;
  } catch {
    return null;
  }
}

function persistTree(tree: PaneNode): void {
  try {
    getStorage()?.setItem(STORAGE_KEY, serializeTree(tree));
  } catch {
    // Storage may be unavailable or full; layout still applies in memory.
  }
}

// Stable module-level tree for SSR / server snapshots.
const serverSnapshotTree: PaneNode = createDefaultTree(DEFAULT_DIRECTORY);

function getServerSnapshot(): PaneNode {
  return serverSnapshotTree;
}

// --- Store singleton --------------------------------------------------------

export class PaneLayoutStore {
  private tree: PaneNode;
  private listeners = new Set<() => void>();
  private defaultAdoptable = false;

  constructor(initialTree?: PaneNode) {
    const persisted = initialTree === undefined ? loadPersistedTree() : null;
    this.defaultAdoptable = initialTree === undefined && persisted === null;
    this.tree = pruneToMaxPanes(
      initialTree ?? persisted ?? createDefaultTree(DEFAULT_DIRECTORY),
    );
  }

  /** Upgrade a brand-new unbound default pane to a real directory. */
  adoptDefaultDirectory(directory: string): void {
    if (!this.defaultAdoptable) return;
    if (!directory || !directory.startsWith('/')) return;
    if (this.tree.type !== 'leaf' || this.tree.sessionId) return;
    if (this.tree.directory !== DEFAULT_DIRECTORY) return;
    this.defaultAdoptable = false;
    this.setTree({ ...this.tree, directory }, true);
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  getSnapshot = (): PaneNode => this.tree;

  private syncing = false;

  private setTree(next: PaneNode, persist = true): void {
    if (next === this.tree) return;
    this.tree = next;
    if (persist && !this.syncing) persistTree(next);
    for (const listener of [...this.listeners]) listener();
  }

  /** Re-load tree written by another window without re-persisting. */
  syncFromStorage(): void {
    const loaded = loadPersistedTree();
    if (!loaded) return;
    this.syncing = true;
    try {
      this.setTree(pruneToMaxPanes(loaded), false);
    } finally {
      this.syncing = false;
    }
  }

  /** Replace the whole tree (used by the hook actions and layout restore). */
  replaceTree(node: PaneNode): void {
    this.setTree(pruneToMaxPanes(node));
  }

  splitLeaf(
    paneId: string,
    direction: PaneSplit['direction'],
    newDirectory: string,
  ): { tree: PaneNode; newPaneId: string } {
    const result = splitLeaf(this.tree, paneId, direction, newDirectory);
    if (!result.newPaneId) return result;
    const next = arrangeGrid(result.tree, isLandscapeViewport());
    this.setTree(next);
    return { tree: next, newPaneId: result.newPaneId };
  }

  closeLeaf(paneId: string): PaneNode {
    const next = arrangeGrid(closeLeaf(this.tree, paneId), isLandscapeViewport());
    this.setTree(next);
    return next;
  }

  /** Rebuild as an even grid for the current viewport orientation. */
  equalizePanes(): PaneNode {
    const next = arrangeGrid(this.tree, isLandscapeViewport());
    this.setTree(next);
    return next;
  }

  setLeafSession(paneId: string, sessionId: string | null): PaneNode {
    const next = setLeafSession(this.tree, paneId, sessionId);
    this.setTree(next);
    return next;
  }

  setLeafDirectory(paneId: string, directory: string): PaneNode {
    const next = setLeafDirectory(this.tree, paneId, directory);
    this.setTree(next);
    return next;
  }

  resetLeafSession(paneId: string): PaneNode {
    const next = resetLeafSession(this.tree, paneId);
    this.setTree(next);
    return next;
  }

  setSplitRatio(splitId: string, ratio: number): PaneNode {
    const next = setSplitRatio(this.tree, splitId, ratio);
    this.setTree(next);
    return next;
  }

  swapLeafSessions(paneAId: string, paneBId: string): PaneNode {
    const next = swapLeafSessions(this.tree, paneAId, paneBId);
    this.setTree(next);
    return next;
  }
}

export const paneLayoutStore = new PaneLayoutStore();

onStorageKey(STORAGE_KEY, () => {
  paneLayoutStore.syncFromStorage();
});

// --- Hook -------------------------------------------------------------------

export function usePaneLayout(): {
  tree: PaneNode;
  splitLeaf: (
    paneId: string,
    direction: PaneSplit['direction'],
    newDirectory: string,
  ) => { tree: PaneNode; newPaneId: string };
  closeLeaf: (paneId: string) => PaneNode;
  setLeafSession: (paneId: string, sessionId: string | null) => PaneNode;
  setLeafDirectory: (paneId: string, directory: string) => PaneNode;
  setSplitRatio: (splitId: string, ratio: number) => PaneNode;
  swapLeafSessions: (paneAId: string, paneBId: string) => PaneNode;
  equalizePanes: () => PaneNode;
} {
  const tree = useSyncExternalStore(
    paneLayoutStore.subscribe,
    paneLayoutStore.getSnapshot,
    getServerSnapshot,
  );

  return {
    tree,
    splitLeaf: (paneId, direction, newDirectory) =>
      paneLayoutStore.splitLeaf(paneId, direction, newDirectory),
    closeLeaf: (paneId) => paneLayoutStore.closeLeaf(paneId),
    setLeafSession: (paneId, sessionId) =>
      paneLayoutStore.setLeafSession(paneId, sessionId),
    setLeafDirectory: (paneId, directory) =>
      paneLayoutStore.setLeafDirectory(paneId, directory),
    setSplitRatio: (splitId, ratio) =>
      paneLayoutStore.setSplitRatio(splitId, ratio),
    swapLeafSessions: (paneAId, paneBId) =>
      paneLayoutStore.swapLeafSessions(paneAId, paneBId),
    equalizePanes: () => paneLayoutStore.equalizePanes(),
  };
}
