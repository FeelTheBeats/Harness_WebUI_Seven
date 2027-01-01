// Single fan-out point for the one global SSE stream.
// Routing key is always data.sessionID (present on every session.* and
// permission.* event in v2.6.7). Durable content events don't patch messages
// directly — they bump needsSync and the owning pane re-pulls message.list
// (authoritative), which also heals any missed ephemeral deltas.

import type { FormInfo, OpenCodeEvent, PermissionRequest } from '@opencode/client/promise';

import { sessionIdOfEvent } from '../api/events';
import { formStore } from './formStore';
import { messageStore } from './messageStore';
import { permissionStore } from './permissionStore';
import { sessionStore } from './sessionStore';

// Durable events after which persisted messages may have changed.
const SYNC_EVENT_TYPES = new Set([
  'session.text.ended',
  'session.reasoning.ended',
  'session.tool.called',
  'session.tool.durable',
  'session.tool.success',
  'session.tool.failed',
  'session.step.ended',
  'session.step.failed',
  'session.execution.succeeded',
  'session.execution.failed',
  'session.execution.interrupted',
  'session.message.content.updated',
  'session.revert.committed',
  'session.inbox.enqueued',
  'session.inbox.delivered',
  'session.inbox.cancelled',
  'session.inbox.delivery.changed',
  'session.compaction.ended',
  'session.compaction.failed',
  'session.shell.ended',
  'session.skill.activated',
  'session.synthetic',
  'session.created',
  'session.deleted',
  'session.retry.scheduled',
]);

interface EventData {
  sessionID?: string;
  assistantMessageID?: string;
  ordinal?: number;
  delta?: string;
  id?: string;
  name?: string;
  requestID?: string;
  title?: string;
  agent?: string;
  model?: { id: string; providerID: string; variant?: string };
  location?: { directory?: string };
  status?: { type?: string; message?: string };
}

function asData(event: OpenCodeEvent): EventData {
  return (event as { data?: EventData }).data ?? {};
}

