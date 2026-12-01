// Applies the (idempotent) schema to the production database.
// Runs automatically as part of every Vercel build (see vercel.json), where
// the Neon integration provides DATABASE_URL — so the connection string never
// has to leave Vercel. Can also be run by hand: DATABASE_URL=... npm run db:migrate
import { createNeonDb, databaseUrl } from '../server/db/neon.js'
import { SCHEMA_STATEMENTS } from '../server/schema.js'

if (!databaseUrl()) {
  console.warn('⚠ No DATABASE_URL — skipping migration (the API will not work until a database is connected).')
  process.exit(0)
}

const db = createNeonDb()
for (const statement of SCHEMA_STATEMENTS) {
  await db.query(statement)
  console.log('✓', statement.split('\n')[0])
}
console.log('Schema is up to date.')
