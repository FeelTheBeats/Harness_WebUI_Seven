// Phase 2/4 end-to-end probe: two sessions in different directories run
// concurrently; asserts event/message isolation between them, then deletes
// the probe sessions (pass --keep to retain them for inspection).
//
// Usage: node scripts/probe-sessions.mjs [--keep]
// Env:   OPENCODE_BASE_URL, OPENCODE_PASSWORD, OPENCODE_USERNAME (optional)
//        PROBE_DIR_A, PROBE_DIR_B override the two directories.

import { execFileSync } from 'node:child_process';
import { OpenCode } from '@opencode/client/promise';

// Node 20 lacks Promise.withResolvers (used by the client's shared event
// stream at subscribe time). Polyfill before subscribing.
if (typeof Promise.withResolvers !== 'function') {
  Promise.withResolvers = function withResolvers() {
    let resolve;
    let reject;
    const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
    return { promise, resolve, reject };
  };
}

const KEEP = process.argv.includes('--keep');
const DIR_A = process.env.PROBE_DIR_A || '/root/Lab/my_github/Seven_agents_dashboard';
const DIR_B = process.env.PROBE_DIR_B || '/root/Lab/opencode-dashboard/research/OpenCodeUI';
const TOKEN_A = 'ALPHAOK7';
const TOKEN_B = 'BETAOK7';
const TIMEOUT_MS = 180_000;

function discoverBaseUrl() {
  if (process.env.OPENCODE_BASE_URL) return process.env.OPENCODE_BASE_URL;
  try {
    const out = execFileSync('opencode', ['service', 'status'], { encoding: 'utf8' });
    const match = out.match(/https?:\/\/[^\s]+/);
    if (match) return match[0];
  } catch { /* fall through */ }
  return 'http://127.0.0.1:4096';
}

function discoverPassword() {
  if (process.env.OPENCODE_PASSWORD) return process.env.OPENCODE_PASSWORD;
  try {
    return execFileSync('opencode', ['service', 'get', 'password'], { encoding: 'utf8' }).trim();
  } catch {
    return '';
  }
}

const baseUrl = discoverBaseUrl();
const password = discoverPassword();
const username = process.env.OPENCODE_USERNAME || 'opencode';
console.log(`Base URL: ${baseUrl}`);
console.log(`Auth: Basic username=${username} (password ${password ? 'present, hidden' : 'missing'})`);
console.log(`Dir A: ${DIR_A}\nDir B: ${DIR_B}`);

const client = OpenCode.make({
  baseUrl,
  headers: password ? { Authorization: `Basic ${Buffer.from(`${username}:${password}`).toString('base64')}` } : undefined,
});

const seen = new Map(); // sessionID -> Set(event types)
const terminal = new Map(); // sessionID -> outcome
function record(event) {
  const sid = event?.data?.sessionID;
  if (typeof sid !== 'string') return;
  if (!seen.has(sid)) seen.set(sid, new Set());
  seen.get(sid).add(event.type);
  if (event.type.startsWith('session.execution.')) terminal.set(sid, event.type);
}

const abort = new AbortController();
const streamDone = (async () => {
  try {
    for await (const event of client.event.subscribe({ signal: abort.signal })) record(event);
  } catch {
    // aborted at the end or server closed the stream — handled by polling fallback
  }
})();

async function userTexts(sessionID) {
  const out = await client.message.list({ sessionID, limit: 50, order: 'desc' });
  return out.data.filter((m) => m.type === 'user').map((m) => m.text ?? '');
}

async function assistantTexts(sessionID) {
  const out = await client.message.list({ sessionID, limit: 50, order: 'desc' });
  const texts = [];
  for (const m of out.data) {
    if (m.type !== 'assistant') continue;
    for (const part of m.content ?? []) if (part.type === 'text') texts.push(part.text);
  }
  return texts;
}

