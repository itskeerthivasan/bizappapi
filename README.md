# BizFlow API Server

Node.js + Express + PostgreSQL backend for BizFlow.

## Setup

### 1. Install dependencies
```bash
cd server
npm install
```

### 2. Create PostgreSQL database
```bash
psql -U postgres -c "CREATE DATABASE bizflow;"
```

### 3. Configure environment
```bash
cp .env.example .env
# Edit .env — set DB_PASSWORD and JWT_SECRET
```

### 4. Run migrations (create all tables)
```bash
npm run db:init
```

### 5. Seed initial data
```bash
npm run db:seed
```
This creates:
- Super admin: `admin@bizflow.in` / `Admin@123`
- Sample NGO: `owner@hopefoundation.in` / `Hope@123`

### 6. Start the server
```bash
npm run dev     # development (auto-restart)
npm start       # production
```
Server runs on **http://localhost:4000**

---

## API Reference

### Auth
| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | /api/auth/login | Login (returns JWT token) |
| GET  | /api/auth/me | Get current user + tenant |
| POST | /api/auth/change-password | Change password |

**Login response:**
```json
{
  "token": "eyJ...",
  "user": { "id", "email", "name", "role", "tenantId" },
  "tenant": { "id", "name", "industry", "plan", "allowedModules", "expiryDate" }
}
```

### Super Admin
| Method | Endpoint | Description |
|--------|----------|-------------|
| GET    | /api/admin/tenants | List all tenants |
| POST   | /api/admin/tenants | Create tenant + owner login |
| PATCH  | /api/admin/tenants/:id | Update tenant |
| DELETE | /api/admin/tenants/:id | Delete tenant |
| GET    | /api/admin/tenants/:id/users | List tenant users |
| POST   | /api/admin/tenants/:id/users | Add user to tenant |
| GET    | /api/admin/stats | Platform-level stats |

### NGO — Donors
| Method | Endpoint | Description |
|--------|----------|-------------|
| GET    | /api/donors | List donors (query: search, status) |
| POST   | /api/donors | Create donor |
| PATCH  | /api/donors/:id | Update donor |
| DELETE | /api/donors/:id | Delete donor |
| GET    | /api/donors/:id/donations | Donor's donations |
| GET    | /api/donors/:id/followups | Donor's followups |
| GET    | /api/donors/:id/reminders | Donor's reminders |

### NGO — Donations
| Method | Endpoint | Description |
|--------|----------|-------------|
| GET    | /api/donations | List (query: donorId, year, month) |
| POST   | /api/donations | Record donation |
| PATCH  | /api/donations/:id | Update donation |
| DELETE | /api/donations/:id | Delete donation |

### NGO — Followups & Reminders
| Method | Endpoint | Description |
|--------|----------|-------------|
| GET    | /api/followups | List followups |
| POST   | /api/followups | Log followup |
| DELETE | /api/followups/:id | Delete followup |
| GET    | /api/followups/reminders | List reminders |
| POST   | /api/followups/reminders | Add reminder |
| PATCH  | /api/followups/reminders/:id | Update reminder |
| DELETE | /api/followups/reminders/:id | Delete reminder |

### NGO — Beneficiaries
| Method | Endpoint | Description |
|--------|----------|-------------|
| GET    | /api/customers | List beneficiaries |
| POST   | /api/customers | Create beneficiary |
| PATCH  | /api/customers/:id | Update |
| DELETE | /api/customers/:id | Delete |
| GET/POST/DELETE | /api/customers/:id/followups | Followups |
| GET/POST/DELETE | /api/customers/:id/spends | Spends |

### NGO — Events
| Method | Endpoint |
|--------|----------|
| GET/POST | /api/events |
| PATCH/DELETE | /api/events/:id |

### NGO — Members
| Method | Endpoint |
|--------|----------|
| GET/POST | /api/members |
| PATCH/DELETE | /api/members/:id |

### Campaigns
| Method | Endpoint | Auth |
|--------|----------|------|
| GET    | /api/campaigns | Required |
| POST   | /api/campaigns | Required |
| PATCH/DELETE | /api/campaigns/:id | Required |
| GET    | /api/campaigns/:id/registrations | Required |
| GET    | /api/public/campaigns/slug/:slug | Public |
| POST   | /api/public/campaigns/slug/:slug/register | Public |

---

## Authentication
All protected routes require:
```
Authorization: Bearer <token>
```

## Error format
```json
{ "error": "Human readable message" }
```
