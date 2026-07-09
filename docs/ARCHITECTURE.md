# BEL Enterprise Codification & Project Management System
## System Architecture Document

**Version:** 1.0.0  
**Stack:** PHP 8.2 · MySQL 8 · Vanilla JS · Chart.js · DataTables · DomPDF · PhpSpreadsheet

---

## 1. Executive Summary

BEL Enterprise is a production-grade codification and project management platform for Bharat Electronics Limited. INC (Item Name Code) is the master business entity; all codification, approval, search, and reporting workflows orbit around it.

---

## 2. Architectural Pattern

```
┌─────────────────────────────────────────────────────────────┐
│                     Presentation Layer                       │
│  Role Portals: /admin /user /engineer /approver /viewer   │
│  Views (PHP templates) + Assets (CSS/JS)                    │
└──────────────────────────┬──────────────────────────────────┘
                           │
┌──────────────────────────▼──────────────────────────────────┐
│                      API Gateway Layer                       │
│  /api/v1/*  — REST JSON endpoints, CSRF, RBAC middleware    │
└──────────────────────────┬──────────────────────────────────┘
                           │
┌──────────────────────────▼──────────────────────────────────┐
│                    Application Layer (MVC)                   │
│  Controllers → Services → Models → Database (PDO)          │
└──────────────────────────┬──────────────────────────────────┘
                           │
┌──────────────────────────▼──────────────────────────────────┐
│                      Data Layer (MySQL 8)                    │
│  Normalized schema, FK constraints, soft deletes, audit    │
└─────────────────────────────────────────────────────────────┘
```

### Design Principles
- **MVC separation** — Controllers handle HTTP; Models handle data; Views render UI.
- **Service layer** — Complex business logic (INC codification, approval chains) lives in `services/`.
- **RBAC** — Role + permission matrix enforced at middleware and API level.
- **Audit-first** — Every mutation writes to `audit_logs`.
- **API-first** — Web portals and future integrations share the same REST API.

---

## 3. Directory Structure

```
BEL PROJECT/
├── public/                  # Web document root (index.php, .htaccess)
│   └── index.php
├── admin/                   # Admin portal entry & views
├── user/                    # Employee portal
├── engineer/                # Engineer portal
├── approver/                # Approver portal
├── api/                     # API route definitions & handlers
│   └── v1/
├── assets/
│   ├── css/
│   ├── js/
│   └── images/
├── config/                  # App, database, security config
├── controllers/             # MVC controllers
├── models/                  # Data access models
├── services/                # Business logic services
├── views/                   # Shared view templates & layouts
│   ├── layouts/
│   └── components/
├── middleware/              # Auth, RBAC, CSRF, rate-limit
├── database/
│   ├── migrations/          # SQL migration files
│   ├── seeds/               # Seed data
│   ├── Database.php         # PDO singleton
│   └── MigrationRunner.php
├── uploads/                 # User uploads (gitignored)
├── documents/               # Managed documents (gitignored)
├── reports/                 # Generated reports (gitignored)
├── docs/                    # Architecture & API documentation
├── bootstrap.php            # Application bootstrap
├── composer.json
└── .env.example
```

---

## 4. Role-Based Access Control

| Role       | Slug       | Portal      | Key Permissions                          |
|------------|------------|-------------|------------------------------------------|
| Admin      | `admin`    | `/admin`    | Full system access, user management      |
| Approver   | `approver` | `/approver` | Approve/reject/modify INC requests       |
| Engineer   | `engineer` | `/engineer` | Review, suggest INC, technical edits     |
| Employee   | `employee` | `/user`     | Submit requests, view assigned projects  |
| Viewer     | `viewer`   | `/user`     | Read-only access to approved records     |

Permissions follow `{module}.{action}` pattern: `inc.create`, `inc.approve`, `project.view`, etc.

---

## 5. Core Entity Relationships

```
departments ──┬── users
              └── projects

projects ──┬── project_members
           ├── project_tasks ── project_task_dependencies
           ├── milestones
           ├── project_timeline
           └── inc_project_links ── inc_master

inc_master ──┬── fsc_master (FK)
             ├── clql_master (FK)
             ├── mrc_values ── mrc_master
             ├── nsn_master (FK)
             ├── vendors / cage_codes
             ├── drawings
             ├── bom ── bom_items
             ├── documents
             ├── inc_revisions
             ├── approval_requests ── approval_history
             └── audit_logs

approval_requests: Employee → Engineer → Approver → DB Update
```

---

## 6. Security Architecture

| Control            | Implementation                                      |
|--------------------|-----------------------------------------------------|
| Password hashing   | `password_hash()` / `password_verify()` (bcrypt)  |
| SQL injection      | PDO prepared statements exclusively                 |
| XSS                | `htmlspecialchars()` on all output                  |
| CSRF               | Token per session, validated on POST/PUT/DELETE     |
| Session            | HTTP-only, SameSite=Lax, configurable timeout       |
| Account lockout    | 5 failed attempts → 30-minute lock                  |
| File uploads       | MIME validation, size limits, stored outside webroot|
| Audit              | All auth + data mutations logged with IP/UA         |

---

## 7. Module Dependency Graph

```
[1] Database & Config
        ↓
[2] Authentication & RBAC
        ↓
[3] User Management (Admin)
        ↓
[4] Project Management
        ↓
[5] INC Module (Core)
        ↓
[6] Smart Search
        ↓
[7] Approval Workflow
        ↓
[8] Dashboard
        ↓
[9] Reports & Analytics
        ↓
[10] Document Management
        ↓
[11] Notifications
        ↓
[12] Audit Framework
        ↓
[13] Final Integration Testing
```

---

## 8. Technology Integrations

| Library        | Purpose                              |
|----------------|--------------------------------------|
| Composer PSR-4 | Autoloading `BEL\` namespace         |
| DomPDF         | PDF report generation                |
| PhpSpreadsheet | Excel import/export                  |
| Chart.js       | Dashboard charts (CDN)               |
| DataTables     | Tabular data UI (CDN)                |
| SheetJS        | Client-side Excel preview (CDN)      |
| Font Awesome   | Icons (CDN)                          |

---

## 9. Deployment Requirements

- PHP 8.2+ with extensions: pdo_mysql, mbstring, json, fileinfo, gd
- MySQL 8.0+
- Apache/Nginx with URL rewriting to `public/index.php`
- Composer for dependency management
- Writable directories: `uploads/`, `documents/`, `reports/`, `storage/`

---

## 10. Legacy Compatibility

The existing Node.js prototype (`server.js`, `index.html`) remains untouched. The PHP enterprise system runs independently via `public/index.php` on Apache/XAMPP/WAMP or `php -S localhost:8080 -t public`.
