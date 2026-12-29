import { execFileSync } from 'node:child_process'
import { statfsSync } from 'node:fs'
import { cpus, freemem, loadavg, totalmem, uptime } from 'node:os'

import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

// Dev proxy: browser calls same-origin /api, Vite forwards to the official
// `opencode serve` process (default http://127.0.0.1:4096). Override with
// OPENCODE_SERVER_URL. NOTE: a running background *service* instance listens
// on a dynamic port — discover it via `opencode service status` and point
// OPENCODE_SERVER_URL there (service mode requires auth, wired in Phase 1).
// Production builds talk to the API base directly (Phase 1).
const serverTarget = process.env.OPENCODE_SERVER_URL ?? 'http://127.0.0.1:4096'
const DEV_PORT = 5173
const DEV_ORIGINS = new Set([`http://localhost:${DEV_PORT}`, `http://127.0.0.1:${DEV_PORT}`])

interface DiscoveredService {
  baseUrl: string
  username: string
  password: string
}

function discoverService(): DiscoveredService {
  let baseUrl = process.env.OPENCODE_SERVER_URL ?? ''
  let password = process.env.OPENCODE_PASSWORD ?? ''

  if (!baseUrl) {
    try {
      const out = execFileSync('opencode', ['service', 'status'], { encoding: 'utf8' })
      baseUrl = out.match(/https?:\/\/[^\s]+/)?.[0] ?? ''
    } catch {
      // opencode CLI unavailable — frontend falls back to manual entry.
    }
  }
  if (!password) {
    try {
      password = execFileSync('opencode', ['service', 'get', 'password'], { encoding: 'utf8' }).trim()
    } catch {
      // Leave empty; manual entry remains available.
    }
  }
  return { baseUrl, username: process.env.OPENCODE_USERNAME ?? 'opencode', password }
}

/**
 * Dev-only endpoint: GET /__seven__/service-auth
 * Lets the dashboard (and only this dashboard's own dev origin) auto-fill
 * the locally-running service's URL + password. Password is read server-side
 * and never logged. Not present in production/preview builds.
 */
function devServiceAuthPlugin(): Plugin {
  return {
    name: 'seven-dev-service-auth',
    configureServer(server) {
      const discovered = discoverService()
      // Browsers send no Origin header on same-origin GET fetches; fall back
      // to Fetch Metadata (Sec-Fetch-Site: same-origin) plus a Host check.
      // Cross-origin sites (any Origin, or Sec-Fetch-Site != same-origin)
      // and header-less non-browser calls are still rejected.
      const isAllowedDevRequest = (req: import('node:http').IncomingMessage): boolean => {
        const origin = req.headers.origin
        const allowedOrigin = origin !== undefined && DEV_ORIGINS.has(origin)
        const sameOriginFetch =
          origin === undefined && req.headers['sec-fetch-site'] === 'same-origin'
        const host = req.headers.host
        const allowedHost =
          host === `localhost:${DEV_PORT}` || host === `127.0.0.1:${DEV_PORT}`
        return allowedHost && (allowedOrigin || sameOriginFetch)
      }
      const reject = (res: import('node:http').ServerResponse) => {
        res.statusCode = 403
        res.setHeader('Content-Type', 'application/json')
        res.end(JSON.stringify({ error: 'forbidden' }))
      }
      server.middlewares.use('/__seven__/service-auth', (req, res) => {
        if (!isAllowedDevRequest(req)) {
          reject(res)
          return
        }
        res.statusCode = 200
        res.setHeader('Content-Type', 'application/json')
        res.end(JSON.stringify(discovered))
      })
      // Dev-only endpoint: GET /__seven__/host-stats — local machine
      // resources for the sidebar board (CPU load, DDR, root disk).
      server.middlewares.use('/__seven__/host-stats', (req, res) => {
        if (!isAllowedDevRequest(req)) {
          reject(res)
          return
        }
        const cores = cpus().length || 1
        const load1 = loadavg()[0] ?? 0
        const memTotal = totalmem()
        const memUsed = Math.max(0, memTotal - freemem())
        let disk: { totalBytes: number; usedBytes: number; percent: number } | null = null
        try {
          const fs = statfsSync('/')
          const total = fs.bsize * fs.blocks
          const avail = fs.bsize * fs.bavail
          disk = {
            totalBytes: total,
            usedBytes: Math.max(0, total - avail),
            percent: total > 0 ? Math.round(((total - avail) / total) * 100) : 0,
          }
        } catch {
          disk = null
        }
        res.statusCode = 200
        res.setHeader('Content-Type', 'application/json')
        res.end(
          JSON.stringify({
            cpu: { percent: Math.round((load1 / cores) * 100), load1, cores },
            memory: {
              totalBytes: memTotal,
              usedBytes: memUsed,
              percent: memTotal > 0 ? Math.round((memUsed / memTotal) * 100) : 0,
            },
            disk,
            uptimeSec: uptime(),
          }),
        )
      })
    },
  }
}

export default defineConfig({
  plugins: [react(), tailwindcss(), devServiceAuthPlugin()],
  server: {
    port: DEV_PORT,
    proxy: {
      '/api': {
        target: serverTarget,
        changeOrigin: true,
      },
    },
  },
})
