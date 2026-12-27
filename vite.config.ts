import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// Dev proxy: browser calls same-origin /api, Vite forwards to the official
// `opencode serve` process (default http://127.0.0.1:4096). Override with
// OPENCODE_SERVER_URL. NOTE: a running background *service* instance listens
// on a dynamic port — discover it via `opencode service status` and point
// OPENCODE_SERVER_URL there (service mode requires auth, wired in Phase 1).
// Production builds talk to the API base directly (Phase 1).
const serverTarget = process.env.OPENCODE_SERVER_URL ?? 'http://127.0.0.1:4096'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: serverTarget,
        changeOrigin: true,
      },
    },
  },
})
