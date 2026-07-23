const jwt  = require('jsonwebtoken')
const { query } = require('../db/index')
const config = require('../config')

/**
 * Verify JWT token and attach req.user to every protected route.
 * req.user = { id, email, name, role, tenantId }
 */
async function requireAuth(req, res, next) {
  const header = req.headers.authorization
  if (!header?.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Authentication required' })
  }

  const token = header.slice(7)
  let payload
  try {
    payload = jwt.verify(token, config.jwt.secret)
  } catch {
    return res.status(401).json({ error: 'Invalid or expired token' })
  }

  // Reload user from DB on each request (catches deactivated accounts)
  const { rows } = await query(
    'SELECT id, email, name, role, tenant_id, is_active FROM users WHERE id = $1',
    [payload.sub]
  )
  const user = rows[0]
  if (!user || !user.is_active) {
    return res.status(401).json({ error: 'Account not found or disabled' })
  }

  req.user = {
    id:       user.id,
    email:    user.email,
    name:     user.name,
    role:     user.role,
    tenantId: user.tenant_id,
  }
  next()
}

/**
 * Only super-admin can proceed.
 */
function requireSuperAdmin(req, res, next) {
  if (req.user?.role !== 'super-admin') {
    return res.status(403).json({ error: 'Super-admin access required' })
  }
  next()
}

/**
 * Only owner or admin of the tenant can proceed.
 */
function requireOwner(req, res, next) {
  if (!['owner', 'admin', 'super-admin'].includes(req.user?.role)) {
    return res.status(403).json({ error: 'Owner access required' })
  }
  next()
}

/**
 * Attach tenant record to req.tenant.
 * Ensures the requesting user belongs to this tenant.
 */
async function requireTenant(req, res, next) {
  const tenantId = req.user?.tenantId
  if (!tenantId) {
    return res.status(403).json({ error: 'No tenant associated with this account' })
  }

  const { rows } = await query(
    'SELECT * FROM tenants WHERE id = $1 AND status = $2',
    [tenantId, 'active']
  )
  if (!rows[0]) {
    return res.status(403).json({ error: 'Tenant not found or suspended' })
  }

  req.tenant = rows[0]
  next()
}

module.exports = { requireAuth, requireSuperAdmin, requireOwner, requireTenant }
