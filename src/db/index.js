const { Pool } = require('pg')
const config = require('../config')

const pool = new Pool(config.db)

pool.on('connect', () => {
  if (config.nodeEnv === 'development') console.log('[DB] Connected to PostgreSQL')
})

pool.on('error', (err) => {
  console.error('[DB] Unexpected error:', err)
  process.exit(1)
})

/**
 * Execute a query with optional params.
 * Returns the full pg Result object.
 */
async function query(text, params) {
  const start = Date.now()
  const res = await pool.query(text, params)
  if (config.nodeEnv === 'development') {
    console.log(`[DB] ${text.slice(0, 60).replace(/\s+/g, ' ')} (${Date.now() - start}ms)`)
  }
  return res
}

module.exports = { pool, query }
