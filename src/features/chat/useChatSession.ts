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
import { cancelForm, listSessionForms, replyToForm, type FormAnswerInput } from '../../api/forms';
import { listOpenCodeComposerCatalog, type ComposerCatalogItem } from '../../api/skills';
import type { ServerConfig } from '../../lib/connection';
import { translateStored } from '../../lib/i18n';
import { isLongText, longTextToAttachment } from '../../lib/longText';
import { selectableModels } from '../../lib/modelCatalog';
import { rewriteSlashSkills } from '../../lib/slashPrompt';
import { formStore, useSessionForms } from '../../store/formStore';
import { messageStore, useSessionMessages } from '../../store/messageStore';
import { permissionStore, usePendingPermissions } from '../../store/permissionStore';
import { sessionStore, useSessionMeta } from '../../store/sessionStore';

export interface UseChatSessionArgs {
  cfg: ServerConfig;
  paneId: string;
  directory: string;
  sessionId: string | null;
  onSessionChange: (paneId: string, sessionId: string | null) => void;
  /** False for Claude Code panes — skip all OpenCode requests/effects. */
  enabled?: boolean;
}

const UNTOUCHED = '__untouched__';
const NEW_SESSION_TOUCH = '__new_session__';

/** Server-side cap for one PromptInput.FileAttachment `data:` URL. */
const MAX_ATTACHMENT_BYTES = 20 * 1024 * 1024;

export interface PendingAttachment {
  /** `data:<mime>;base64,…` URL, sent as the prompt file `uri`. */
  uri: string;
  mime: string;
  name?: string;
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error ?? new Error('failed to read file'));
    reader.readAsDataURL(file);
  });
}

function modelKey(model: { providerID: string; modelID: string }): string {
  return `${model.providerID}/${model.modelID}`;
}

// Unbound panes (no session yet) have nowhere server-side to keep the
// agent/model pick: persist per pane like the draft so a refresh keeps it.
function readPaneSelection(kind: 'agent' | 'model', paneId: string): string {
  try {
    return localStorage.getItem(`seven.${kind}.pane.${paneId}`) ?? '';
  } catch {
    return '';
  }
}

function persistPaneSelection(kind: 'agent' | 'model', paneId: string, value: string): void {
  try {
    const key = `seven.${kind}.pane.${paneId}`;
    if (value) localStorage.setItem(key, value);
    else localStorage.removeItem(key);
  } catch {
    // storage unavailable — selection stays in-memory only
  }
}

function modelRefFromKey(key: string): ModelRef | null {
  const slash = key.indexOf('/');
  if (slash <= 0) return null;
  return { id: key.slice(slash + 1), providerID: key.slice(0, slash) };
}

