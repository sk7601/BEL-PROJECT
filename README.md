# BEL Enterprise System — Setup Guide

## Prerequisites

- Node.js 18+
- MySQL 8.0+
- npm

## Quick Start

### 1. Install Dependencies

```bash
npm install
```

### 2. Configure Environment

```bash
copy .env.example .env
```

Edit `.env` with your MySQL credentials:

```
DB_HOST=127.0.0.1
DB_PORT=3306
DB_DATABASE=bel_enterprise
DB_USERNAME=root
DB_PASSWORD=your_password
```

### 3. Run Database Migration

Import the schema into MySQL:

```bash
mysql -u root bel_enterprise < database/migrations/001_initial_schema.sql
mysql -u root bel_enterprise < database/seeds/001_seed_roles_permissions.sql
```

### 4. Start Development Server

```bash
npm start
```

Visit: http://localhost:3000

### API Endpoints

**Authentication**

| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/api/v1/auth/login` | Login |
| POST | `/api/v1/auth/logout` | Logout |
| GET | `/api/v1/auth/me` | Current user |
| POST | `/api/v1/auth/forgot-password` | Request reset |
| POST | `/api/v1/auth/reset-password` | Reset with token |
| POST | `/api/v1/auth/change-password` | Change password |
| GET | `/api/v1/auth/login-history` | Login history |

**User Management (Admin)**

| Method | Endpoint | Permission | Description |
|--------|----------|------------|-------------|
| GET | `/api/v1/users` | Auth | List users (search, filters, pagination) |
| GET | `/api/v1/users/{id}` | Auth | Get user detail |
| POST | `/api/v1/users` | Admin | Create user |
| PUT | `/api/v1/users/{id}` | Admin | Update user |
| DELETE | `/api/v1/users/{id}` | Admin | Soft delete user |
| POST | `/api/v1/users/{id}/reset-password` | Admin | Admin password reset |
| GET | `/api/v1/admin/roles` | Auth | List roles |
| GET | `/api/v1/admin/departments` | Auth | List departments |
| GET | `/api/v1/admin/user-stats` | Admin | User statistics |
| GET | `/api/v1/admin/audit-logs` | Admin | Audit log viewer |
| GET/POST | `/api/v1/admin/settings` | Admin | System settings |

**Project Management**

| Method | Endpoint | Permission | Description |
|--------|----------|------------|-------------|
| GET | `/api/v1/projects` | Auth | List projects |
| GET | `/api/v1/projects/stats` | Auth | Project statistics |
| GET | `/api/v1/projects/{id}` | Auth | Project detail |
| POST | `/api/v1/projects` | Auth | Create project |
| PUT | `/api/v1/projects/{id}` | Auth | Update project |
| DELETE | `/api/v1/projects/{id}` | Auth | Soft delete |
| GET/POST | `/api/v1/projects/{id}/members` | Auth | Members |
| DELETE | `/api/v1/projects/{id}/members/{userId}` | Auth | Remove member |
| GET/POST | `/api/v1/projects/{id}/tasks` | Auth | Tasks |
| PUT/DELETE | `/api/v1/projects/{id}/tasks/{taskId}` | Auth | Update/delete task |
| GET/POST | `/api/v1/projects/{id}/milestones` | Auth | Milestones |
| PUT | `/api/v1/projects/{id}/milestones/{mid}` | Auth | Update milestone |
| GET/POST | `/api/v1/projects/{id}/risks` | Auth | Risks |
| GET/POST | `/api/v1/projects/{id}/comments` | Auth | Comments |
| GET | `/api/v1/projects/{id}/activity` | Auth | Activity log |

**INC (Item Number Codification)**

| Method | Endpoint | Permission | Description |
|--------|----------|------------|-------------|
| GET | `/api/v1/inc` | Auth | List INC records |
| GET | `/api/v1/inc/stats` | Auth | INC statistics |
| GET | `/api/v1/inc/{id}` | Auth | INC detail |
| POST | `/api/v1/inc` | Auth | Create INC |
| PUT | `/api/v1/inc/{id}` | Auth | Update INC |
| DELETE | `/api/v1/inc/{id}` | Auth | Soft delete |
| POST | `/api/v1/inc/{id}/revise` | Auth | Create revision |
| GET | `/api/v1/inc/{id}/revisions` | Auth | List revisions |
| GET/POST | `/api/v1/inc/{id}/bom` | Auth | BOM items |
| DELETE | `/api/v1/inc/{id}/bom/{bomId}` | Auth | Remove BOM item |
| GET/POST | `/api/v1/inc/{id}/documents` | Auth | INC documents|

**Search**

| Method | Endpoint | Permission | Description |
|--------|----------|------------|-------------|
| GET | `/api/v1/search` | Auth | Global search (inc, projects, docs, users) |
| GET | `/api/v1/search/recent` | Auth | Recent searches |
| DELETE | `/api/v1/search/history` | Auth | Clear search history |

**Documents**

| Method | Endpoint | Permission | Description |
|--------|----------|------------|-------------|
| GET | `/api/v1/documents` | Auth | List documents |
| GET | `/api/v1/documents/{id}` | Auth | Get document |
| POST | `/api/v1/documents` | Auth | Upload document |
| POST | `/api/v1/documents/{id}/download` | Auth | Download token |
| DELETE | `/api/v1/documents/{id}` | Auth | Soft delete |

**Notifications**

| Method | Endpoint | Permission | Description |
|--------|----------|------------|-------------|
| GET | `/api/v1/notifications` | Auth | List notifications |
| POST | `/api/v1/notifications/{id}/read` | Auth | Mark as read |
| POST | `/api/v1/notifications/read-all` | Auth | Mark all read |

**Approvals**

| Method | Endpoint | Permission | Description |
|--------|----------|------------|-------------|
| GET | `/api/v1/approvals` | Auth | List approval requests |
| GET | `/api/v1/approvals/{id}` | Auth | Get approval detail |
| POST | `/api/v1/approvals` | Auth | Create approval request |
| POST | `/api/v1/approvals/{id}/approve` | Auth | Approve |
| POST | `/api/v1/approvals/{id}/reject` | Auth | Reject |

**Reports**

| Method | Endpoint | Permission | Description |
|--------|----------|------------|-------------|
| GET | `/api/v1/reports/dashboard` | Auth | Dashboard metrics |
| GET | `/api/v1/reports/projects` | Auth | Project report |
| GET | `/api/v1/reports/inc` | Auth | INC report |
| GET | `/api/v1/reports/excel/export` | Auth | Excel export |
| GET | `/api/v1/reports/pdf/export` | Auth | PDF export |

**Legacy Dashboard (Excel Upload)**

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/dashboard/kpis` | Dashboard KPIs |
| GET | `/api/dashboard/analytics` | Charts data |
| GET | `/api/dashboard/recent-uploads` | Recent uploads |
| GET | `/api/dashboard/system-stats` | System stats |
| GET | `/api/dashboard/audit-logs` | Audit events |
| GET | `/api/dashboard/departments` | Department list |
| POST | `/api/upload` | Upload Excel file |
| GET | `/api/upload` | List uploaded files |
| GET | `/api/upload/:id/data` | Get upload data |
| DELETE | `/api/upload/:id` | Delete upload |

