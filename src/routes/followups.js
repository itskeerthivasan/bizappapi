/**
 * Donor followups + reminders
 */
const router = require('express').Router()
const { body, validationResult } = require('express-validator')
const { query } = require('../db/index')
const { requireAuth, requireTenant } = require('../middleware/auth')

router.use(requireAuth, requireTenant)

// ── Followups ─────────────────────────────────────────────────────────────

router.get('/', async (req, res) => {
  const { donorId } = req.query
  let sql = 'SELECT * FROM donor_followups WHERE tenant_id = $1'
  const params = [req.user.tenantId]
  if (donorId) { params.push(donorId); sql += ` AND donor_id = $${params.length}` }
  sql += ' ORDER BY created_at DESC'
  const { rows } = await query(sql, params)
  res.json(rows)
})

router.post('/',
  body('donorId').notEmpty(),
  body('type').isIn(['call','visit','email','whatsapp','meeting','other']),
  body('outcome').isIn(['connected','no-answer','busy','completed','not-reachable']),
  async (req, res) => {
    const errs = validationResult(req)
    if (!errs.isEmpty()) return res.status(400).json({ errors: errs.array() })

    const d = req.body
    const { rows: [f] } = await query(
      `INSERT INTO donor_followups (tenant_id, donor_id, type, outcome, note, next_followup_date, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
      [req.user.tenantId, d.donorId, d.type, d.outcome,
       d.note||'', d.nextFollowupDate||null, req.user.name]
    )
    // Increment contact attempts
    await query(
      'UPDATE donors SET contact_attempts = contact_attempts + 1, updated_at = NOW() WHERE id = $1',
      [d.donorId]
    )
    res.status(201).json(f)
  }
)

router.delete('/:id', async (req, res) => {
  const { rows } = await query(
    'DELETE FROM donor_followups WHERE id = $1 AND tenant_id = $2 RETURNING id',
    [req.params.id, req.user.tenantId]
  )
  if (!rows[0]) return res.status(404).json({ error: 'Followup not found' })
  res.json({ deleted: true })
})

// ── Reminders ─────────────────────────────────────────────────────────────

router.get('/reminders', async (req, res) => {
  const { donorId } = req.query
  let sql = 'SELECT * FROM donor_reminders WHERE tenant_id = $1'
  const params = [req.user.tenantId]
  if (donorId) { params.push(donorId); sql += ` AND donor_id = $${params.length}` }
  sql += ' ORDER BY date ASC'
  const { rows } = await query(sql, params)
  res.json(rows)
})

router.post('/reminders',
  body('donorId').notEmpty(),
  body('type').isIn(['birthday','anniversary','call','meeting','donation-followup','custom']),
  body('title').trim().notEmpty(),
  body('date').isISO8601(),
  async (req, res) => {
    const errs = validationResult(req)
    if (!errs.isEmpty()) return res.status(400).json({ errors: errs.array() })

    const d = req.body
    const { rows: [r] } = await query(
      `INSERT INTO donor_reminders (tenant_id, donor_id, type, title, date, note)
       VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
      [req.user.tenantId, d.donorId, d.type, d.title, d.date, d.note||null]
    )
    res.status(201).json(r)
  }
)

router.patch('/reminders/:id', async (req, res) => {
  const allowed = ['completed','date','note','title']
  const fields  = Object.keys(req.body).filter(k => allowed.includes(k))
  const sets    = fields.map((f, i) => `${f} = $${i + 3}`)
  const { rows } = await query(
    `UPDATE donor_reminders SET ${sets.join(', ')} WHERE id = $1 AND tenant_id = $2 RETURNING *`,
    [req.params.id, req.user.tenantId, ...fields.map(f => req.body[f])]
  )
  if (!rows[0]) return res.status(404).json({ error: 'Reminder not found' })
  res.json(rows[0])
})

router.delete('/reminders/:id', async (req, res) => {
  const { rows } = await query(
    'DELETE FROM donor_reminders WHERE id = $1 AND tenant_id = $2 RETURNING id',
    [req.params.id, req.user.tenantId]
  )
  if (!rows[0]) return res.status(404).json({ error: 'Reminder not found' })
  res.json({ deleted: true })
})

module.exports = router
