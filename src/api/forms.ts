// Session form operations. The agent's `question` tool (and other
// agent-initiated prompts) blocks on a form: the server emits
// `form.created`, and the tool call stays running until someone replies
// (`POST .../form/:formID/reply`) or cancels it. Without a reply the
// session is stuck forever, so the dashboard must surface these like
// permission requests.

import type { FormInfo } from '@opencode/client/promise';

import type { ServerConfig } from '../lib/connection';
import { getClient } from './client';

export type FormAnswerInput = Record<string, string | number | boolean | string[]>;

/** Pending forms for one session (SDK unwraps `{data}`). */
export async function listSessionForms(
  cfg: ServerConfig,
  sessionID: string,
): Promise<FormInfo[]> {
  return getClient(cfg).session.form.list({ sessionID });
}

/** Answer a pending form; unblocks the waiting tool call. */
export async function replyToForm(
  cfg: ServerConfig,
  sessionID: string,
  formID: string,
  answer: FormAnswerInput,
): Promise<void> {
  await getClient(cfg).session.form.reply({ sessionID, formID, answer });
}

/** Cancel a pending form; the waiting tool call fails with `message`. */
export async function cancelForm(
  cfg: ServerConfig,
  sessionID: string,
  formID: string,
  message?: string,
): Promise<void> {
  await getClient(cfg).session.form.cancel({ sessionID, formID, message });
}
