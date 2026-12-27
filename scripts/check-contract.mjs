#!/usr/bin/env node
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const METHODS = ['get', 'post', 'put', 'patch', 'delete'];

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.dirname(scriptDir);
const baselinePath = path.join(repoRoot, 'contract', 'openapi-baseline.txt');

function fail(message, code = 1) {
  console.error(`[check-contract] error: ${message}`);
  process.exit(code);
}

const args = process.argv.slice(2);
const unknownArgs = args.filter((arg) => arg !== '--write');
if (unknownArgs.length > 0) {
  fail(`unknown argument(s): ${unknownArgs.join(' ')} (usage: node scripts/check-contract.mjs [--write])`, 2);
}
const writeMode = args.includes('--write');

let sourceLabel = '';
let rawText = '';

if (process.env.OPENAPI_FILE) {
  const file = process.env.OPENAPI_FILE;
  sourceLabel = `OPENAPI_FILE=${file}`;
  try {
    rawText = await readFile(file, 'utf8');
  } catch (err) {
    fail(`could not read OPENAPI_FILE "${file}": ${err.message}`);
  }
  console.error(`[check-contract] source: ${sourceLabel}`);
} else {
  const serverUrl = (process.env.OPENCODE_SERVER_URL || 'http://127.0.0.1:4096').replace(/\/+$/, '');
  const url = `${serverUrl}/openapi.json`;
  const fallbackPath = path.join(
    os.homedir(),
    'Lab/opencode-dashboard/research/opencode/packages/protocol/openapi.json',
  );

  try {
    const headers = {};
    if (process.env.OPENCODE_PASSWORD) {
      const token = Buffer.from(`opencode:${process.env.OPENCODE_PASSWORD}`, 'utf8').toString('base64');
      headers.Authorization = `Basic ${token}`;
    }
    const response = await fetch(url, { headers, signal: AbortSignal.timeout(5000) });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status} ${response.statusText}`.trim());
    }
    rawText = await response.text();
    sourceLabel = url;
    console.error(`[check-contract] source: ${sourceLabel} (live)`);
  } catch (fetchErr) {
    try {
      rawText = await readFile(fallbackPath, 'utf8');
    } catch (fallbackErr) {
      fail(
        `live fetch from ${url} failed (${fetchErr.message}) and fallback file is unreadable: ${fallbackPath} (${fallbackErr.message})`,
      );
    }
    sourceLabel = fallbackPath;
    console.error(
      `[check-contract] live fetch from ${url} failed (${fetchErr.message}); source: ${sourceLabel} (fallback)`,
    );
  }
}

let doc;
try {
  doc = JSON.parse(rawText);
} catch (err) {
  fail(`failed to parse OpenAPI JSON from ${sourceLabel}: ${err.message}`);
}

if (!doc || typeof doc !== 'object' || Array.isArray(doc) || !doc.paths || typeof doc.paths !== 'object' || Array.isArray(doc.paths)) {
  fail(`invalid OpenAPI document from ${sourceLabel}: missing "paths" object`);
}

const pathNames = Object.keys(doc.paths);
const lines = [];
for (const [pathName, item] of Object.entries(doc.paths)) {
  if (!item || typeof item !== 'object') continue;
  for (const method of METHODS) {
    if (!(method in item)) continue;
    const operation = item[method];
    const operationId =
      operation && typeof operation === 'object' && operation.operationId
        ? String(operation.operationId)
        : '-';
    lines.push(`${method.toUpperCase()} ${pathName} ${operationId}`);
  }
}
lines.sort();

if (writeMode) {
  const header = [
    `# source: ${sourceLabel}`,
    `# generated: ${new Date().toISOString()}`,
    `# openapi paths: ${pathNames.length} operations: ${lines.length}`,
  ];
  try {
    await mkdir(path.dirname(baselinePath), { recursive: true });
    await writeFile(baselinePath, `${[...header, ...lines].join('\n')}\n`, 'utf8');
  } catch (err) {
    fail(`could not write baseline "${baselinePath}": ${err.message}`);
  }
  console.log(`Wrote ${baselinePath} (${pathNames.length} paths, ${lines.length} operations)`);
  process.exit(0);
}

if (!existsSync(baselinePath)) {
  console.error(`[check-contract] baseline not found: ${baselinePath}`);
  console.error('[check-contract] run with --write to create it: node scripts/check-contract.mjs --write');
  process.exit(1);
}

let baselineText;
try {
  baselineText = await readFile(baselinePath, 'utf8');
} catch (err) {
  fail(`could not read baseline "${baselinePath}": ${err.message}`);
}

const baselineLines = baselineText
  .split(/\r?\n/)
  .map((line) => line.trim())
  .filter((line) => line !== '' && !line.startsWith('#'));

const baselineSet = new Set(baselineLines);
const currentSet = new Set(lines);
const added = lines.filter((line) => !baselineSet.has(line)).sort();
const removed = baselineLines.filter((line) => !currentSet.has(line)).sort();

if (added.length === 0 && removed.length === 0) {
  console.log(`OK: contract matches baseline (${pathNames.length} paths, ${lines.length} operations)`);
  process.exit(0);
}

console.log(`Contract drift detected: ${added.length} added, ${removed.length} removed`);
for (const line of added) console.log(`+ ${line}`);
for (const line of removed) console.log(`- ${line}`);
console.error('[check-contract] if this drift is intentional, run: node scripts/check-contract.mjs --write');
process.exit(1);
