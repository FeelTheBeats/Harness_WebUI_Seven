// Per-Pane session logic. One instance per ChatPane; all shared state lives
// in the stores (messageStore / sessionStore / permissionStore), this hook
// only owns pane-local concerns: catalogs, selections, draft, sync effects.

import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  AgentInfo,
  ModelInfo,
  ModelRef,
  ProviderInfo,
} from '@opencode/client/promise';

import { getClient } from '../../api/client';
import { describeError, type DisplayError } from '../../api/errors';
import { locationParam } from '../../api/location';
import { listAgents, listModels, listProviders } from '../../api/server';
import {
  createSession,
  getSession,
  interruptSession,
  listMessages,
  promptSession,
  switchSessionAgent,
  switchSessionModel,
} from '../../api/sessions';
import { listPendingPermissions, replyToPermission, type PermissionDecision } from '../../api/permissions';
import type { ServerConfig } from '../../lib/connection';
import { messageStore, useSessionMessages } from '../../store/messageStore';
import { permissionStore, usePendingPermissions } from '../../store/permissionStore';
import { sessionStore, useSessionMeta } from '../../store/sessionStore';

export interface UseChatSessionArgs {
  cfg: ServerConfig;
  paneId: string;
  directory: string;
  sessionId: string | null;
  onSessionChange: (paneId: string, sessionId: string | null) => void;
}

function modelKey(model: { providerID: string; modelID: string }): string {
  return `${model.providerID}/${model.modelID}`;
}

function modelRefFromKey(key: string): ModelRef | null {
  const slash = key.indexOf('/');
  if (slash <= 0) return null;
  return { id: key.slice(slash + 1), providerID: key.slice(0, slash) };
}

