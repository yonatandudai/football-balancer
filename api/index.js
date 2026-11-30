// Vercel serverless entry. vercel.json rewrites /api/* here; Hono routes on
// the original URL.
import { handle } from '@hono/node-server/vercel'
import { createApp } from '../server/app.js'
import { createNeonDb } from '../server/db/neon.js'

export default handle(createApp({ db: createNeonDb() }))