## Default Credentials (after seeding)

| Role     | Employee ID | Password  |
|----------|-------------|-----------|
| Admin    | admin       | Admin@123 |
| Employee | BEL10245    | User@123  |
| Engineer | BEL10301    | Eng@123   |
| Approver | BEL10450    | Appr@123  |
| Viewer   | BEL10500    | View@123  |

## Project Structure

```
BEL PROJECT/
├── server.js              # Express entry point
├── config/
│   ├── database.js        # MySQL connection pool
│   └── constants.js       # System constants
├── middleware/
│   ├── auth.js            # Auth & RBAC middleware
│   └── csrf.js            # CSRF protection
├── routes/
│   ├── auth.js            # Authentication endpoints
│   ├── inc.js             # INC codification
│   ├── projects.js        # Project management
│   ├── users.js           # User management
│   ├── admin.js           # Admin dashboard
│   ├── search.js          # Global search
│   ├── documents.js       # Document management
│   ├── notifications.js   # Notifications
│   ├── approvals.js       # Approval workflow
│   ├── reports.js         # Reports & exports
│   ├── dashboard.js       # SQLite dashboard
│   └── upload.js          # Excel upload
├── services/              # Business logic
├── models/                # Data models
├── db/database.js         # SQLite database (legacy)
├── database/migrations/   # MySQL schema
├── database/seeds/        # Seed data
├── assets/                # Admin panel assets
├── js/                    # Frontend JavaScript
├── css/                   # Stylesheets
├── index.html             # Login page
├── dashboard.html         # Dashboard page
└── .env                   # Environment config
```

## Tech Stack

- **Backend:** Node.js, Express.js, mysql2, express-session, bcryptjs
- **Frontend:** Bootstrap 5, Chart.js, Font Awesome
- **Database:** MySQL 8.0+ (primary), SQLite 3 (Excel upload feature)
- **Middleware:** helmet, express-rate-limit, multer, cors

## Documentation

See [ARCHITECTURE.md](docs/ARCHITECTURE.md) for full system design.
See [API_SPECIFICATION.md](docs/API_SPECIFICATION.md) for REST API docs.
See [ROADMAP.md](docs/ROADMAP.md) for implementation progress.
