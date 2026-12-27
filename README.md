# Seven Agents Dashboard

A multi-pane web dashboard for OpenCode: run 2–4 independent agent sessions
side by side in one browser window — each pane owns its directory, model,
agent, messages, and permission approvals — against a single official
`opencode serve` process. The server is used as-is; this repo is only the
frontend (see `ARCHITECTURE_RESEARCH.md` for why, and `CODE_MAP.md` for the
file-level breakdown).

## Run

Requires Node >= 20.19 and a running OpenCode v2.6.7 server
(`@opencode/client` is pinned to 2.6.7).

```bash
npm install
npm run dev        # http://localhost:5173
```

In the connection panel enter the server URL and password:

- Standalone serve: `opencode serve --port 4096` → `http://127.0.0.1:4096`
- Shared service: `opencode service status` prints the base URL (dynamic
  port); `opencode service get password` prints its password.

Then split panes (toolbar or per-pane buttons), pick a directory per pane,
attach a recent session or just type to start a new one.

## Verify

```bash
npm run build      # typecheck + production build
npm run lint
npm run contract   # OpenAPI drift check (baseline: contract/openapi-baseline.txt)
npm run probe      # /api/info + /api/project + per-directory catalogs (no LLM calls)
node scripts/probe-sessions.mjs   # two concurrent sessions, isolation assertions (2 prompts, sessions auto-deleted)
```

## Layout

```
src/lib/         connection config/storage, polyfills (no React/SDK deps)
src/api/         SDK factory, SSE stream, location entry, session/permission/vcs operations
src/store/       messageStore, sessionStore, permissionStore, paneLayoutStore, eventRouter
src/features/    per-pane session hook
src/components/  ConnectionPanel, Dashboard, GlobalPermissionInbox, chat/ (ChatPane, MessageList, Composer, ...)
scripts/         contract checker + live probes
contract/        OpenAPI baseline (173 paths / 213 operations)
```

Design docs: `IMPLEMENTATION_PLAN.md` (phases 0–7, model dispatch),
`ARCHITECTURE_RESEARCH.md`, `CODE_MAP.md`.
