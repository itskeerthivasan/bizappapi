const express = require('express')
const cors    = require('cors')
const helmet  = require('helmet')
const config  = require('./config')

const app = express()

// ── Middleware ────────────────────────────────────────────────────────────────
app.use(helmet())
app.use(cors({
  origin: config.frontendUrl,
  credentials: true,
}))
app.use(express.json({ limit: '2mb' }))
app.use(express.urlencoded({ extended: true }))

// ── Health check ──────────────────────────────────────────────────────────────
app.get('/health', (req, res) => res.json({ status: 'ok', env: config.nodeEnv }))

// ── Public routes (no auth) ───────────────────────────────────────────────────
const { publicRouter } = require('./routes/campaigns')
app.use('/api/public/campaigns', publicRouter)

// ── Auth ──────────────────────────────────────────────────────────────────────
app.use('/api/auth', require('./routes/auth'))

// ── Super Admin ───────────────────────────────────────────────────────────────
app.use('/api/admin', require('./routes/admin'))

// ── NGO / Tenant modules ──────────────────────────────────────────────────────
app.use('/api/donors',    require('./routes/donors'))
app.use('/api/donations', require('./routes/donations'))
app.use('/api/followups', require('./routes/followups'))
app.use('/api/customers', require('./routes/customers'))
const { router: campaignRouter } = require('./routes/campaigns')
app.use('/api/campaigns', campaignRouter)
app.use('/api/events',    require('./routes/events'))
app.use('/api/members',   require('./routes/members'))

// ── 404 ───────────────────────────────────────────────────────────────────────
app.use((req, res) => res.status(404).json({ error: `Route not found: ${req.method} ${req.path}` }))

// ── Global error handler ──────────────────────────────────────────────────────
app.use((err, req, res, _next) => {
  console.error('[ERROR]', err)
  if (err.code === '23505') return res.status(409).json({ error: 'A record with this value already exists' })
  if (err.code === '23503') return res.status(409).json({ error: 'Related record not found' })
  res.status(500).json({ error: config.nodeEnv === 'development' ? err.message : 'Internal server error' })
})

// ── Start ─────────────────────────────────────────────────────────────────────
app.listen(config.port, () => {
  console.log(`\n🚀 BizFlow API running on http://localhost:${config.port}`)
  console.log(`   Environment: ${config.nodeEnv}`)
  console.log(`   Frontend:    ${config.frontendUrl}\n`)
})

module.exports = app