export function useChatSession({ cfg, paneId, directory, sessionId, onSessionChange }: UseChatSessionArgs) {
  const view = useSessionMessages(sessionId);
  const meta = useSessionMeta(sessionId);
  const pendingPermissions = usePendingPermissions(sessionId);

  const [agents, setAgents] = useState<AgentInfo[]>([]);
  const [models, setModels] = useState<ModelInfo[]>([]);
  const [providers, setProviders] = useState<ProviderInfo[]>([]);
  const [catalogLoaded, setCatalogLoaded] = useState(false);
  const [selectedAgent, setSelectedAgent] = useState<string>('');
  const [selectedModelKey, setSelectedModelKey] = useState<string>('');
  const [actionError, setActionError] = useState<DisplayError | null>(null);
  const [busyAction, setBusyAction] = useState(false);

  const agentTouchedForRef = useRef<string | null>(null);
  const modelTouchedForRef = useRef<string | null>(null);

  // ---- Draft (persisted per paneId so fullscreen/unmount cycles keep it)
  const draftKey = `seven.draft.${paneId}`;
  const [draft, setDraft] = useState<string>(() => {
    try {
      return localStorage.getItem(`seven.draft.${paneId}`) ?? '';
    } catch {
      return '';
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(draftKey, draft);
    } catch {
      // storage unavailable — draft simply stays in memory
    }
  }, [draftKey, draft]);

  // ---- Message sync (REST snapshot; latest page, oldest first)
  const syncInFlightRef = useRef<string | null>(null);
  const syncMessages = useCallback(async () => {
    if (!sessionId || syncInFlightRef.current === sessionId) return;
    syncInFlightRef.current = sessionId;
    try {
      const output = await listMessages(cfg, sessionId, { limit: 200, order: 'desc' });
      const chronological = [...output.data].reverse();
      messageStore.setMessages(sessionId, chronological);
    } catch (err) {
      setActionError(describeError(err));
    } finally {
      if (syncInFlightRef.current === sessionId) syncInFlightRef.current = null;
    }
  }, [cfg, sessionId]);

  // ----- Bind: fetch session info + initial messages + permission snapshot
  useEffect(() => {
    if (!sessionId) return;
    let cancelled = false;
    (async () => {
      try {
        const info = await getSession(cfg, sessionId);
        if (cancelled) return;
        sessionStore.setInfo(info);
        if (info.time.busy && !info.time.idle) {
          sessionStore.setStatus(sessionId, { type: 'busy' });
        }
        if (agentTouchedForRef.current !== sessionId && info.agent) {
          setSelectedAgent(info.agent);
        }
        if (modelTouchedForRef.current !== sessionId && info.model) {
          setSelectedModelKey(modelKey({ providerID: info.model.providerID, modelID: info.model.id }));
        }
      } catch (err) {
        if (!cancelled) setActionError(describeError(err));
      }
      await syncMessages();
      try {
        const pending = await listPendingPermissions(cfg, sessionId);
        if (!cancelled) permissionStore.setForSession(sessionId, pending);
      } catch {
        // permission snapshot is best-effort; SSE asked events still arrive
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [cfg, sessionId, syncMessages]);

  // ----- needsSync (SSE durable events / reconnect) -> debounced re-pull
  const lastSyncRef = useRef(0);
  useEffect(() => {
    if (!sessionId || view.needsSync === 0 || view.needsSync === lastSyncRef.current) return;
    lastSyncRef.current = view.needsSync;
    const timer = setTimeout(() => {
      void syncMessages();
      void listPendingPermissions(cfg, sessionId)
        .then((pending) => permissionStore.setForSession(sessionId, pending))
        .catch(() => undefined);
    }, 150);
    return () => clearTimeout(timer);
  }, [cfg, sessionId, syncMessages, view.needsSync]);

  // ----- Catalogs for this pane's directory (cold locations retry)
  useEffect(() => {
    let cancelled = false;
    (async () => {
      for (let attempt = 0; attempt < 4 && !cancelled; attempt++) {
        try {
          const [agentList, modelList, providerList] = await Promise.all([
            listAgents(cfg, directory),
            listModels(cfg, directory),
            listProviders(cfg, directory),
          ]);
          if (cancelled) return;
          setAgents(agentList);
          setModels(modelList);
          setProviders(providerList);
          setCatalogLoaded(true);
          // Cold directory: catalogs arrive asynchronously on the server.
          if (agentList.length > 0 || attempt === 3) break;
        } catch (err) {
          if (!cancelled) setActionError(describeError(err));
          break;
        }
        await new Promise((resolve) => setTimeout(resolve, 1500));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [cfg, directory]);

  // ----- Default selections (only when user hasn't picked for this session)
  useEffect(() => {
    if (selectedAgent || agentTouchedForRef.current === sessionId) return;
    const fallback = meta?.agent ?? agents.find((a) => a.id === 'build')?.id ?? agents[0]?.id;
    if (fallback) setSelectedAgent(fallback);
  }, [agents, meta?.agent, selectedAgent, sessionId]);

  useEffect(() => {
    if (selectedModelKey || modelTouchedForRef.current === sessionId) return;
    if (meta?.model) {
      setSelectedModelKey(modelKey({ providerID: meta.model.providerID, modelID: meta.model.id }));
      return;
    }
    if (models.length === 0) return;
    let cancelled = false;
    (async () => {
      try {
        const output = await getClient(cfg).model.default(locationParam(directory));
        if (!cancelled && output.data) {
          setSelectedModelKey(modelKey(output.data));
          return;
        }
      } catch {
        // fall through to first model
      }
      if (!cancelled) setSelectedModelKey(modelKey(models[0]));
    })();
    return () => {
      cancelled = true;
    };
  }, [cfg, directory, meta?.model, models, selectedModelKey, sessionId]);

  const selectAgent = useCallback(
    (agentId: string) => {
      agentTouchedForRef.current = sessionId;
      setSelectedAgent(agentId);
    },
    [sessionId],
  );

  const selectModel = useCallback(
    (key: string) => {
      modelTouchedForRef.current = sessionId;
      setSelectedModelKey(key);
    },
    [sessionId],
  );

  // ---- Actions
  const send = useCallback(async () => {
    const text = draft.trim();
    if (!text || busyAction) return;
    setBusyAction(true);
    setActionError(null);
    try {
      let targetID = sessionId;
      const modelRef = selectedModelKey ? modelRefFromKey(selectedModelKey) : null;
      if (!targetID) {
        const created = await createSession(cfg, directory, {
          agent: selectedAgent || undefined,
          model: modelRef ?? undefined,
        });
        targetID = created.id;
        sessionStore.setInfo(created);
        onSessionChange(paneId, targetID);
      } else {
        if (selectedAgent && meta?.agent && selectedAgent !== meta.agent) {
          await switchSessionAgent(cfg, targetID, selectedAgent);
          sessionStore.setAgent(targetID, selectedAgent);
        }
        if (modelRef && meta?.model && modelKey({ providerID: meta.model.providerID, modelID: meta.model.id }) !== selectedModelKey) {
          await switchSessionModel(cfg, targetID, modelRef);
          sessionStore.setModel(targetID, modelRef);
        }
      }
      await promptSession(cfg, targetID, text, {
        id: typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : undefined,
        delivery: 'steer',
      });
      setDraft('');
      sessionStore.setStatus(targetID, { type: 'busy' });
      messageStore.requestSync(targetID);
    } catch (err) {
      setActionError(describeError(err));
    } finally {
      setBusyAction(false);
    }
  }, [busyAction, cfg, directory, draft, meta, onSessionChange, paneId, selectedAgent, selectedModelKey, sessionId]);

  const interrupt = useCallback(async () => {
    if (!sessionId) return;
    try {
      await interruptSession(cfg, sessionId);
      sessionStore.setStatus(sessionId, { type: 'idle' });
      messageStore.requestSync(sessionId);
    } catch (err) {
      setActionError(describeError(err));
    }
  }, [cfg, sessionId]);

  const replyPermission = useCallback(
    async (requestID: string, decision: PermissionDecision) => {
      if (!sessionId) return;
      try {
        await replyToPermission(cfg, sessionId, requestID, decision);
        permissionStore.applyReplied(sessionId, requestID);
      } catch (err) {
        setActionError(describeError(err));
      }
    },
    [cfg, sessionId],
  );

  const detachSession = useCallback(() => {
    onSessionChange(paneId, null);
  }, [onSessionChange, paneId]);

  const busy = meta?.status.type === 'busy' || meta?.status.type === 'retry' || view.liveText.length > 0;

  return {
    view,
    meta,
    busy,
    isDeleted: meta?.deleted ?? false,
    agents,
    models,
    providers,
    catalogLoaded,
    selectedAgent,
    selectAgent,
    selectedModelKey,
    selectModel,
    draft,
    setDraft,
    send,
    interrupt,
    detachSession,
    pendingPermissions,
    replyPermission,
    actionError,
    busyAction,
    syncMessages,
  };
}

export type ChatSession = ReturnType<typeof useChatSession>;
