import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

// Native Node import (not Vite's bundler), so the dev API runs exactly the
// same modules Vercel runs.
const load = (file) => import(pathToFileURL(resolve(file)).href)

// In dev, serve the real API from inside the Vite server, backed by an
// embedded Postgres persisted in .data/ — one `npm run dev`, no accounts.
function devApi() {
  return {
    name: 'dev-api',
    apply: 'serve',
    async configureServer(server) {
      if (process.env.VITEST) return
      const { getRequestListener } = await import('@hono/node-server')
      const { createApp } = await load('server/app.js')
      const { createPgliteDb } = await load('server/db/pglite.js')
      const db = await createPgliteDb('./.data/pglite')
      const listener = getRequestListener(createApp({ db }).fetch)
      server.middlewares.use((req, res, next) =>
        req.url.startsWith('/api/') ? listener(req, res) : next()
      )
    },
  }
}

export default defineConfig({
  plugins: [react(), devApi()],
})