export function useChatSession({
  cfg,
  paneId,
  directory,
  sessionId,
  onSessionChange,
  enabled = true,
}: UseChatSessionArgs) {
  const effectiveSessionId = enabled ? sessionId : null;
  const view = useSessionMessages(effectiveSessionId);
  const meta = useSessionMeta(effectiveSessionId);
  const pendingPermissions = usePendingPermissions(effectiveSessionId);
  const pendingForms = useSessionForms(effectiveSessionId);

  const [agents, setAgents] = useState<AgentInfo[]>([]);
  const [models, setModels] = useState<ModelInfo[]>([]);
  const [providers, setProviders] = useState<ProviderInfo[]>([]);
  const [catalogLoaded, setCatalogLoaded] = useState(false);
  const restoredAgent = sessionId ? '' : readPaneSelection('agent', paneId);
  const restoredModel = sessionId ? '' : readPaneSelection('model', paneId);
  const [selectedAgent, setSelectedAgent] = useState<string>(restoredAgent);
  const [selectedModelKey, setSelectedModelKey] = useState<string>(restoredModel);
  const [actionError, setActionError] = useState<DisplayError | null>(null);
  const [busyAction, setBusyAction] = useState(false);
  const [composerSkills, setComposerSkills] = useState<ComposerCatalogItem[]>([]);

  // Sentinel distinct from any sessionId (including null for unbound panes):
  // "user picked manually" must not collide with "no session yet".
  const agentTouchedForRef = useRef<string>(restoredAgent ? NEW_SESSION_TOUCH : UNTOUCHED);
  const modelTouchedForRef = useRef<string>(restoredModel ? NEW_SESSION_TOUCH : UNTOUCHED);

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
    if (!enabled) return;
    try {
      localStorage.setItem(draftKey, draft);
    } catch {
      // storage unavailable — draft simply stays in memory
    }
  }, [draftKey, draft, enabled]);

  // ---- Pending attachments (pane-local, in-memory only: data URLs can be
  // megabytes, so unlike the text draft they are not persisted to storage)
  const [attachments, setAttachments] = useState<PendingAttachment[]>([]);

  const addFiles = useCallback(async (files: File[]) => {
    if (files.length === 0) return;
    const accepted: PendingAttachment[] = [];
    for (const file of files) {
      if (file.size > MAX_ATTACHMENT_BYTES) {
        setActionError({ title: translateStored('composer.attachmentTooLarge', { name: file.name }) });
        continue;
      }
      try {
        accepted.push({
          uri: await readFileAsDataUrl(file),
          mime: file.type || 'application/octet-stream',
          name: file.name || undefined,
        });
      } catch (err) {
        setActionError(describeError(err));
      }
    }
    if (accepted.length > 0) {
      setAttachments((prev) => [...prev, ...accepted]);
    }
  }, []);

  const removeAttachment = useCallback((index: number) => {
    setAttachments((prev) => prev.filter((_, i) => i !== index));
  }, []);

  // ---- Message sync (REST snapshot; latest page, oldest first)
  const syncInFlightRef = useRef<string | null>(null);
  const syncPendingRef = useRef<string | null>(null);
  const currentSessionRef = useRef<string | null>(sessionId);
  useEffect(() => {
    currentSessionRef.current = sessionId;
  }, [sessionId]);
  const syncMessages = useCallback(async () => {
    if (!enabled || !sessionId) return;
    if (syncInFlightRef.current === sessionId) {
      // A durable event arrived while a snapshot request was in flight:
      // remember it and pull again as soon as the current request settles.
      syncPendingRef.current = sessionId;
      return;
    }
    syncInFlightRef.current = sessionId;
    try {
      do {
        syncPendingRef.current = null;
        const output = await listMessages(cfg, sessionId, { limit: 200, order: 'desc' });
        if (!enabled || currentSessionRef.current !== sessionId) return;
        const chronological = [...output.data].reverse();
        messageStore.setMessages(sessionId, chronological);
        setActionError(null);
      } while (syncPendingRef.current === sessionId && currentSessionRef.current === sessionId);
    } catch (err) {
      if (currentSessionRef.current === sessionId) setActionError(describeError(err));
    } finally {
      if (syncInFlightRef.current === sessionId) syncInFlightRef.current = null;
      if (syncPendingRef.current === sessionId) syncPendingRef.current = null;
    }
  }, [cfg, enabled, sessionId]);

  // ----- Bind: fetch session info + initial messages + permission snapshot
  useEffect(() => {
    if (!enabled || !sessionId) return;
    let cancelled = false;
    (async () => {
      try {
        const info = await getSession(cfg, sessionId);
        if (cancelled) return;
        sessionStore.setInfo(info);
        if ((info.time?.busy ?? 0) > (info.time?.idle ?? 0)) {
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
      if (cancelled) return;
      try {
        const pending = await listPendingPermissions(cfg, sessionId);
        if (!cancelled) permissionStore.setForSession(sessionId, pending);
      } catch {
        // permission snapshot is best-effort; SSE asked events still arrive
      }
      try {
        const forms = await listSessionForms(cfg, sessionId);
        if (!cancelled) formStore.setForSession(sessionId, forms);
      } catch {
        // form snapshot is best-effort; SSE form.created still arrives
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [cfg, enabled, sessionId, syncMessages]);

  // ----- needsSync (SSE durable events / reconnect) -> debounced re-pull
  const lastSyncRef = useRef(0);
  useEffect(() => {
    if (!enabled || !sessionId || view.needsSync === 0 || view.needsSync === lastSyncRef.current) return;
    lastSyncRef.current = view.needsSync;
    const timer = setTimeout(() => {
      void syncMessages();
      void listPendingPermissions(cfg, sessionId)
        .then((pending) => permissionStore.setForSession(sessionId, pending))
        .catch(() => undefined);
      void listSessionForms(cfg, sessionId)
        .then((forms) => formStore.setForSession(sessionId, forms))
        .catch(() => undefined);
    }, 150);
    return () => clearTimeout(timer);
  }, [cfg, enabled, sessionId, syncMessages, view.needsSync]);

  // ----- Catalogs for this pane's directory (cold locations retry)
  useEffect(() => {
    if (!enabled) return;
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
          // Deliberately do not clear actionError here: catalog success
          // racing a failed session bind used to erase its error banner.
          // syncMessages success remains the clearing path.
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
  }, [cfg, directory, enabled]);

  // ----- Skill/command catalog for the composer slash picker
  useEffect(() => {
    if (!enabled) {
      setComposerSkills([]);
      return;
    }
    let cancelled = false;
    void listOpenCodeComposerCatalog(cfg, directory)
      .then((items) => {
        if (!cancelled) setComposerSkills(items);
      })
      .catch(() => {
        if (!cancelled) setComposerSkills([]);
      });
    return () => {
      cancelled = true;
    };
  }, [cfg, directory, enabled]);

  // ----- Ordinary initialization (no client-side preset direction):
  // session's own agent/model > server defaults (config default_agent /
  // model.default, retried while a cold catalog warms up) > built-in
  // fallbacks (build primary agent / first model). A manual user pick
  // (touched ref) is never overridden.
  useEffect(() => {
    if (!enabled) return;
    if (agentTouchedForRef.current === (sessionId ?? NEW_SESSION_TOUCH)) return;
    if (agents.length === 0) return;
    let cancelled = false;
    (async () => {
      let chosen: string | undefined = meta?.agent;
      if (!chosen) {
        try {
          const entries = await getClient(cfg).config.get(locationParam(directory));
          for (const entry of entries) {
            if (entry.type === 'document' && entry.info.default_agent) {
              chosen = entry.info.default_agent;
            }
          }
        } catch {
          // config unavailable — fall through to built-in defaults
        }
      }
      if (!chosen || !agents.some((a) => a.id === chosen && !a.hidden)) {
        chosen =
          agents.find((a) => a.id === 'build' && !a.hidden)?.id ??
          agents.find((a) => (a.mode === 'primary' || a.mode === 'all') && !a.hidden)?.id ??
          agents[0].id;
      }
      if (!cancelled && agentTouchedForRef.current !== (sessionId ?? NEW_SESSION_TOUCH)) {
        setSelectedAgent(chosen);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [agents, cfg, directory, meta?.agent, sessionId]);

  useEffect(() => {
    if (!enabled) return;
    if (modelTouchedForRef.current === (sessionId ?? NEW_SESSION_TOUCH)) return;
    if (meta?.model) {
      setSelectedModelKey(modelKey({ providerID: meta.model.providerID, modelID: meta.model.id }));
      return;
    }
    if (models.length === 0) return;
    let cancelled = false;
    (async () => {
      for (let attempt = 0; attempt < 4 && !cancelled; attempt++) {
        try {
          const output = await getClient(cfg).model.default(locationParam(directory));
          if (output.data) {
            if (!cancelled && modelTouchedForRef.current !== (sessionId ?? NEW_SESSION_TOUCH)) {
              setSelectedModelKey(modelKey(output.data));
            }
            return;
          }
        } catch {
          // cold catalog / transient — retry below
        }
        await new Promise((resolve) => setTimeout(resolve, 1200));
      }
      if (!cancelled && modelTouchedForRef.current !== (sessionId ?? NEW_SESSION_TOUCH)) {
        const fallback = selectableModels(models)[0] ?? models[0];
        if (fallback) setSelectedModelKey(modelKey(fallback));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [cfg, directory, meta?.model, models, sessionId]);

  // Picking an agent/model persists right away: a bound session switches
  // server-side (so the choice survives a refresh and syncs across
  // windows), an unbound pane stores it per pane until session creation.
  const selectAgent = useCallback(
    (agentId: string) => {
      agentTouchedForRef.current = sessionId ?? NEW_SESSION_TOUCH;
      setSelectedAgent(agentId);
      if (!enabled) return;
      if (sessionId) {
        if (!agentId) return;
        void switchSessionAgent(cfg, sessionId, agentId)
          .then(() => sessionStore.setAgent(sessionId, agentId))
          .catch((err) => setActionError(describeError(err)));
      } else {
        persistPaneSelection('agent', paneId, agentId);
      }
    },
    [cfg, enabled, paneId, sessionId],
  );

  const selectModel = useCallback(
    (key: string) => {
      modelTouchedForRef.current = sessionId ?? NEW_SESSION_TOUCH;
      setSelectedModelKey(key);
      if (!enabled) return;
      if (sessionId) {
        const ref = modelRefFromKey(key);
        if (!ref) return;
        void switchSessionModel(cfg, sessionId, ref)
          .then(() => sessionStore.setModel(sessionId, ref))
          .catch((err) => setActionError(describeError(err)));
      } else {
        persistPaneSelection('model', paneId, key);
      }
    },
    [cfg, enabled, paneId, sessionId],
  );

  // ---- Actions
  const send = useCallback(async () => {
    if (!enabled) return;
    let text = draft.trim();
    if ((!text && attachments.length === 0) || busyAction) return;
    setBusyAction(true);
    setActionError(null);
    try {
      let filesToSend = attachments.map((file) => ({ uri: file.uri, name: file.name }));
      if (isLongText(text)) {
        const longFile = await longTextToAttachment(text);
        filesToSend = [
          ...filesToSend,
          { uri: longFile.uri, name: longFile.name },
        ];
        text = translateStored('composer.longTextInstruction');
      }
      const skillNames = composerSkills.filter((s) => s.kind === 'skill').map((s) => s.name);
      text = rewriteSlashSkills(text, skillNames);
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
        // create() does not always echo/retain the picked agent & model —
        // make sure the session actually carries them for the first run
        // and for any later reload.
        if (selectedAgent && created.agent !== selectedAgent) {
          await switchSessionAgent(cfg, targetID, selectedAgent);
          sessionStore.setAgent(targetID, selectedAgent);
        }
        if (
          modelRef &&
          (!created.model ||
            modelKey({ providerID: created.model.providerID, modelID: created.model.id }) !== selectedModelKey)
        ) {
          await switchSessionModel(cfg, targetID, modelRef);
          sessionStore.setModel(targetID, modelRef);
        }
      } else {
        if (selectedAgent && selectedAgent !== meta?.agent) {
          await switchSessionAgent(cfg, targetID, selectedAgent);
          sessionStore.setAgent(targetID, selectedAgent);
        }
        const currentModelKey = meta?.model
          ? modelKey({ providerID: meta.model.providerID, modelID: meta.model.id })
          : null;
        if (modelRef && currentModelKey !== selectedModelKey) {
          await switchSessionModel(cfg, targetID, modelRef);
          sessionStore.setModel(targetID, modelRef);
        }
      }
      // Server validates inbox ids with the `msg_` prefix (schema
      // isStartingWith("msg_")) — a bare UUID is rejected with 400.
      const messageId =
        typeof crypto !== 'undefined' && 'randomUUID' in crypto
          ? `msg_${crypto.randomUUID()}`
          : `msg_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
      await promptSession(cfg, targetID, text, {
        id: messageId,
        delivery: 'steer',
        files: filesToSend.length ? filesToSend : undefined,
      });
      setDraft('');
      setAttachments([]);
      sessionStore.setStatus(targetID, { type: 'busy' });
      messageStore.requestSync(targetID);
    } catch (err) {
      setActionError(describeError(err));
    } finally {
      setBusyAction(false);
    }
  }, [attachments, busyAction, cfg, composerSkills, directory, draft, enabled, meta, onSessionChange, paneId, selectedAgent, selectedModelKey, sessionId]);

  const interrupt = useCallback(async () => {
    if (!enabled || !sessionId) return;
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
      if (!enabled || !sessionId) return;
      try {
        await replyToPermission(cfg, sessionId, requestID, decision);
        permissionStore.applyReplied(sessionId, requestID);
      } catch (err) {
        setActionError(describeError(err));
      }
    },
    [cfg, enabled, sessionId],
  );

  const replyForm = useCallback(
    async (formID: string, answer: FormAnswerInput) => {
      if (!enabled || !sessionId) return;
      try {
        await replyToForm(cfg, sessionId, formID, answer);
        formStore.applySettled(sessionId, formID);
      } catch (err) {
        setActionError(describeError(err));
      }
    },
    [cfg, enabled, sessionId],
  );

  const cancelPendingForm = useCallback(
    async (formID: string) => {
      if (!enabled || !sessionId) return;
      try {
        await cancelForm(cfg, sessionId, formID);
        formStore.applySettled(sessionId, formID);
      } catch (err) {
        setActionError(describeError(err));
      }
    },
    [cfg, enabled, sessionId],
  );

  const detachSession = useCallback(() => {
    onSessionChange(paneId, null);
  }, [onSessionChange, paneId]);

  /** Create a fresh session in this pane's current directory and bind the pane to it. */
  const createSessionHere = useCallback(async () => {
    if (!enabled) return;
    setBusyAction(true);
    setActionError(null);
    try {
      const modelRef = selectedModelKey ? modelRefFromKey(selectedModelKey) : null;
      const created = await createSession(cfg, directory, {
        agent: selectedAgent || undefined,
        model: modelRef ?? undefined,
      });
      sessionStore.setInfo(created);
      onSessionChange(paneId, created.id);
    } catch (err) {
      setActionError(describeError(err));
    } finally {
      setBusyAction(false);
    }
  }, [cfg, directory, enabled, onSessionChange, paneId, selectedAgent, selectedModelKey]);

  const busy = meta?.status.type === 'busy' || meta?.status.type === 'retry' || view.liveText.length > 0;

  return {
    view,
    meta,
    busy,
    phase: meta?.phase ?? null,
    busySince: meta?.busySince,
    claudeAgent: undefined,
    composerSkills,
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
    attachments,
    addFiles,
    removeAttachment,
    send,
    interrupt,
    detachSession,
    createSessionHere,
    pendingPermissions,
    replyPermission,
    pendingForms,
    replyForm,
    cancelForm: cancelPendingForm,
    actionError,
    busyAction,
    syncMessages,
  };
}

export type ChatSession = ReturnType<typeof useChatSession>;
