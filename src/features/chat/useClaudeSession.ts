// Per-pane Claude Code session logic (agents-board-seven API). Mirrors the
// useChatSession shape so ChatPane can render either source unchanged.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import {
  getClaudeAgentDetail,
  interruptClaudeAgent,
  listClaudeSkills,
  respondClaudePermission,
  retryClaudeAgent,
  sendClaudeMessage,
  spawnClaudeAgent,
  uploadClaudeAttachment,
  type ClaudeAgent,
} from '../../api/claudeBoard';
import { describeError, type DisplayError } from '../../api/errors';
import type { ComposerCatalogItem } from '../../api/skills';
import {
  claudeActivityPhase,
  claudeAgentToSessionInfo,
  claudeMessagesToOpenCode,
  claudePermissionsToRequests,
  isClaudeAgentRunning,
} from '../../lib/claudeAdapter';
import { isClaudeConfigured, useClaudeConfig } from '../../lib/claudeConfig';
import { translateStored } from '../../lib/i18n';
import { isLongText, longTextToAttachment } from '../../lib/longText';
import { boardKeyFromClaudeSessionId, makeClaudeSessionId, isClaudeSessionId } from '../../lib/sessionRef';
import { rewriteSlashSkills } from '../../lib/slashPrompt';
import { messageStore, useSessionMessages } from '../../store/messageStore';
import { permissionStore, usePendingPermissions } from '../../store/permissionStore';
import { sessionStore, useSessionMeta } from '../../store/sessionStore';
import type { PermissionDecision } from '../../api/permissions';

export interface UseClaudeSessionArgs {
  paneId: string;
  directory: string;
  sessionId: string | null;
  enabled: boolean;
  onSessionChange: (paneId: string, sessionId: string | null) => void;
}

export interface PendingAttachment {
  uri: string;
  mime: string;
  name?: string;
}

const MAX_ATTACHMENT_BYTES = 20 * 1024 * 1024;

function sameDisplayError(a: DisplayError | null, b: DisplayError): boolean {
  if (!a) return false;
  return a.title === b.title && (a.hint ?? '') === (b.hint ?? '') && a.status === b.status;
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error ?? new Error('failed to read file'));
    reader.readAsDataURL(file);
  });
}

