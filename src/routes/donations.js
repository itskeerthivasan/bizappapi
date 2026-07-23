const router = require('express').Router()
const { body, validationResult } = require('express-validator')
const { query } = require('../db/index')
const { requireAuth, requireTenant } = require('../middleware/auth')

router.use(requireAuth, requireTenant)

const toSnake = obj => Object.fromEntries(
  Object.entries(obj).map(([k, v]) => [k.replace(/([A-Z])/g, c => '_' + c.toLowerCase()), v])
)

async function nextDonationNo(tenantId) {
  const { rows } = await query(
    `SELECT donation_no FROM donations WHERE tenant_id = $1 ORDER BY created_at DESC LIMIT 1`,
    [tenantId]
  )
  if (!rows[0]) return 'DON-0001'
  const n = parseInt(rows[0].donation_no.split('-')[1] ?? '0') + 1
  return `DON-${String(n).padStart(4, '0')}`
}

// ── GET /api/donations ────────────────────────────────────────────────────
router.get('/', async (req, res) => {
  const { donorId, year, month } = req.query
  let sql = `SELECT * FROM donations WHERE tenant_id = $1`
  const params = [req.user.tenantId]

  if (donorId) { params.push(donorId); sql += ` AND donor_id = $${params.length}` }
  if (year)    { params.push(parseInt(year));  sql += ` AND EXTRACT(YEAR  FROM date) = $${params.length}` }
  if (month)   { params.push(parseInt(month)); sql += ` AND EXTRACT(MONTH FROM date) = $${params.length}` }

  sql += ' ORDER BY date DESC, created_at DESC'
  const { rows } = await query(sql, params)
  res.json(rows)
})

// ── POST /api/donations ───────────────────────────────────────────────────
router.post('/',
  body('donorId').notEmpty(),
  body('donorName').trim().notEmpty(),
  body('amount').isFloat({ gt: 0 }),
  body('date').isISO8601(),
  body('purpose').trim().notEmpty(),
  body('mode').isIn(['cash','bank-transfer','upi','cheque','dd']),
  async (req, res) => {
    const errs = validationResult(req)
    if (!errs.isEmpty()) return res.status(400).json({ errors: errs.array() })

    // Verify donor belongs to this tenant
    const { rows: [donor] } = await query(
      'SELECT id FROM donors WHERE id = $1 AND tenant_id = $2',
      [req.body.donorId, req.user.tenantId]
    )
    if (!donor) return res.status(404).json({ error: 'Donor not found' })

    const donationNo = await nextDonationNo(req.user.tenantId)
    const d = req.body

    const { rows: [donation] } = await query(
      `INSERT INTO donations
         (tenant_id, donation_no, donor_id, donor_name, amount, date, purpose,
          mode, reference_no, status, notes)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,
      [req.user.tenantId, donationNo, d.donorId, d.donorName,
       d.amount, d.date, d.purpose, d.mode,
       d.referenceNo||null, d.status||'received', d.notes||null]
    )

    // Update donor totals
    await query(
      `UPDATE donors
       SET total_donated = total_donated + $1,
           donation_count = donation_count + 1,
           last_donation_date = $2,
           updated_at = NOW()
       WHERE id = $3`,
      [d.amount, d.date, d.donorId]
    )

    res.status(201).json(donation)
  }
)

// ── PATCH /api/donations/:id ──────────────────────────────────────────────
router.patch('/:id', async (req, res) => {
  const allowed = ['amount','date','purpose','mode','reference_no','status','slip_sent','notes']
  const body   = toSnake(req.body)
  const fields  = Object.keys(body).filter(k => allowed.includes(k))
  if (!fields.length) return res.status(400).json({ error: 'No valid fields' })

  const sets   = fields.map((f, i) => `${f} = $${i + 3}`)
  const values = fields.map(f => body[f])

  const { rows } = await query(
    `UPDATE donations SET ${sets.join(', ')}, updated_at = NOW()
     WHERE id = $1 AND tenant_id = $2 RETURNING *`,
    [req.params.id, req.user.tenantId, ...values]
  )
  if (!rows[0]) return res.status(404).json({ error: 'Donation not found' })
  res.json(rows[0])
})

// ── DELETE /api/donations/:id ─────────────────────────────────────────────
router.delete('/:id', async (req, res) => {
  const { rows: [donation] } = await query(
    'SELECT * FROM donations WHERE id = $1 AND tenant_id = $2',
    [req.params.id, req.user.tenantId]
  )
  if (!donation) return res.status(404).json({ error: 'Donation not found' })

  await query('DELETE FROM donations WHERE id = $1', [req.params.id])

  // Recalculate donor totals
  await query(
    `UPDATE donors d
     SET total_donated  = COALESCE((SELECT SUM(amount) FROM donations WHERE donor_id = d.id AND status = 'received'), 0),
         donation_count = (SELECT COUNT(*) FROM donations WHERE donor_id = d.id),
         last_donation_date = (SELECT MAX(date) FROM donations WHERE donor_id = d.id),
         updated_at = NOW()
     WHERE id = $1`,
    [donation.donor_id]
  )

  res.json({ deleted: true })
})

module.exports = router
