#!/usr/bin/env node
// Phase 1 dev verification probe against a live official OpenCode server.
// Uses only Node >=20 built-ins + global fetch. Never prints password/auth header.

import { execFileSync } from 'node:child_process';

const TIMEOUT_MS = 10_000;

function stripTrailingSlash(url) {
  return url.replace(/\/+$/, '');
}

function discoverBaseUrl() {
  const fromEnv = process.env.OPENCODE_BASE_URL?.trim();
  if (fromEnv) return stripTrailingSlash(fromEnv);

  try {
    const out = execFileSync('opencode', ['service', 'status'], {
      encoding: 'utf8',
      timeout: 5_000,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const match = out.match(/https?:\/\/[^\s"'`)<>\]]+/);
    if (match) return stripTrailingSlash(match[0].replace(/[.,;]+$/, ''));
  } catch {
    // Fall through to fallback below.
  }
  return 'http://127.0.0.1:4096';
}

function discoverPassword() {
  const fromEnv = process.env.OPENCODE_PASSWORD;
  if (fromEnv) return fromEnv;

  try {
    const out = execFileSync('opencode', ['service', 'get', 'password'], {
      encoding: 'utf8',
      timeout: 5_000,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const pw = out.trim();
    if (pw) return pw;
  } catch {
    // Fall through: unauthenticated.
  }
  return undefined;
}

const baseUrl = discoverBaseUrl();
const username = process.env.OPENCODE_USERNAME || 'opencode';
const password = discoverPassword();

// Built in memory only; never logged.
const authHeader = password
  ? `Basic ${Buffer.from(`${username}:${password}`, 'utf8').toString('base64')}`
  : undefined;

function truncate(str, max = 120) {
  const s = String(str);
  return s.length > max ? `${s.slice(0, max)}...` : s;
}

function extractItems(data) {
  if (Array.isArray(data)) return data;
  if (data && Array.isArray(data.data)) return data.data;
  if (data && Array.isArray(data.items)) return data.items;
  return null;
}

function itemLabel(item) {
  if (item == null) return '(null)';
  if (typeof item !== 'object') return truncate(item, 80);
  const name =
    item.name ?? item.title ?? item.displayName ?? item.modelID ?? item.providerID;
  const id = item.id ?? item.slug;
  if (name != null && id != null && String(name) !== String(id)) {
    return truncate(`${name} (${id})`, 120);
  }
  const best = name ?? id ?? item.key;
  if (best != null) return truncate(String(best), 120);
  // Fallback: small representation of keys only.
  return `{${Object.keys(item).slice(0, 5).join(', ')}}`;
}

function summarizeInfo(data) {
  if (data == null) return 'empty body';
  if (typeof data !== 'object') return truncate(data, 120);
  const parts = [];
  for (const key of ['name', 'version', 'serverVersion', 'id']) {
    if (typeof data[key] === 'string' || typeof data[key] === 'number') {
      parts.push(`${key}=${data[key]}`);
    }
  }
  const nested = data.server ?? data.info;
  if (nested && typeof nested === 'object') {
    for (const key of ['name', 'version']) {
      if (typeof nested[key] === 'string' || typeof nested[key] === 'number') {
        parts.push(`server.${key}=${nested[key]}`);
      }
    }
  }
  const keys = Object.keys(data).slice(0, 10).join(', ');
  return parts.length ? `${parts.join(' ')} keys=[${keys}]` : `keys=[${keys}]`;
}

function summarizeProject(data) {
  const items = extractItems(data);
  if (items) {
    const first = items.slice(0, 3).map(itemLabel).join('; ');
    return `count=${items.length}${first ? ` first=[${first}]` : ''}`;
  }
  if (data && typeof data === 'object') {
    const parts = [];
    for (const key of ['id', 'name', 'directory', 'worktree']) {
      if (typeof data[key] === 'string' || typeof data[key] === 'number') {
        // directory paths are not secrets in this dev probe context
        parts.push(`${key}=${truncate(data[key], 80)}`);
      }
    }
    const keys = Object.keys(data).slice(0, 10).join(', ');
    return `${parts.join(' ')} keys=[${keys}]`.trim();
  }
  return truncate(data ?? '', 120) || 'empty body';
}

function summarizeList(data) {
  const items = extractItems(data);
  if (!items) {
    if (data && typeof data === 'object') {
      return `no data[] (keys=[${Object.keys(data).slice(0, 10).join(', ')}])`;
    }
    return truncate(data ?? '', 120) || 'empty body';
  }
  const first = items.slice(0, 3).map(itemLabel).join('; ');
  return `count=${items.length}${first ? ` first=[${first}]` : ''}`;
}

function summarizeErrorBody(text) {
  if (!text) return '';
  try {
    const parsed = JSON.parse(text);
    const msg =
      parsed?.error?.message ?? parsed?.error ?? parsed?.message ?? parsed?.title;
    if (msg != null) return ` error=${truncate(typeof msg === 'string' ? msg : JSON.stringify(msg), 200)}`;
  } catch {
    // fall through
  }
  return ` body=${truncate(text, 200)}`;
}

async function probe(path, summarize) {
  const label = `GET ${path}`;
  try {
    const headers = { Accept: 'application/json' };
    if (authHeader) headers.Authorization = authHeader;
    const res = await fetch(`${baseUrl}${path}`, {
      method: 'GET',
      headers,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const text = await res.text();
    let data;
    let parseOk = true;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      parseOk = false;
    }
    if (!res.ok) {
      console.log(`${label} -> ${res.status}${parseOk ? '' : summarizeErrorBody(text)}`);
      if (parseOk && data != null) {
        // Small sanitized error summary when JSON parsed but status failed.
        const extra = summarizeErrorBody(text);
        if (extra) console.log(`  ${extra.trim()}`);
      }
      return { ok: false, status: res.status, data: parseOk ? data : undefined };
    }
    const summary = parseOk ? summarize(data) : `non-JSON body=${truncate(text, 120)}`;
    console.log(`${label} -> ${res.status} ${summary}`);
    return { ok: true, status: res.status, data: parseOk ? data : undefined };
  } catch (err) {
    // Print only name/message — never headers or auth material.
    const name = err?.name ?? 'Error';
    const message = err?.message ?? String(err);
    console.log(`${label} -> FAILED ${name}: ${truncate(message, 300)}`);
    return { ok: false, status: 0, error: err };
  }
}

async function main() {
  console.log(`Base URL: ${baseUrl}`);
  if (!password) {
    console.warn(
      'Warning: no password found (OPENCODE_PASSWORD unset and `opencode service get password` yielded none); continuing unauthenticated — 401 responses are expected if the server requires auth.',
    );
  } else {
    console.log(`Auth: Basic username=${username} (password hidden)`);
  }

  const info = await probe('/api/info', summarizeInfo);
  const project = await probe('/api/project', summarizeProject);

  const dirs =
    process.argv.slice(2).length > 0
      ? process.argv.slice(2)
      : [process.cwd(), '/root/Lab/opencode-dashboard/research/opencode'];

  for (const dir of dirs) {
    const enc = encodeURIComponent(dir);
    console.log(`-- directory: ${dir}`);
    const a = await probe(`/api/agent?location[directory]=${enc}`, summarizeList);
    if (!a.ok) console.warn(`  warn: agent probe failed for ${dir} (status=${a.status || 'error'})`);
    const m = await probe(`/api/model?location[directory]=${enc}`, summarizeList);
    if (!m.ok) console.warn(`  warn: model probe failed for ${dir} (status=${m.status || 'error'})`);
    const p = await probe(`/api/provider?location[directory]=${enc}`, summarizeList);
    if (!p.ok) console.warn(`  warn: provider probe failed for ${dir} (status=${p.status || 'error'})`);
  }

  const mainOk = info.ok && project.ok;
  console.log(
    mainOk
      ? 'Result: /api/info and /api/project both 2xx — OK'
      : `Result: FAILED info=${info.ok} (${info.status || 'error'}) project=${project.ok} (${project.status || 'error'})`,
  );
  process.exitCode = mainOk ? 0 : 1;
}

await main();
