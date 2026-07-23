const router  = require('express').Router()
const bcrypt  = require('bcryptjs')
const jwt     = require('jsonwebtoken')
const { body, validationResult } = require('express-validator')
const { query }      = require('../db/index')
const { requireAuth } = require('../middleware/auth')
const config  = require('../config')

function signToken(userId) {
  return jwt.sign({ sub: userId }, config.jwt.secret, { expiresIn: config.jwt.expiresIn })
}

// ── POST /api/auth/login ───────────────────────────────────────────────────

router.post('/login',
  body('email').isEmail().normalizeEmail(),
  body('password').notEmpty(),
  async (req, res) => {
    const errs = validationResult(req)
    if (!errs.isEmpty()) return res.status(400).json({ errors: errs.array() })

    const { email, password } = req.body

    const { rows } = await query(
      `SELECT u.*, t.name AS tenant_name, t.industry, t.plan, t.status AS tenant_status,
              t.logo_url, t.expiry_date, t.allowed_modules
       FROM users u
       LEFT JOIN tenants t ON t.id = u.tenant_id
       WHERE u.email = $1`,
      [email]
    )

    const user = rows[0]
    if (!user) return res.status(401).json({ error: 'Invalid email or password' })
    if (!user.is_active) return res.status(401).json({ error: 'Account is disabled' })

    // Check tenant is active (skip for super-admin)
    if (user.role !== 'super-admin' && user.tenant_status !== 'active') {
      return res.status(403).json({ error: 'Your organisation account is suspended. Please contact support.' })
    }

    const valid = await bcrypt.compare(password, user.password_hash)
    if (!valid) return res.status(401).json({ error: 'Invalid email or password' })

    const token = signToken(user.id)

    // Build response matching current frontend auth shape
    const tenant = user.tenant_id ? {
      id:             user.tenant_id,
      name:           user.tenant_name,
      industry:       user.industry,
      plan:           user.plan,
      logoUrl:        user.logo_url,
      expiryDate:     user.expiry_date,
      allowedModules: user.allowed_modules ?? [],
    } : null

    res.json({
      token,
      user: {
        id:       user.id,
        email:    user.email,
        name:     user.name,
        role:     user.role,
        tenantId: user.tenant_id,
      },
      tenant,
    })
  }
)

// ── GET /api/auth/me ───────────────────────────────────────────────────────

router.get('/me', requireAuth, async (req, res) => {
  const { rows } = await query(
    `SELECT u.id, u.email, u.name, u.role, u.tenant_id,
            t.name AS tenant_name, t.industry, t.plan, t.logo_url,
            t.expiry_date, t.allowed_modules
     FROM users u
     LEFT JOIN tenants t ON t.id = u.tenant_id
     WHERE u.id = $1`,
    [req.user.id]
  )

  const u = rows[0]
  const tenant = u.tenant_id ? {
    id:             u.tenant_id,
    name:           u.tenant_name,
    industry:       u.industry,
    plan:           u.plan,
    logoUrl:        u.logo_url,
    expiryDate:     u.expiry_date,
    allowedModules: u.allowed_modules ?? [],
  } : null

  res.json({
    user: { id: u.id, email: u.email, name: u.name, role: u.role, tenantId: u.tenant_id },
    tenant,
  })
})

// ── POST /api/auth/change-password ────────────────────────────────────────

router.post('/change-password', requireAuth,
  body('currentPassword').notEmpty(),
  body('newPassword').isLength({ min: 6 }),
  async (req, res) => {
    const errs = validationResult(req)
    if (!errs.isEmpty()) return res.status(400).json({ errors: errs.array() })

    const { rows } = await query('SELECT password_hash FROM users WHERE id = $1', [req.user.id])
    const valid = await bcrypt.compare(req.body.currentPassword, rows[0].password_hash)
    if (!valid) return res.status(400).json({ error: 'Current password is incorrect' })

    const hash = await bcrypt.hash(req.body.newPassword, 12)
    await query('UPDATE users SET password_hash = $1, updated_at = NOW() WHERE id = $2', [hash, req.user.id])
    res.json({ message: 'Password changed successfully' })
  }
)

module.exports = router