export function applyServerEvent(event: OpenCodeEvent): void {
  const type = event.type as string;
  const data = asData(event);
  const sessionID = sessionIdOfEvent(event);

  switch (type) {
    case 'server.connected':
      return;
    case 'permission.asked': {
      // data IS the PermissionRequest (its id field carries the request id).
      if (sessionID) {
        permissionStore.applyAsked(event.data as unknown as PermissionRequest);
        sessionStore.setPhase(sessionID, { kind: 'permission' });
      }
      return;
    }
    case 'permission.replied': {
      if (sessionID && data.requestID) {
        permissionStore.applyReplied(sessionID, data.requestID);
        sessionStore.setPhase(sessionID, { kind: 'waiting' });
      }
      return;
    }
    case 'form.created': {
      // data.form carries the full FormInfo (incl. sessionID); the
      // top-level data.sessionID is absent on this event.
      const form = (data as unknown as { form?: FormInfo }).form;
      if (form) {
        formStore.applyCreated(form);
        sessionStore.setPhase(form.sessionID, { kind: 'waiting' });
      }
      return;
    }
    case 'form.replied':
    case 'form.cancelled': {
      const sid = data.sessionID ?? sessionID;
      if (sid && data.id) {
        formStore.applySettled(sid, data.id);
        sessionStore.setPhase(sid, { kind: 'waiting' });
      }
      return;
    }
    case 'session.status': {
      if (!sessionID) return;
      const statusType = data.status?.type;
      if (statusType === 'busy') sessionStore.setStatus(sessionID, { type: 'busy' });
      else if (statusType === 'retry') {
        sessionStore.setStatus(sessionID, { type: 'retry', message: data.status?.message ?? '' });
        sessionStore.setPhase(sessionID, { kind: 'retry' });
      } else sessionStore.setStatus(sessionID, { type: 'idle' });
      return;
    }
    case 'session.idle': {
      if (sessionID) sessionStore.setStatus(sessionID, { type: 'idle' });
      return;
    }
    case 'session.renamed': {
      if (sessionID && data.title) sessionStore.setTitle(sessionID, data.title);
      return;
    }
    case 'session.moved': {
      if (sessionID && data.location?.directory) sessionStore.setDirectory(sessionID, data.location.directory);
      return;
    }
    case 'session.agent.selected': {
      if (sessionID && data.agent) sessionStore.setAgent(sessionID, data.agent);
      return;
    }
    case 'session.model.selected': {
      if (sessionID && data.model) sessionStore.setModel(sessionID, data.model);
      return;
    }
    case 'session.deleted': {
      if (!sessionID) return;
      sessionStore.markDeleted(sessionID);
      permissionStore.clearSession(sessionID);
      formStore.clearSession(sessionID);
      messageStore.clearSession(sessionID);
      return;
    }
    case 'session.text.delta': {
      if (sessionID && data.assistantMessageID && typeof data.ordinal === 'number' && data.delta) {
        messageStore.appendLive(sessionID, data.assistantMessageID, data.ordinal, 'text', data.delta);
        sessionStore.setPhase(sessionID, { kind: 'generating' });
      }
      return;
    }
    case 'session.text.started': {
      if (sessionID) sessionStore.setPhase(sessionID, { kind: 'generating' });
      return;
    }
    case 'session.reasoning.delta': {
      if (sessionID && data.assistantMessageID && typeof data.ordinal === 'number' && data.delta) {
        messageStore.appendLive(sessionID, data.assistantMessageID, data.ordinal, 'reasoning', data.delta);
        sessionStore.setPhase(sessionID, { kind: 'thinking' });
      }
      return;
    }
    case 'session.reasoning.started': {
      if (sessionID) sessionStore.setPhase(sessionID, { kind: 'thinking' });
      return;
    }
    case 'session.tool.input.started': {
      if (sessionID) sessionStore.setPhase(sessionID, { kind: 'tool', tool: data.name || 'tool' });
      return;
    }
    case 'session.tool.called': {
      if (sessionID) sessionStore.setPhase(sessionID, { kind: 'tool' });
      return;
    }
    case 'session.retry.scheduled': {
      if (sessionID) {
        sessionStore.setStatus(sessionID, { type: 'retry', message: '' });
        sessionStore.setPhase(sessionID, { kind: 'retry' });
      }
      break;
    }
    case 'session.text.ended': {
      if (sessionID && data.assistantMessageID && typeof data.ordinal === 'number') {
        messageStore.clearLive(sessionID, data.assistantMessageID, 'text');
      }
      break;
    }
    case 'session.reasoning.ended': {
      if (sessionID && data.assistantMessageID && typeof data.ordinal === 'number') {
        messageStore.clearLive(sessionID, data.assistantMessageID, 'reasoning');
      }
      break;
    }
    case 'session.execution.started': {
      // The server emits no session.status busy/idle pair for an execution
      // (verified against v2.6.7); execution.started is the busy signal.
      if (sessionID) {
        sessionStore.setStatus(sessionID, { type: 'busy' });
        sessionStore.setPhase(sessionID, { kind: 'waiting' });
      }
      return;
    }
    case 'session.execution.succeeded':
    case 'session.execution.interrupted': {
      if (sessionID) {
        sessionStore.setStatus(sessionID, { type: 'idle' });
        messageStore.clearLive(sessionID, null, null);
      }
      break;
    }
    case 'session.execution.failed': {
      if (sessionID) {
        sessionStore.setStatus(sessionID, { type: 'idle' });
        messageStore.clearLive(sessionID, null, null);
      }
      break;
    }
    case 'session.metadata.updated': {
      // Metadata is refreshed through durable snapshot pull; keep existing
      // store fields and let the owning view resync via messages/session list.
      break;
    }
    default:
      break;
  }

  if (sessionID && SYNC_EVENT_TYPES.has(type)) {
    messageStore.requestSync(sessionID);
  }
}
