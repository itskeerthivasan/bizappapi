/**
 * Beneficiaries (customers) + their followups & spends
 */
const router = require('express').Router()
const { body, validationResult } = require('express-validator')
const { query } = require('../db/index')
const { requireAuth, requireTenant } = require('../middleware/auth')

router.use(requireAuth, requireTenant)

const toSnake = obj => Object.fromEntries(
  Object.entries(obj).map(([k, v]) => [k.replace(/([A-Z])/g, c => '_' + c.toLowerCase()), v])
)

// Bulk endpoints (must be defined BEFORE /:id routes)
router.get('/all-followups', async (req, res) => {
  const { rows } = await query(
    'SELECT * FROM beneficiary_followups WHERE tenant_id = $1 ORDER BY created_at DESC',
    [req.user.tenantId]
  )
  res.json(rows)
})

router.get('/all-spends', async (req, res) => {
  const { rows } = await query(
    'SELECT * FROM beneficiary_spends WHERE tenant_id = $1 ORDER BY date DESC',
    [req.user.tenantId]
  )
  res.json(rows)
})

async function nextCustomerNo(tenantId) {
  const { rows } = await query(
    `SELECT customer_no FROM customers WHERE tenant_id = $1 ORDER BY created_at DESC LIMIT 1`,
    [tenantId]
  )
  if (!rows[0]) return 'BEN-001'
  const n = parseInt(rows[0].customer_no.split('-')[1] ?? '0') + 1
  return `BEN-${String(n).padStart(3, '0')}`
}

// ── Customers ─────────────────────────────────────────────────────────────

router.get('/', async (req, res) => {
  const { search, status } = req.query
  let sql = 'SELECT * FROM customers WHERE tenant_id = $1'
  const params = [req.user.tenantId]
  if (status && status !== 'all') { params.push(status); sql += ` AND status = $${params.length}` }
  if (search) { params.push(`%${search}%`); sql += ` AND (name ILIKE $${params.length} OR phone ILIKE $${params.length})` }
  sql += ' ORDER BY updated_at DESC'
  const { rows } = await query(sql, params)
  res.json(rows)
})

router.get('/:id', async (req, res) => {
  const { rows } = await query(
    'SELECT * FROM customers WHERE id = $1 AND tenant_id = $2',
    [req.params.id, req.user.tenantId]
  )
  if (!rows[0]) return res.status(404).json({ error: 'Beneficiary not found' })
  res.json(rows[0])
})

router.post('/',
  body('name').trim().notEmpty(),
  body('status').isIn(['active','inactive','closed','prospect']),
  async (req, res) => {
    const errs = validationResult(req)
    if (!errs.isEmpty()) return res.status(400).json({ errors: errs.array() })

    const no = await nextCustomerNo(req.user.tenantId)
    const d  = req.body
    const { rows: [c] } = await query(
      `INSERT INTO customers
         (tenant_id, customer_no, name, email, phone, status, address, district, age, need, notes, tags)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING *`,
      [req.user.tenantId, no, d.name, d.email||null, d.phone||null,
       d.status, d.address||null, d.district||null, d.age||null,
       d.need||null, d.notes||null, d.tags ?? []]
    )
    res.status(201).json(c)
  }
)

router.patch('/:id', async (req, res) => {
  const allowed = ['name','email','phone','status','address','district','age','need','notes','tags',
                   'total_spent','visits','last_visit','contact_attempts']
  const body   = toSnake(req.body)
  const fields  = Object.keys(body).filter(k => allowed.includes(k))
  if (!fields.length) return res.status(400).json({ error: 'No valid fields' })

  const sets   = fields.map((f, i) => `${f} = $${i + 3}`)
  const values = fields.map(f => body[f])

  const { rows } = await query(
    `UPDATE customers SET ${sets.join(', ')}, updated_at = NOW()
     WHERE id = $1 AND tenant_id = $2 RETURNING *`,
    [req.params.id, req.user.tenantId, ...values]
  )
  if (!rows[0]) return res.status(404).json({ error: 'Beneficiary not found' })
  res.json(rows[0])
})

