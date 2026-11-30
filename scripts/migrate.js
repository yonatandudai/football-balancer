// Apply the schema to the production database:
//   DATABASE_URL=postgres://... npm run db:migrate
import { createNeonDb } from '../server/db/neon.js'
import { SCHEMA_STATEMENTS } from '../server/schema.js'

const db = createNeonDb()
for (const statement of SCHEMA_STATEMENTS) {
  await db.query(statement)
  console.log('✓', statement.split('\n')[0])
}
console.log('Schema is up to date.')