export function useClaudeSession({ paneId, directory, sessionId, enabled, onSessionChange }: UseClaudeSessionArgs) {
  const claudeCfg = useClaudeConfig();
  const configured = isClaudeConfigured(claudeCfg);
  const active = enabled && isClaudeSessionId(sessionId);
  const view = useSessionMessages(active ? sessionId : null);
  const meta = useSessionMeta(active ? sessionId : null);
  const pendingPermissions = usePendingPermissions(active ? sessionId : null);

  const [localAgent, setLocalAgent] = useState<ClaudeAgent | null>(null);
  const [skills, setSkills] = useState<ComposerCatalogItem[]>([]);
  const [actionError, setActionError] = useState<DisplayError | null>(null);
  const [retryError, setRetryError] = useState<DisplayError | null>(null);
  const [busyAction, setBusyAction] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [busySince, setBusySince] = useState<number | undefined>(undefined);
  const latestSessionRef = useRef<string | null>(sessionId);
  useEffect(() => {
    latestSessionRef.current = sessionId;
  }, [sessionId]);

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
      // storage unavailable
    }
  }, [draftKey, draft, enabled]);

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
    if (accepted.length > 0) setAttachments((prev) => [...prev, ...accepted]);
  }, []);
  const removeAttachment = useCallback((index: number) => {
    setAttachments((prev) => prev.filter((_, i) => i !== index));
  }, []);

  const revRef = useRef<string | undefined>(undefined);
  const keyRef = useRef<string>('');
  const loadSeqRef = useRef(0);
  const activeKeyRef = useRef<string | null>(null);
  const sendTokenRef = useRef<object | null>(null);
  const retryTokenRef = useRef<object | null>(null);

  const currentKey = active && sessionId ? boardKeyFromClaudeSessionId(sessionId) : null;

  // Switching sessions must discard the previous session's agent/error state
  // and invalidate any in-flight detail response for it.
  useEffect(() => {
    activeKeyRef.current = currentKey;
    loadSeqRef.current += 1;
    revRef.current = undefined;
    keyRef.current = '';
    retryTokenRef.current = null;
    sendTokenRef.current = null;
    setRetrying(false);
    setBusyAction(false);
    setLocalAgent(null);
    setRetryError(null);
    setActionError(null);
  }, [currentKey]);

  const loadDetail = useCallback(
    async (force = false) => {
      if (!sessionId || !active || !configured) return;
      const requestSession = sessionId;
      const key = boardKeyFromClaudeSessionId(requestSession);
      if (keyRef.current !== key) {
        keyRef.current = key;
        revRef.current = undefined;
      }
      const seq = ++loadSeqRef.current;
      const stillCurrent = () =>
        seq === loadSeqRef.current &&
        activeKeyRef.current === key &&
        latestSessionRef.current === requestSession;
      try {
        const detail = await getClaudeAgentDetail(claudeCfg, key, {
          limit: 200,
          rev: force ? undefined : revRef.current,
        });
        if (!stillCurrent()) return;
        if (detail.unchanged) {
          setActionError((prev) => (prev ? null : prev));
          return;
        }
        if (detail.rev) revRef.current = detail.rev;
        if (detail.agent) {
          setLocalAgent(detail.agent);
          if (detail.agent.status !== 'error') setRetryError(null);
          sessionStore.setInfo(claudeAgentToSessionInfo(detail.agent));
          sessionStore.setStatus(
            requestSession,
            isClaudeAgentRunning(detail.agent) ? { type: 'busy' } : { type: 'idle' },
          );
          permissionStore.setForSession(
            requestSession,
            claudePermissionsToRequests(requestSession, detail.agent.pendingPermissions),
          );
        }
        messageStore.setMessages(requestSession, claudeMessagesToOpenCode(requestSession, detail.messages));
        setActionError((prev) => (prev ? null : prev));
      } catch (err) {
        if (!stillCurrent()) return;
        const described = describeError(err);
        setActionError((prev) => (sameDisplayError(prev, described) ? prev : described));
      }
    },
    [active, claudeCfg, configured, sessionId],
  );

  useEffect(() => {
    if (!active || !sessionId) return;
    if (!configured) {
      setActionError({ title: translateStored('claude.notConfigured') });
      return;
    }
    void loadDetail(true);
    const timer = window.setInterval(() => {
      if (!document.hidden) void loadDetail();
    }, 2000);
    return () => {
      window.clearInterval(timer);
    };
  }, [active, configured, loadDetail, sessionId, claudeCfg.baseUrl, claudeCfg.token]);

  // Skill catalog for the slash picker (board reads ~/.claude and project skills).
  useEffect(() => {
    if (!enabled || !configured) {
      setSkills([]);
      return;
    }
    let cancelled = false;
    void listClaudeSkills(claudeCfg, directory)
      .then((items) => {
        if (cancelled) return;
        setSkills(
          items
            .filter((item) => item && item.name)
            .map((item) => ({ name: item.name, description: item.description, kind: 'skill' as const })),
        );
      })
      .catch(() => {
        if (!cancelled) setSkills([]);
      });
    return () => {
      cancelled = true;
    };
  }, [configured, claudeCfg, directory, enabled]);

  const busy = isClaudeAgentRunning(localAgent) || meta?.status.type === 'busy';

  useEffect(() => {
    if (busy) setBusySince((prev) => prev ?? Date.now());
    else setBusySince(undefined);
  }, [busy]);

  const phase = useMemo(() => (localAgent ? claudeActivityPhase(localAgent) : null), [localAgent]);

  const send = useCallback(async () => {
    if (sendTokenRef.current || retryTokenRef.current) return;
    if (!configured) {
      setActionError({ title: translateStored('claude.notConfigured') });
      return;
    }
    if (localAgent?.canSend === false) {
      setActionError({ title: localAgent.sendHint || translateStored('claude.cannotSend') });
      return;
    }
    let text = draft.trim();
    const pendingAttachments = attachments;
    const originalDraft = draft;
    if (!text && pendingAttachments.length === 0) return;
    const token = {};
    sendTokenRef.current = token;
    setBusyAction(true);
    setActionError(null);
    try {
      let extraAttachments: Array<{ name: string; mime: string; uri: string }> = [];
      if (isLongText(text)) {
        const longFile = await longTextToAttachment(text);
        extraAttachments = [longFile];
        text = translateStored('composer.longTextInstruction');
      }
      const skillNames = skills.map((s) => s.name);
      text = rewriteSlashSkills(text, skillNames);
      const allFiles = [...pendingAttachments, ...extraAttachments];
      const uploaded = [];
      for (const file of allFiles) {
        uploaded.push(
          await uploadClaudeAttachment(claudeCfg, {
            name: file.name || `attachment-${Date.now()}`,
            mime: file.mime,
            uri: file.uri,
          }),
        );
      }
      const key = sessionId && isClaudeSessionId(sessionId) ? boardKeyFromClaudeSessionId(sessionId) : '';
      if (!key) {
        const spawned = await spawnClaudeAgent(claudeCfg, { cwd: directory, prompt: text });
        const newId = makeClaudeSessionId(spawned.key);
        if (spawned.agent) sessionStore.setInfo(claudeAgentToSessionInfo(spawned.agent));
        if (latestSessionRef.current === sessionId) {
          onSessionChange(paneId, newId);
        }
        setDraft((prev) => (prev === originalDraft ? '' : prev));
        setAttachments((prev) => (prev === pendingAttachments ? [] : prev));
        messageStore.requestSync(newId);
        return;
      }
      const result = await sendClaudeMessage(claudeCfg, key, text, uploaded.length ? uploaded : undefined);
      setDraft((prev) => (prev === originalDraft ? '' : prev));
      setAttachments((prev) => (prev === pendingAttachments ? [] : prev));
      if (result.key && result.key !== key) {
        const newId = makeClaudeSessionId(result.key);
        if (latestSessionRef.current === sessionId) {
          onSessionChange(paneId, newId);
        }
        messageStore.requestSync(newId);
      } else if (sessionId) {
        sessionStore.setStatus(sessionId, { type: 'busy' });
        await loadDetail(true);
      }
    } catch (err) {
      if (sendTokenRef.current === token && latestSessionRef.current === sessionId) {
        setActionError(describeError(err));
      }
    } finally {
      if (sendTokenRef.current === token) {
        sendTokenRef.current = null;
        setBusyAction(false);
      }
    }
  }, [
    attachments,
    claudeCfg,
    configured,
    directory,
    draft,
    loadDetail,
    localAgent?.canSend,
    localAgent?.sendHint,
    onSessionChange,
    paneId,
    sessionId,
    skills,
  ]);

  const retryLast = useCallback(async () => {
    if (retryTokenRef.current || sendTokenRef.current) return;
    if (!sessionId || !configured) return;
    const startSession = sessionId;
    const key = boardKeyFromClaudeSessionId(startSession);
    if (!key.startsWith('managed:')) {
      setRetryError({ title: translateStored('claude.retryUnsupported') });
      return;
    }
    const token = {};
    retryTokenRef.current = token;
    setRetrying(true);
    setRetryError(null);
    setActionError(null);
    try {
      await retryClaudeAgent(claudeCfg, key);
      if (latestSessionRef.current !== startSession) return;
      sessionStore.setStatus(startSession, { type: 'busy' });
      setLocalAgent((prev) => (prev ? { ...prev, status: 'busy', detail: '' } : prev));
      await loadDetail(true);
    } catch (err) {
      if (latestSessionRef.current !== startSession) return;
      const described = describeError(err);
      const unsupported =
        described.status === 404 ||
        described.status === 405 ||
        described.status === 501 ||
        /not found|unknown|unsupported|404/i.test(described.title);
      setRetryError(
        unsupported
          ? {
              title: translateStored('claude.retryUnsupported'),
              hint: translateStored('claude.retryUnsupportedHint'),
            }
          : described,
      );
    } finally {
      if (retryTokenRef.current === token) {
        retryTokenRef.current = null;
        setRetrying(false);
      }
    }
  }, [claudeCfg, configured, loadDetail, sessionId]);

  const interrupt = useCallback(async () => {
    if (!sessionId || !configured) return;
    try {
      await interruptClaudeAgent(claudeCfg, boardKeyFromClaudeSessionId(sessionId));
      await loadDetail(true);
    } catch (err) {
      setActionError(describeError(err));
    }
  }, [claudeCfg, configured, loadDetail, sessionId]);

  const replyPermission = useCallback(
    async (requestID: string, decision: PermissionDecision) => {
      if (!sessionId || !configured) return;
      try {
        await respondClaudePermission(
          claudeCfg,
          boardKeyFromClaudeSessionId(sessionId),
          requestID,
          decision === 'reject' ? 'deny' : 'allow',
        );
        permissionStore.applyReplied(sessionId, requestID);
        await loadDetail(true);
      } catch (err) {
        setActionError(describeError(err));
      }
    },
    [claudeCfg, configured, loadDetail, sessionId],
  );

  const detachSession = useCallback(() => {
    onSessionChange(paneId, null);
  }, [onSessionChange, paneId]);

  const createSessionHere = useCallback(async () => {
    if (!configured || sendTokenRef.current || retryTokenRef.current) return;
    const token = {};
    sendTokenRef.current = token;
    setBusyAction(true);
    setActionError(null);
    try {
      const spawned = await spawnClaudeAgent(claudeCfg, { cwd: directory });
      const newId = makeClaudeSessionId(spawned.key);
      if (spawned.agent) sessionStore.setInfo(claudeAgentToSessionInfo(spawned.agent));
      if (latestSessionRef.current === sessionId) {
        onSessionChange(paneId, newId);
      }
    } catch (err) {
      if (sendTokenRef.current === token) {
        setActionError(describeError(err));
      }
    } finally {
      if (sendTokenRef.current === token) {
        sendTokenRef.current = null;
        setBusyAction(false);
      }
    }
  }, [claudeCfg, configured, directory, onSessionChange, paneId, sessionId]);

  const syncMessages = useCallback(async () => {
    await loadDetail(true);
  }, [loadDetail]);

  return {
    view,
    meta,
    busy,
    busySince,
    phase,
    claudeAgent: localAgent,
    isDeleted: false,
    agents: [],
    models: [],
    providers: [],
    catalogLoaded: configured,
    selectedAgent: '',
    selectAgent: (_id: string) => undefined,
    selectedModelKey: '',
    selectModel: (_key: string) => undefined,
    draft,
    setDraft,
    attachments,
    addFiles,
    removeAttachment,
    send,
    interrupt,
    retryLast,
    retrying,
    retryError,
    detachSession,
    createSessionHere,
    pendingPermissions,
    replyPermission,
    pendingForms: [],
    replyForm: async (_formID: string, _answer: Record<string, string | number | boolean | string[]>) => undefined,
    cancelForm: async (_formID: string) => undefined,
    canSend: localAgent ? localAgent.canSend !== false : true,
    sendHint: localAgent?.sendHint ?? null,
    actionError,
    busyAction,
    syncMessages,
    composerSkills: skills,
  };
}
