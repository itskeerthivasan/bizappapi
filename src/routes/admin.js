/**
 * Super-admin routes — tenant & user management
 * All routes: requireAuth + requireSuperAdmin
 */
const router = require('express').Router()
const bcrypt = require('bcryptjs')
const { body, validationResult } = require('express-validator')
const { query } = require('../db/index')
const { requireAuth, requireSuperAdmin } = require('../middleware/auth')

const NGO_MODULES = ['dashboard','donors','customers','events','members','campaigns']
const ALL_MODULES = ['dashboard','donors','customers','events','members','campaigns',
                     'leads','proposals','projects','billing','inventory','appointments',
                     'employees','analytics','tasks','support','amc']

router.use(requireAuth, requireSuperAdmin)

// ── GET /api/admin/tenants ────────────────────────────────────────────────

router.get('/tenants', async (req, res) => {
  const { rows } = await query(
    `SELECT t.*,
            COUNT(u.id) FILTER (WHERE u.role != 'super-admin') AS user_count
     FROM tenants t
     LEFT JOIN users u ON u.tenant_id = t.id
     GROUP BY t.id
     ORDER BY t.created_at DESC`
  )
  res.json(rows)
})

// ── POST /api/admin/tenants ───────────────────────────────────────────────

router.post('/tenants',
  body('name').trim().notEmpty(),
  body('industry').trim().notEmpty(),
  body('ownerEmail').isEmail().normalizeEmail(),
  body('ownerName').trim().notEmpty(),
  body('ownerPassword').isLength({ min: 6 }),
  body('plan').isIn(['starter','growth','enterprise']),
  body('expiryDate').isISO8601(),
  async (req, res) => {
    const errs = validationResult(req)
    if (!errs.isEmpty()) return res.status(400).json({ errors: errs.array() })

    const { name, industry, ownerEmail, ownerName, ownerPassword, plan, expiryDate, logoUrl } = req.body

    // Determine allowed modules from industry
    const ind = industry.toLowerCase()
    let modules = ind.includes('ngo') || ind.includes('orphan') || ind.includes('charity')
      ? NGO_MODULES
      : ['dashboard']

    const { rows: [tenant] } = await query(
      `INSERT INTO tenants (name, industry, plan, expiry_date, logo_url, allowed_modules)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
      [name, industry, plan, expiryDate, logoUrl ?? null, modules]
    )

    const hash = await bcrypt.hash(ownerPassword, 12)
    await query(
      `INSERT INTO users (tenant_id, email, password_hash, name, role)
       VALUES ($1, $2, $3, $4, 'owner')`,
      [tenant.id, ownerEmail, hash, ownerName]
    )

    res.status(201).json(tenant)
  }
)

// ── PATCH /api/admin/tenants/:id ──────────────────────────────────────────

router.patch('/tenants/:id', async (req, res) => {
  const allowed = ['name','industry','plan','status','expiry_date','logo_url','allowed_modules','phone','address','website']
  const fields  = Object.keys(req.body).filter(k => allowed.includes(k))
  if (!fields.length) return res.status(400).json({ error: 'No valid fields to update' })

  const sets   = fields.map((f, i) => `${f} = $${i + 2}`)
  const values = fields.map(f => req.body[f])

  const { rows } = await query(
    `UPDATE tenants SET ${sets.join(', ')}, updated_at = NOW() WHERE id = $1 RETURNING *`,
    [req.params.id, ...values]
  )
  if (!rows[0]) return res.status(404).json({ error: 'Tenant not found' })
  res.json(rows[0])
})

// ── DELETE /api/admin/tenants/:id ─────────────────────────────────────────

router.delete('/tenants/:id', async (req, res) => {
  const { rows } = await query('DELETE FROM tenants WHERE id = $1 RETURNING id', [req.params.id])
  if (!rows[0]) return res.status(404).json({ error: 'Tenant not found' })
  res.json({ deleted: true })
})

// ── GET /api/admin/tenants/:id/users ─────────────────────────────────────

router.get('/tenants/:id/users', async (req, res) => {
  const { rows } = await query(
    `SELECT id, email, name, role, is_active, created_at
     FROM users WHERE tenant_id = $1 ORDER BY created_at ASC`,
    [req.params.id]
  )
  res.json(rows)
})

// ── POST /api/admin/tenants/:id/users ────────────────────────────────────

router.post('/tenants/:id/users',
  body('email').isEmail().normalizeEmail(),
  body('name').trim().notEmpty(),
  body('password').isLength({ min: 6 }),
  body('role').isIn(['owner','admin','staff']),
  async (req, res) => {
    const errs = validationResult(req)
    if (!errs.isEmpty()) return res.status(400).json({ errors: errs.array() })

    const hash = await bcrypt.hash(req.body.password, 12)
    const { rows: [u] } = await query(
      `INSERT INTO users (tenant_id, email, password_hash, name, role)
       VALUES ($1, $2, $3, $4, $5) RETURNING id, email, name, role`,
      [req.params.id, req.body.email, hash, req.body.name, req.body.role]
    )
    res.status(201).json(u)
  }
)

// ── GET /api/admin/stats ──────────────────────────────────────────────────

router.get('/stats', async (req, res) => {
  const [tenants, users] = await Promise.all([
    query(`SELECT status, plan, industry,
                  COUNT(*) as count,
                  COUNT(*) FILTER (WHERE created_at > NOW() - INTERVAL '30 days') AS new_this_month
           FROM tenants GROUP BY status, plan, industry`),
    query(`SELECT COUNT(*) AS total FROM users WHERE role != 'super-admin'`),
  ])
  res.json({ tenants: tenants.rows, totalUsers: parseInt(users.rows[0].total) })
})

module.exports = router