router.delete('/:id', async (req, res) => {
  const { rows } = await query(
    'DELETE FROM customers WHERE id = $1 AND tenant_id = $2 RETURNING id',
    [req.params.id, req.user.tenantId]
  )
  if (!rows[0]) return res.status(404).json({ error: 'Beneficiary not found' })
  res.json({ deleted: true })
})

// ── Followups ─────────────────────────────────────────────────────────────

router.get('/:id/followups', async (req, res) => {
  const { rows } = await query(
    'SELECT * FROM beneficiary_followups WHERE customer_id = $1 AND tenant_id = $2 ORDER BY created_at DESC',
    [req.params.id, req.user.tenantId]
  )
  res.json(rows)
})

router.post('/:id/followups',
  body('type').isIn(['call','visit','email','whatsapp','meeting','other']),
  body('outcome').isIn(['connected','no-answer','busy','completed','not-reachable']),
  async (req, res) => {
    const errs = validationResult(req)
    if (!errs.isEmpty()) return res.status(400).json({ errors: errs.array() })

    const d = req.body
    const { rows: [f] } = await query(
      `INSERT INTO beneficiary_followups
         (tenant_id, customer_id, type, outcome, note, next_followup_date, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
      [req.user.tenantId, req.params.id, d.type, d.outcome,
       d.note||'', d.nextFollowupDate||null, req.user.name]
    )
    await query(
      'UPDATE customers SET contact_attempts = contact_attempts + 1, updated_at = NOW() WHERE id = $1',
      [req.params.id]
    )
    res.status(201).json(f)
  }
)

router.delete('/:id/followups/:fid', async (req, res) => {
  await query(
    'DELETE FROM beneficiary_followups WHERE id = $1 AND tenant_id = $2',
    [req.params.fid, req.user.tenantId]
  )
  res.json({ deleted: true })
})

// ── Spends ────────────────────────────────────────────────────────────────

router.get('/:id/spends', async (req, res) => {
  const { rows } = await query(
    'SELECT * FROM beneficiary_spends WHERE customer_id = $1 AND tenant_id = $2 ORDER BY date DESC',
    [req.params.id, req.user.tenantId]
  )
  res.json(rows)
})

router.post('/:id/spends',
  body('category').isIn(['food','medicine','education','clothing','transport','other']),
  body('amount').isFloat({ gt: 0 }),
  body('date').isISO8601(),
  async (req, res) => {
    const errs = validationResult(req)
    if (!errs.isEmpty()) return res.status(400).json({ errors: errs.array() })

    const d = req.body
    const { rows: [s] } = await query(
      `INSERT INTO beneficiary_spends (tenant_id, customer_id, category, amount, description, date, added_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
      [req.user.tenantId, req.params.id, d.category, d.amount,
       d.description||'', d.date, req.user.name]
    )
    await query(
      `UPDATE customers
       SET total_spent = total_spent + $1, visits = visits + 1, last_visit = $2, updated_at = NOW()
       WHERE id = $3`,
      [d.amount, d.date, req.params.id]
    )
    res.status(201).json(s)
  }
)

router.delete('/:id/spends/:sid', async (req, res) => {
  const { rows: [sp] } = await query(
    'SELECT * FROM beneficiary_spends WHERE id = $1 AND tenant_id = $2',
    [req.params.sid, req.user.tenantId]
  )
  if (!sp) return res.status(404).json({ error: 'Spend not found' })
  await query('DELETE FROM beneficiary_spends WHERE id = $1', [req.params.sid])
  await query(
    `UPDATE customers
     SET total_spent = GREATEST(0, total_spent - $1),
         visits = GREATEST(0, visits - 1), updated_at = NOW()
     WHERE id = $2`,
    [sp.amount, req.params.id]
  )
  res.json({ deleted: true })
})

module.exports = router
