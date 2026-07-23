-- BizFlow Database Schema
-- Run once: psql -U postgres -d bizflow -f schema.sql

-- ─── Extensions ──────────────────────────────────────────────────────────────
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ─── Tenants ─────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS tenants (
  id              UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  name            VARCHAR(200) NOT NULL,
  industry        VARCHAR(100) NOT NULL,
  plan            VARCHAR(20)  NOT NULL DEFAULT 'starter'
                    CHECK (plan IN ('starter','growth','enterprise')),
  status          VARCHAR(20)  NOT NULL DEFAULT 'active'
                    CHECK (status IN ('active','suspended','inactive')),
  logo_url        TEXT,
  phone           VARCHAR(20),
  address         TEXT,
  website         VARCHAR(200),
  expiry_date     DATE,
  allowed_modules TEXT[]       NOT NULL DEFAULT ARRAY['dashboard'],
  created_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- ─── Users ───────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS users (
  id            UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     UUID        REFERENCES tenants(id) ON DELETE CASCADE,
  email         VARCHAR(200) NOT NULL UNIQUE,
  password_hash VARCHAR(200) NOT NULL,
  name          VARCHAR(200) NOT NULL,
  role          VARCHAR(30)  NOT NULL DEFAULT 'staff'
                  CHECK (role IN ('super-admin','owner','admin','staff')),
  is_active     BOOLEAN      NOT NULL DEFAULT TRUE,
  created_at    TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- ─── Donors ──────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS donors (
  id                 UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id          UUID         NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  donor_no           VARCHAR(20)  NOT NULL,
  name               VARCHAR(200) NOT NULL,
  email              VARCHAR(200),
  phone              VARCHAR(20)  NOT NULL,
  organization       VARCHAR(200),
  type               VARCHAR(20)  NOT NULL DEFAULT 'individual'
                       CHECK (type IN ('individual','corporate','trust','government')),
  status             VARCHAR(20)  NOT NULL DEFAULT 'active'
                       CHECK (status IN ('active','inactive','closed','prospect')),
  address            TEXT,
  district           VARCHAR(100),
  birthday           DATE,
  anniversary        DATE,
  next_meetup        DATE,
  notes              TEXT,
  tags               TEXT[]       NOT NULL DEFAULT '{}',
  total_donated      NUMERIC(12,2) NOT NULL DEFAULT 0,
  donation_count     INTEGER       NOT NULL DEFAULT 0,
  last_donation_date DATE,
  contact_attempts   INTEGER       NOT NULL DEFAULT 0,
  created_at         TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
  updated_at         TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
  UNIQUE (tenant_id, donor_no)
);

-- ─── Donations ───────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS donations (
  id           UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id    UUID         NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  donation_no  VARCHAR(20)  NOT NULL,
  donor_id     UUID         NOT NULL REFERENCES donors(id) ON DELETE CASCADE,
  donor_name   VARCHAR(200) NOT NULL,
  amount       NUMERIC(12,2) NOT NULL,
  date         DATE          NOT NULL,
  purpose      TEXT          NOT NULL,
  mode         VARCHAR(20)   NOT NULL DEFAULT 'bank-transfer'
                 CHECK (mode IN ('cash','bank-transfer','upi','cheque','dd')),
  reference_no VARCHAR(100),
  status       VARCHAR(20)   NOT NULL DEFAULT 'received'
                 CHECK (status IN ('received','pending','cancelled')),
  slip_sent    BOOLEAN       NOT NULL DEFAULT FALSE,
  notes        TEXT,
  created_at   TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
  updated_at   TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
  UNIQUE (tenant_id, donation_no)
);

-- ─── Donor Followups ─────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS donor_followups (
  id                 UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id          UUID        NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  donor_id           UUID        NOT NULL REFERENCES donors(id) ON DELETE CASCADE,
  type               VARCHAR(20) NOT NULL
                       CHECK (type IN ('call','visit','email','whatsapp','meeting','other')),
  outcome            VARCHAR(20) NOT NULL
                       CHECK (outcome IN ('connected','no-answer','busy','completed','not-reachable')),
  note               TEXT        NOT NULL DEFAULT '',
  next_followup_date DATE,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by         VARCHAR(200) NOT NULL DEFAULT 'Staff'
);

-- ─── Donor Reminders ─────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS donor_reminders (
  id         UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id  UUID        NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  donor_id   UUID        NOT NULL REFERENCES donors(id) ON DELETE CASCADE,
  type       VARCHAR(30) NOT NULL
               CHECK (type IN ('birthday','anniversary','call','meeting','donation-followup','custom')),
  title      VARCHAR(200) NOT NULL,
  date       DATE         NOT NULL,
  completed  BOOLEAN      NOT NULL DEFAULT FALSE,
  note       TEXT,
  created_at TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- ─── Customers (Beneficiaries) ───────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS customers (
  id               UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id        UUID         NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  customer_no      VARCHAR(20)  NOT NULL,
  name             VARCHAR(200) NOT NULL,
  email            VARCHAR(200),
  phone            VARCHAR(20),
  status           VARCHAR(20)  NOT NULL DEFAULT 'active'
                     CHECK (status IN ('active','inactive','closed','prospect')),
  address          TEXT,
  district         VARCHAR(100),
  age              INTEGER,
  need             TEXT,
  notes            TEXT,
  tags             TEXT[]        NOT NULL DEFAULT '{}',
  total_spent      NUMERIC(12,2) NOT NULL DEFAULT 0,
  visits           INTEGER       NOT NULL DEFAULT 0,
  last_visit       DATE,
  contact_attempts INTEGER       NOT NULL DEFAULT 0,
  created_at       TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
  UNIQUE (tenant_id, customer_no)
);

-- ─── Beneficiary Followups ───────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS beneficiary_followups (
  id                 UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id          UUID        NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  customer_id        UUID        NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  type               VARCHAR(20) NOT NULL
                       CHECK (type IN ('call','visit','email','whatsapp','meeting','other')),
  outcome            VARCHAR(20) NOT NULL
                       CHECK (outcome IN ('connected','no-answer','busy','completed','not-reachable')),
  note               TEXT        NOT NULL DEFAULT '',
  next_followup_date DATE,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by         VARCHAR(200) NOT NULL DEFAULT 'Staff'
);

-- ─── Beneficiary Spends ──────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS beneficiary_spends (
  id          UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   UUID         NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  customer_id UUID         NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  category    VARCHAR(30)  NOT NULL
                CHECK (category IN ('food','medicine','education','clothing','transport','other')),
  amount      NUMERIC(12,2) NOT NULL,
  description TEXT          NOT NULL DEFAULT '',
  date        DATE          NOT NULL,
  added_by    VARCHAR(200)  NOT NULL DEFAULT 'Staff',
  created_at  TIMESTAMPTZ   NOT NULL DEFAULT NOW()
);

-- ─── NGO Events ──────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS ngo_events (
  id                UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id         UUID         NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  title             VARCHAR(200) NOT NULL,
  type              VARCHAR(30)  NOT NULL
                      CHECK (type IN ('blood-donation','medical-camp','awareness','education','fundraising','other')),
  date              DATE         NOT NULL,
  venue             VARCHAR(300) NOT NULL,
  district          VARCHAR(100),
  capacity          INTEGER      NOT NULL DEFAULT 100,
  registered        INTEGER      NOT NULL DEFAULT 0,
  status            VARCHAR(20)  NOT NULL DEFAULT 'upcoming'
                      CHECK (status IN ('upcoming','ongoing','completed','cancelled')),
  budget            NUMERIC(12,2),
  description       TEXT,
  registration_slug VARCHAR(20),
  created_at        TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- ─── NGO Members ─────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS ngo_members (
  id          UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   UUID         NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  member_no   VARCHAR(20)  NOT NULL,
  name        VARCHAR(200) NOT NULL,
  email       VARCHAR(200),
  phone       VARCHAR(20)  NOT NULL,
  district    VARCHAR(100),
  category    VARCHAR(100),
  status      VARCHAR(20)  NOT NULL DEFAULT 'active'
                CHECK (status IN ('active','expired','pending','suspended')),
  join_date   DATE         NOT NULL,
  expiry_date DATE,
  notes       TEXT,
  created_at  TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  UNIQUE (tenant_id, member_no)
);

-- ─── Campaigns ───────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS campaigns (
  id              UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       UUID         NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  tenant_name     VARCHAR(200),
  tenant_logo     TEXT,
  owner_email     VARCHAR(200),
  color           VARCHAR(20),
  slug            VARCHAR(20)  NOT NULL UNIQUE,
  title           VARCHAR(200) NOT NULL,
  description     TEXT,
  event_date      DATE,
  location        VARCHAR(300),
  closes_at       DATE,
  status          VARCHAR(20)  NOT NULL DEFAULT 'active'
                    CHECK (status IN ('active','closed')),
  fields          JSONB        NOT NULL DEFAULT '[]',
  linked_event_id UUID         REFERENCES ngo_events(id) ON DELETE SET NULL,
  created_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- ─── Campaign Registrations ───────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS campaign_registrations (
  id           UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id  UUID        NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  tenant_id    UUID        NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  responses    JSONB        NOT NULL DEFAULT '{}',
  submitted_at TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- ─── Indexes ─────────────────────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_users_tenant        ON users(tenant_id);
CREATE INDEX IF NOT EXISTS idx_donors_tenant       ON donors(tenant_id);
CREATE INDEX IF NOT EXISTS idx_donations_tenant    ON donations(tenant_id);
CREATE INDEX IF NOT EXISTS idx_donations_donor     ON donations(donor_id);
CREATE INDEX IF NOT EXISTS idx_dfollowups_tenant   ON donor_followups(tenant_id);
CREATE INDEX IF NOT EXISTS idx_dfollowups_donor    ON donor_followups(donor_id);
CREATE INDEX IF NOT EXISTS idx_dreminders_tenant   ON donor_reminders(tenant_id);
CREATE INDEX IF NOT EXISTS idx_customers_tenant    ON customers(tenant_id);
CREATE INDEX IF NOT EXISTS idx_bfollowups_tenant   ON beneficiary_followups(tenant_id);
CREATE INDEX IF NOT EXISTS idx_bspends_tenant      ON beneficiary_spends(tenant_id);
CREATE INDEX IF NOT EXISTS idx_events_tenant       ON ngo_events(tenant_id);
CREATE INDEX IF NOT EXISTS idx_members_tenant      ON ngo_members(tenant_id);
CREATE INDEX IF NOT EXISTS idx_campaigns_tenant    ON campaigns(tenant_id);
CREATE INDEX IF NOT EXISTS idx_campaigns_slug      ON campaigns(slug);
CREATE INDEX IF NOT EXISTS idx_campregs_campaign   ON campaign_registrations(campaign_id);
