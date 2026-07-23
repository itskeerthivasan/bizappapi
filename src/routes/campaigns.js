const router = require('express').Router()
const { body, validationResult } = require('express-validator')
const { query } = require('../db/index')
const { requireAuth, requireTenant } = require('../middleware/auth')

// Public route — no auth needed
const publicRouter = require('express').Router()

// ── Public: lookup campaign by slug ───────────────────────────────────────
publicRouter.get('/slug/:slug', async (req, res) => {
  const { rows: [c] } = await query(
    `SELECT c.*, t.name AS tenant_name, t.logo_url AS tenant_logo
     FROM campaigns c
     JOIN tenants t ON t.id = c.tenant_id
     WHERE c.slug = $1`,
    [req.params.slug]
  )
  if (!c) return res.status(404).json({ error: 'Campaign not found' })
  res.json(c)
})

// ── Public: submit registration ───────────────────────────────────────────
publicRouter.post('/slug/:slug/register', async (req, res) => {
  const { rows: [c] } = await query(
    'SELECT id, tenant_id, status FROM campaigns WHERE slug = $1',
    [req.params.slug]
  )
  if (!c) return res.status(404).json({ error: 'Campaign not found' })
  if (c.status === 'closed') return res.status(400).json({ error: 'Registration is closed' })

  const { rows: [reg] } = await query(
    `INSERT INTO campaign_registrations (campaign_id, tenant_id, responses)
     VALUES ($1, $2, $3) RETURNING *`,
    [c.id, c.tenant_id, req.body.responses ?? {}]
  )

  // Bump registered count on linked event if any
  await query(
    `UPDATE ngo_events SET registered = registered + 1
     WHERE registration_slug = $1`,
    [req.params.slug]
  )

  res.status(201).json(reg)
})

// ── Protected routes ───────────────────────────────────────────────────────
router.use(requireAuth, requireTenant)

function randomSlug() {
  const chars = 'abcdefghijklmnopqrstuvwxyz0123456789'
  return Array.from({ length: 12 }, () => chars[Math.floor(Math.random() * chars.length)]).join('')
}

router.get('/', async (req, res) => {
  const { rows } = await query(
    'SELECT * FROM campaigns WHERE tenant_id = $1 ORDER BY created_at DESC',
    [req.user.tenantId]
  )
  res.json(rows)
})

router.get('/:id/registrations', async (req, res) => {
  const { rows } = await query(
    `SELECT cr.* FROM campaign_registrations cr
     JOIN campaigns c ON c.id = cr.campaign_id
     WHERE c.id = $1 AND c.tenant_id = $2
     ORDER BY cr.submitted_at DESC`,
    [req.params.id, req.user.tenantId]
  )
  res.json(rows)
})

router.post('/',
  body('title').trim().notEmpty(),
  async (req, res) => {
    const errs = validationResult(req)
    if (!errs.isEmpty()) return res.status(400).json({ errors: errs.array() })

    const d   = req.body
    const slug = randomSlug()
    const { rows: [c] } = await query(
      `INSERT INTO campaigns
         (tenant_id, tenant_name, owner_email, color, slug, title, description,
          event_date, location, closes_at, status, fields)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING *`,
      [req.user.tenantId, req.tenant.name, d.ownerEmail||null,
       d.color||null, slug, d.title, d.description||null,
       d.eventDate||null, d.location||null, d.closesAt||null,
       d.status||'active', JSON.stringify(d.fields ?? [])]
    )
    res.status(201).json(c)
  }
)

router.patch('/:id', async (req, res) => {
  const allowed = ['title','description','event_date','location','closes_at',
                   'status','fields','color','slug','owner_email']
  const fields  = Object.keys(req.body).filter(k => allowed.includes(k))
  if (!fields.length) return res.status(400).json({ error: 'No valid fields' })

  const sets   = fields.map((f, i) => `${f} = $${i + 3}`)
  const values = fields.map(f => {
    const v = req.body[f]
    return f === 'fields' ? JSON.stringify(v) : v
  })

  const { rows } = await query(
    `UPDATE campaigns SET ${sets.join(', ')}, updated_at = NOW()
     WHERE id = $1 AND tenant_id = $2 RETURNING *`,
    [req.params.id, req.user.tenantId, ...values]
  )
  if (!rows[0]) return res.status(404).json({ error: 'Campaign not found' })
  res.json(rows[0])
})

router.delete('/:id', async (req, res) => {
  const { rows } = await query(
    'DELETE FROM campaigns WHERE id = $1 AND tenant_id = $2 RETURNING id',
    [req.params.id, req.user.tenantId]
  )
  if (!rows[0]) return res.status(404).json({ error: 'Campaign not found' })
  res.json({ deleted: true })
})

module.exports = { router, publicRouter }