let sessionA;
let sessionB;
let failures = 0;
function check(label, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? ` — ${detail}` : ''}`);
  if (!ok) failures += 1;
}

try {
  const info = await client.server.info();
  console.log(`Server: v${info.version}`);

  sessionA = await client.session.create({ location: { directory: DIR_A }, title: 'probe-A' });
  sessionB = await client.session.create({ location: { directory: DIR_B }, title: 'probe-B' });
  console.log(`Session A: ${sessionA.id}\nSession B: ${sessionB.id}`);
  check('sessions created in different directories',
    sessionA.location?.directory === DIR_A && sessionB.location?.directory === DIR_B,
    `A=${sessionA.location?.directory} B=${sessionB.location?.directory}`);

  await Promise.all([
    client.session.prompt({ sessionID: sessionA.id, text: `Reply with exactly: ${TOKEN_A}` }),
    client.session.prompt({ sessionID: sessionB.id, text: `Reply with exactly: ${TOKEN_B}` }),
  ]);
  console.log('Both prompts queued concurrently; waiting for completion…');

  const deadline = Date.now() + TIMEOUT_MS;
  while (Date.now() < deadline) {
    if (terminal.get(sessionA.id)?.includes('succeeded') && terminal.get(sessionB.id)?.includes('succeeded')) break;
    // Fallback: many runs finish an execution without us catching its terminal event.
    if (Date.now() % 5 < 1) {
      try {
        const active = await client.session.active();
        if (!active[sessionA.id] && !active[sessionB.id]) {
          const [ta, tb] = await Promise.all([assistantTexts(sessionA.id), assistantTexts(sessionB.id)]);
          if (ta.length && tb.length) break;
        }
      } catch { /* keep waiting */ }
    }
    await new Promise((r) => setTimeout(r, 1000));
  }

  const [usersA, usersB, asstA, asstB] = await Promise.all([
    userTexts(sessionA.id), userTexts(sessionB.id),
    assistantTexts(sessionA.id), assistantTexts(sessionB.id),
  ]);
  console.log(`A user msgs: ${JSON.stringify(usersA)}`);
  console.log(`B user msgs: ${JSON.stringify(usersB)}`);
  console.log(`A assistant snippets: ${JSON.stringify(asstA.map((t) => t.slice(0, 60)))}`);
  console.log(`B assistant snippets: ${JSON.stringify(asstB.map((t) => t.slice(0, 60)))}`);

  check('A received only its own prompt', usersA.some((t) => t.includes(TOKEN_A)) && !usersA.some((t) => t.includes(TOKEN_B)));
  check('B received only its own prompt', usersB.some((t) => t.includes(TOKEN_B)) && !usersB.some((t) => t.includes(TOKEN_A)));
  check('A assistant answered with its token', asstA.some((t) => t.includes(TOKEN_A)), asstA.join(' ').slice(0, 80));
  check('B assistant answered with its token', asstB.some((t) => t.includes(TOKEN_B)), asstB.join(' ').slice(0, 80));
  check('events observed for both sessions',
    (seen.get(sessionA.id)?.size ?? 0) > 0 && (seen.get(sessionB.id)?.size ?? 0) > 0,
    `A types=${[...(seen.get(sessionA.id) ?? [])].length} B types=${[...(seen.get(sessionB.id) ?? [])].length}`);
  check('execution terminal events',
    String(terminal.get(sessionA.id) ?? '').includes('succeeded') && String(terminal.get(sessionB.id) ?? '').includes('succeeded'),
    `A=${terminal.get(sessionA.id)} B=${terminal.get(sessionB.id)}`);

  const interruptResult = await client.session.interrupt({ sessionID: sessionA.id }).catch((e) => ({ error: e.message }));
  console.log(`Interrupt (idle session A): ${JSON.stringify(interruptResult)}`);
} catch (err) {
  console.error(`Probe failed: ${err?.message ?? err}`);
  failures += 1;
} finally {
  abort.abort();
  await streamDone.catch(() => undefined);
  if (!KEEP) {
    for (const s of [sessionA, sessionB]) {
      if (s) await client.session.remove({ sessionID: s.id }).catch(() => undefined);
    }
    console.log('Probe sessions deleted.');
  } else {
    console.log('--keep: probe sessions retained.');
  }
}

console.log(failures === 0 ? 'RESULT: OK' : `RESULT: ${failures} failure(s)`);
process.exit(failures === 0 ? 0 : 1);
