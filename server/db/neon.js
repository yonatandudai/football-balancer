// Production database: Neon serverless Postgres over HTTP. Each query is one
// stateless HTTPS request, which suits short-lived serverless functions (no
// connection pool to exhaust). The trade-off is no interactive transactions,
// so every write the API does is a single (CTE) statement.
import { neon } from '@neondatabase/serverless'

export function createNeonDb(url = process.env.DATABASE_URL) {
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
