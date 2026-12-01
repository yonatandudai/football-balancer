// Production database: Neon serverless Postgres over HTTP. Each query is one
// stateless HTTPS request, which suits short-lived serverless functions (no
// connection pool to exhaust). The trade-off is no interactive transactions,
// so every write the API does is a single (CTE) statement.
import { neon } from '@neondatabase/serverless'

// The Vercel ↔ Neon integration sets DATABASE_URL; POSTGRES_URL is a fallback
// some setups use instead.
export const databaseUrl = () => process.env.DATABASE_URL || process.env.POSTGRES_URL

export function createNeonDb(url = databaseUrl()) {
  let sql
  return {
    query: (text, params = []) => {
      if (!sql) {
        if (!url) throw new Error('DATABASE_URL is not set')
        sql = neon(url)
      }
      return sql.query(text, params)
    },
  }
}
