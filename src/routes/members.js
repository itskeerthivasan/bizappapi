const router = require('express').Router()
const { body, validationResult } = require('express-validator')
const { query } = require('../db/index')
const { requireAuth, requireTenant } = require('../middleware/auth')

router.use(requireAuth, requireTenant)

const toSnake = obj => Object.fromEntries(
  Object.entries(obj).map(([k, v]) => [k.replace(/([A-Z])/g, c => '_' + c.toLowerCase()), v])
)

async function nextMemberNo(tenantId) {
  const { rows } = await query(
    `SELECT member_no FROM ngo_members WHERE tenant_id = $1 ORDER BY created_at DESC LIMIT 1`,
    [tenantId]
  )
  if (!rows[0]) return 'MEM-001'
  const n = parseInt(rows[0].member_no.split('-')[1] ?? '0') + 1
  return `MEM-${String(n).padStart(3, '0')}`
}

router.get('/', async (req, res) => {
  const { status } = req.query
  let sql = 'SELECT * FROM ngo_members WHERE tenant_id = $1'
  const params = [req.user.tenantId]
  if (status) { params.push(status); sql += ` AND status = $${params.length}` }
  sql += ' ORDER BY join_date DESC'
  const { rows } = await query(sql, params)
  res.json(rows)
})

router.post('/',
  body('name').trim().notEmpty(),
  body('phone').trim().notEmpty(),
  body('joinDate').isISO8601(),
  body('status').isIn(['active','expired','pending','suspended']),
  async (req, res) => {
    const errs = validationResult(req)
    if (!errs.isEmpty()) return res.status(400).json({ errors: errs.array() })

    const no = await nextMemberNo(req.user.tenantId)
    const d  = req.body
    const { rows: [m] } = await query(
      `INSERT INTO ngo_members
         (tenant_id, member_no, name, email, phone, district, category, status, join_date, expiry_date, notes)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,
      [req.user.tenantId, no, d.name, d.email||null, d.phone,
       d.district||null, d.category||null, d.status,
       d.joinDate, d.expiryDate||null, d.notes||null]
    )
    res.status(201).json(m)
  }
)

router.patch('/:id', async (req, res) => {
  const allowed = ['name','email','phone','district','category','status','join_date','expiry_date','notes']
  const body   = toSnake(req.body)
  const fields  = Object.keys(body).filter(k => allowed.includes(k))
  if (!fields.length) return res.status(400).json({ error: 'No valid fields' })

  const sets   = fields.map((f, i) => `${f} = $${i + 3}`)
  const values = fields.map(f => body[f])

  const { rows } = await query(
    `UPDATE ngo_members SET ${sets.join(', ')}, updated_at = NOW()
     WHERE id = $1 AND tenant_id = $2 RETURNING *`,
    [req.params.id, req.user.tenantId, ...values]
  )
  if (!rows[0]) return res.status(404).json({ error: 'Member not found' })
  res.json(rows[0])
})

router.delete('/:id', async (req, res) => {
  const { rows } = await query(
    'DELETE FROM ngo_members WHERE id = $1 AND tenant_id = $2 RETURNING id',
    [req.params.id, req.user.tenantId]
  )
  if (!rows[0]) return res.status(404).json({ error: 'Member not found' })
  res.json({ deleted: true })
})

module.exports = router
