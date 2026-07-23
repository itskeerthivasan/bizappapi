/**
 * Run: node src/db/seed.js
 * Seeds super-admin + all industry demo tenants with owner logins
 */
require('dotenv').config()
const bcrypt = require('bcryptjs')
const { pool, query } = require('./index')

// ─── Module sets per industry ─────────────────────────────────────────────────

const MODULES = {
  ngo:    ['dashboard','donors','customers','events','members','campaigns','leads'],
  devco:  ['dashboard','customers','leads','proposals','projects','support','amc','billing','employees','tasks','analytics','team'],
  service:['dashboard','customers','leads','appointments','billing','inventory','employees','tasks'],
  simple: ['dashboard','customers','leads','billing','employees','tasks'],
}

// ─── All demo tenants ─────────────────────────────────────────────────────────

// Universal single demo login
const UNIVERSAL_DEMO = {
  name: 'BizFlow Demo',
  industry: 'Demo',
  email: 'demo@bizflow.in',
  ownerName: 'Demo User',
  modules: [...new Set([...MODULES.ngo, ...MODULES.devco, ...MODULES.service, ...MODULES.simple])],
}

const DEMO_TENANTS = [
  // NGO
  { name: 'Hope Foundation',           industry: 'NGO / Non-Profit',       email: 'demo-ngo@bizflow.in',        ownerName: 'NGO Admin',        modules: MODULES.ngo },
  // Dev Company
  { name: 'TechBuild Solutions',       industry: 'Development Company',     email: 'demo-devco@bizflow.in',      ownerName: 'Dev Admin',        modules: MODULES.devco },
  // Service businesses
  { name: 'Serenity Wellness Centre',  industry: 'Spa & Wellness',          email: 'demo-spa@bizflow.in',        ownerName: 'Spa Admin',        modules: MODULES.service },
  { name: 'HealthFirst Clinic',        industry: 'Clinic',                  email: 'demo-clinic@bizflow.in',     ownerName: 'Clinic Admin',     modules: MODULES.service },
  { name: 'PowerFit Gym',              industry: 'Fitness & Gym',           email: 'demo-fitness@bizflow.in',    ownerName: 'Fitness Admin',    modules: MODULES.service },
  { name: 'Glamour Beauty Studio',     industry: 'Beauty Salon',            email: 'demo-salon@bizflow.in',      ownerName: 'Salon Admin',      modules: MODULES.service },
  { name: 'BrightMind Academy',        industry: 'Education',               email: 'demo-education@bizflow.in',  ownerName: 'Education Admin',  modules: MODULES.service },
  { name: 'ShopSmart Retail',          industry: 'Retail Store',            email: 'demo-retail@bizflow.in',     ownerName: 'Retail Admin',     modules: MODULES.service },
  { name: 'SpeedGear Auto Service',    industry: 'Automobile Garage',       email: 'demo-auto@bizflow.in',       ownerName: 'Auto Admin',       modules: MODULES.service },
  // Simpler businesses
  { name: 'Prestige Residency',        industry: 'Apartments',              email: 'demo-apartments@bizflow.in', ownerName: 'Apartments Admin', modules: MODULES.simple },
  { name: 'ProEstate Management',      industry: 'Property Management',     email: 'demo-property@bizflow.in',   ownerName: 'Property Admin',   modules: MODULES.simple },
  { name: 'MyFamily Budget',           industry: 'Expense Tracker',         email: 'demo-expense@bizflow.in',    ownerName: 'Expense Admin',    modules: MODULES.simple },
  { name: 'CreativeMinds Agency',      industry: 'Digital Agency',          email: 'demo-agency@bizflow.in',     ownerName: 'Agency Admin',     modules: MODULES.devco },
  // Keep the original hope foundation owner login too
  { name: 'Hope Foundation',           industry: 'NGO / Non-Profit',        email: 'owner@hopefoundation.in',   ownerName: 'Hope Admin',       modules: MODULES.ngo, password: 'Hope@123', skipTenant: true },
]

