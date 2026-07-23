const router = require('express').Router()
const { body, validationResult } = require('express-validator')
const { query } = require('../db/index')
const { requireAuth, requireTenant } = require('../middleware/auth')

router.use(requireAuth, requireTenant)

const toSnake = obj => Object.fromEntries(
  Object.entries(obj).map(([k, v]) => [k.replace(/([A-Z])/g, c => '_' + c.toLowerCase()), v])
)

// ── GET /api/events ───────────────────────────────────────────────────────
router.get('/', async (req, res) => {
  const { status } = req.query
  let sql = 'SELECT * FROM ngo_events WHERE tenant_id = $1'
  const params = [req.user.tenantId]
  if (status) { params.push(status); sql += ` AND status = $${params.length}` }
  sql += ' ORDER BY date DESC'
  const { rows } = await query(sql, params)
  res.json(rows)
})

// ── POST /api/events ──────────────────────────────────────────────────────
router.post('/',
  body('title').trim().notEmpty(),
  body('type').isIn(['blood-donation','medical-camp','awareness','education','fundraising','other']),
  body('date').isISO8601(),
  body('venue').trim().notEmpty(),
  async (req, res) => {
    const errs = validationResult(req)
    if (!errs.isEmpty()) return res.status(400).json({ errors: errs.array() })

    const d = req.body
    const { rows: [e] } = await query(
      `INSERT INTO ngo_events
         (tenant_id, title, type, date, venue, district, capacity, status, budget, description)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
      [req.user.tenantId, d.title, d.type, d.date, d.venue,
       d.district||null, d.capacity||100, d.status||'upcoming',
       d.budget||null, d.description||null]
    )
    res.status(201).json(e)
  }
)

// ── PATCH /api/events/:id ─────────────────────────────────────────────────
router.patch('/:id', async (req, res) => {
  const allowed = ['title','type','date','venue','district','capacity','registered',
                   'status','budget','description','registration_slug']
  const body   = toSnake(req.body)
  const fields  = Object.keys(body).filter(k => allowed.includes(k))
  if (!fields.length) return res.status(400).json({ error: 'No valid fields' })

  const sets   = fields.map((f, i) => `${f} = $${i + 3}`)
  const values = fields.map(f => body[f])

  const { rows } = await query(
    `UPDATE ngo_events SET ${sets.join(', ')}, updated_at = NOW()
     WHERE id = $1 AND tenant_id = $2 RETURNING *`,
    [req.params.id, req.user.tenantId, ...values]
  )
  if (!rows[0]) return res.status(404).json({ error: 'Event not found' })
  res.json(rows[0])
})

// ── DELETE /api/events/:id ────────────────────────────────────────────────
router.delete('/:id', async (req, res) => {
  const { rows } = await query(
    'DELETE FROM ngo_events WHERE id = $1 AND tenant_id = $2 RETURNING id',
    [req.params.id, req.user.tenantId]
  )
  if (!rows[0]) return res.status(404).json({ error: 'Event not found' })
  res.json({ deleted: true })
})

module.exports = router
