const router = require('express').Router()
const { body, query: qv, validationResult } = require('express-validator')
const { query } = require('../db/index')
const { requireAuth, requireTenant } = require('../middleware/auth')

router.use(requireAuth, requireTenant)

const toSnake = obj => Object.fromEntries(
  Object.entries(obj).map(([k, v]) => [k.replace(/([A-Z])/g, c => '_' + c.toLowerCase()), v])
)

// Auto-generate next donor number for this tenant
async function nextDonorNo(tenantId) {
  const { rows } = await query(
    `SELECT donor_no FROM donors WHERE tenant_id = $1 ORDER BY created_at DESC LIMIT 1`,
    [tenantId]
  )
  if (!rows[0]) return 'DON-001'
  const n = parseInt(rows[0].donor_no.split('-')[1] ?? '0') + 1
  return `DON-${String(n).padStart(3, '0')}`
}

// ── GET /api/donors ───────────────────────────────────────────────────────
router.get('/', async (req, res) => {
  const { search, status } = req.query
  let sql = `SELECT * FROM donors WHERE tenant_id = $1`
  const params = [req.user.tenantId]

  if (status && status !== 'all') {
    params.push(status)
    sql += ` AND status = $${params.length}`
  }
  if (search) {
    params.push(`%${search}%`)
    sql += ` AND (name ILIKE $${params.length} OR phone ILIKE $${params.length} OR organization ILIKE $${params.length})`
  }
  sql += ' ORDER BY updated_at DESC'

  const { rows } = await query(sql, params)
  res.json(rows)
})

// ── GET /api/donors/:id ───────────────────────────────────────────────────
router.get('/:id', async (req, res) => {
  const { rows } = await query(
    'SELECT * FROM donors WHERE id = $1 AND tenant_id = $2',
    [req.params.id, req.user.tenantId]
  )
  if (!rows[0]) return res.status(404).json({ error: 'Donor not found' })
  res.json(rows[0])
})

// ── POST /api/donors ──────────────────────────────────────────────────────
router.post('/',
  body('name').trim().notEmpty(),
  body('phone').trim().notEmpty(),
  body('type').isIn(['individual','corporate','trust','government']),
  body('status').isIn(['active','inactive','closed','prospect']),
  async (req, res) => {
    const errs = validationResult(req)
    if (!errs.isEmpty()) return res.status(400).json({ errors: errs.array() })

    const donorNo = await nextDonorNo(req.user.tenantId)
    const d = req.body
    const { rows: [donor] } = await query(
      `INSERT INTO donors
         (tenant_id, donor_no, name, email, phone, organization, type, status,
          address, district, birthday, anniversary, next_meetup, notes, tags)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)
       RETURNING *`,
      [req.user.tenantId, donorNo, d.name, d.email||null, d.phone,
       d.organization||null, d.type, d.status,
       d.address||null, d.district||null,
       d.birthday||null, d.anniversary||null, d.nextMeetup||null,
       d.notes||null, d.tags ?? []]
    )
    res.status(201).json(donor)
  }
)

// ── PATCH /api/donors/:id ─────────────────────────────────────────────────
router.patch('/:id', async (req, res) => {
  const allowed = ['name','email','phone','organization','type','status','address',
                   'district','birthday','anniversary','next_meetup','notes','tags',
                   'total_donated','donation_count','last_donation_date','contact_attempts']
  const body   = toSnake(req.body)
  const fields  = Object.keys(body).filter(k => allowed.includes(k))
  if (!fields.length) return res.status(400).json({ error: 'No valid fields' })

  const sets   = fields.map((f, i) => `${f} = $${i + 3}`)
  const values = fields.map(f => body[f])

  const { rows } = await query(
    `UPDATE donors SET ${sets.join(', ')}, updated_at = NOW()
     WHERE id = $1 AND tenant_id = $2 RETURNING *`,
    [req.params.id, req.user.tenantId, ...values]
  )
  if (!rows[0]) return res.status(404).json({ error: 'Donor not found' })
  res.json(rows[0])
})

// ── DELETE /api/donors/:id ────────────────────────────────────────────────
router.delete('/:id', async (req, res) => {
  const { rows } = await query(
    'DELETE FROM donors WHERE id = $1 AND tenant_id = $2 RETURNING id',
    [req.params.id, req.user.tenantId]
  )
  if (!rows[0]) return res.status(404).json({ error: 'Donor not found' })
  res.json({ deleted: true })
})

// ── GET /api/donors/:id/donations ─────────────────────────────────────────
router.get('/:id/donations', async (req, res) => {
  const { rows } = await query(
    'SELECT * FROM donations WHERE donor_id = $1 AND tenant_id = $2 ORDER BY date DESC',
    [req.params.id, req.user.tenantId]
  )
  res.json(rows)
})

// ── GET /api/donors/:id/followups ─────────────────────────────────────────
router.get('/:id/followups', async (req, res) => {
  const { rows } = await query(
    'SELECT * FROM donor_followups WHERE donor_id = $1 AND tenant_id = $2 ORDER BY created_at DESC',
    [req.params.id, req.user.tenantId]
  )
  res.json(rows)
})

// ── GET /api/donors/:id/reminders ─────────────────────────────────────────
router.get('/:id/reminders', async (req, res) => {
  const { rows } = await query(
    'SELECT * FROM donor_reminders WHERE donor_id = $1 AND tenant_id = $2 ORDER BY date ASC',
    [req.params.id, req.user.tenantId]
  )
  res.json(rows)
})

module.exports = router