async function seed() {
  console.log('🌱 Seeding database…\n')

  const expiry = new Date(Date.now() + 365 * 86400000).toISOString().slice(0, 10)
  const demoPassword = 'demo123'
  const demoHash = await bcrypt.hash(demoPassword, 12)
  const hopeHash = await bcrypt.hash('Hope@123', 12)

  // ── 1. Super Admin ────────────────────────────────────────────────────────
  const saEmail    = process.env.SUPER_ADMIN_EMAIL    ?? 'admin@bizflow.in'
  const saPassword = process.env.SUPER_ADMIN_PASSWORD ?? 'Admin@123'
  const saName     = process.env.SUPER_ADMIN_NAME     ?? 'BizFlow Admin'

  const saHash = await bcrypt.hash(saPassword, 12)
  await query(
    `INSERT INTO users (email, password_hash, name, role, tenant_id)
     VALUES ($1, $2, $3, 'super-admin', NULL)
     ON CONFLICT (email) DO UPDATE SET password_hash = EXCLUDED.password_hash, name = EXCLUDED.name`,
    [saEmail, saHash, saName]
  )
  console.log(`  ✅ Super admin:  ${saEmail} / ${saPassword}`)

  // ── 2. Industry Demo Tenants ──────────────────────────────────────────────
  console.log('\n  Creating demo tenants…')

  // ── Universal Demo Account ────────────────────────────────────────────────
  const { rows: [uTenant] } = await query(
    `INSERT INTO tenants (name, industry, plan, status, expiry_date, allowed_modules)
     VALUES ($1, $2, 'enterprise', 'active', $3, $4)
     ON CONFLICT DO NOTHING RETURNING id`,
    [UNIVERSAL_DEMO.name, UNIVERSAL_DEMO.industry, expiry, UNIVERSAL_DEMO.modules]
  )
  const uTenantId = uTenant?.id ?? (await query(`SELECT id FROM tenants WHERE name = $1 LIMIT 1`, [UNIVERSAL_DEMO.name])).rows[0]?.id
  if (uTenantId) {
    await query(
      `INSERT INTO users (tenant_id, email, password_hash, name, role)
       VALUES ($1, $2, $3, $4, 'owner')
       ON CONFLICT (email) DO UPDATE SET password_hash = EXCLUDED.password_hash, tenant_id = EXCLUDED.tenant_id`,
      [uTenantId, UNIVERSAL_DEMO.email, demoHash, UNIVERSAL_DEMO.ownerName]
    )
    console.log(`  ✅ Universal demo:  ${UNIVERSAL_DEMO.email} / demo123`)
  }

  // Get or create Hope Foundation tenant (shared by both demo-ngo and owner@hopefoundation.in)
  let hopeTenantId = null
  const { rows: [existingHope] } = await query(
    `SELECT id FROM tenants WHERE name = 'Hope Foundation' LIMIT 1`
  )
  if (existingHope) {
    hopeTenantId = existingHope.id
    // Update modules in case they changed
    await query(
      `UPDATE tenants SET allowed_modules = $1 WHERE id = $2`,
      [MODULES.ngo, hopeTenantId]
    )
  }

  for (const td of DEMO_TENANTS) {
    const pw     = td.password ?? demoPassword
    const pwHash = td.password ? hopeHash : demoHash

    let tenantId = null

    if (td.skipTenant) {
      // owner@hopefoundation.in shares Hope Foundation tenant
      tenantId = hopeTenantId
    } else {
      // Create or find the tenant
      const { rows: [existing] } = await query(
        `SELECT id FROM tenants WHERE name = $1 AND industry = $2 LIMIT 1`,
        [td.name, td.industry]
      )
      if (existing) {
        tenantId = existing.id
        await query(`UPDATE tenants SET allowed_modules = $1 WHERE id = $2`, [td.modules, tenantId])
      } else {
        const { rows: [created] } = await query(
          `INSERT INTO tenants (name, industry, plan, status, expiry_date, allowed_modules)
           VALUES ($1, $2, 'starter', 'active', $3, $4) RETURNING id`,
          [td.name, td.industry, expiry, td.modules]
        )
        tenantId = created.id
        // Save Hope Foundation tenant id for reuse
        if (td.name === 'Hope Foundation' && !hopeTenantId) hopeTenantId = tenantId
      }
    }

    if (tenantId) {
      await query(
        `INSERT INTO users (tenant_id, email, password_hash, name, role)
         VALUES ($1, $2, $3, $4, 'owner')
         ON CONFLICT (email) DO UPDATE SET password_hash = EXCLUDED.password_hash, tenant_id = EXCLUDED.tenant_id`,
        [tenantId, td.email, pwHash, td.ownerName]
      )
      console.log(`  ✅ ${td.industry.padEnd(25)} ${td.email} / ${pw}`)
    }
  }

  console.log('\n✅ Seed complete — all demo accounts are ready')
  await pool.end()
}

seed().catch(err => {
  console.error('❌ Seed failed:', err)
  process.exit(1)
})
