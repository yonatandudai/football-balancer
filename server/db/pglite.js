// Embedded Postgres (WASM) for local dev and tests — same SQL as production,
// no account or Docker needed. Pass a directory to persist, omit for memory.
import { mkdirSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { SCHEMA } from '../schema.js'

export async function createPgliteDb(dataDir) {
  if (dataDir) mkdirSync(dataDir, { recursive: true })
  const pg = new PGlite(dataDir)
  await pg.exec(SCHEMA)
  return {
    query: async (text, params = []) => (await pg.query(text, params)).rows,
    close: () => pg.close(),
  }
}
