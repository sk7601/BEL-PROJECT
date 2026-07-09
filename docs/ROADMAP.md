# BEL Enterprise — Implementation Roadmap

## Phase 1: Foundation (Current)

### Module 1 — Database & Core Config ✅
- [x] Complete MySQL schema (40+ tables)
- [x] Foreign keys, indexes, audit fields, soft deletes
- [x] Migration runner
- [x] Seed data (roles, permissions, departments, admin user)
- [x] PDO database singleton
- [x] Application bootstrap & config
- [x] Folder structure

### Module 2 — Authentication ✅
- [x] Login / logout / session management
- [x] Forgot password / reset password
- [x] Login history tracking
- [x] Account lockout after failed attempts
- [x] Session timeout middleware
- [x] RBAC middleware
- [x] CSRF protection
- [x] Role-based portal routing
- [x] Portal dashboards (Admin, Employee, Engineer, Approver)

### Module 3 — User Management (Admin) ✅
- [x] CRUD users (API + Admin UI)
- [x] Role assignment
- [x] Department assignment
- [x] User activation/deactivation
- [x] Password reset by admin
- [x] Search, filters, pagination
- [x] Audit logging on user changes

## Phase 2: Core Business

### Module 4 — Project Management ✅
- [x] Project CRUD (API + UI)
- [x] Members, tasks, milestones
- [x] Timeline & Gantt data
- [x] Dependencies, budget, risks
- [x] Comments & activity history
- [x] Role-scoped project access
- [x] Tabbed project detail interface

### Module 5 — INC Module (Primary)
- [ ] INC master CRUD
- [ ] Tabbed interface: General | FSC | CLQL | MRC | BOM | Documents | Revision | Approval | Audit
- [ ] FSC, CLQL, MRC, NSN master data
- [ ] Vendor, CAGE, Drawing linkage
- [ ] BOM management
- [ ] Revision history

### Module 6 — Smart Search
- [ ] Unified search across all entities
- [ ] Autocomplete & fuzzy matching
- [ ] Advanced filters
- [ ] Recent search history
- [ ] INC auto-recognition (e.g., "108" → full INC record)

### Module 7 — Approval Workflow
- [ ] Employee → Engineer → Approver chain
- [ ] Approve / Reject / Modify actions
- [ ] Status transitions
- [ ] Notification triggers
- [ ] Audit on every state change

## Phase 3: Intelligence & Reporting

### Module 8 — Dashboard
- [ ] User KPI cards & charts
- [ ] Admin extended analytics
- [ ] Chart.js integration
- [ ] Real-time data from API

### Module 9 — Reports & Analytics
- [ ] Project, Vendor, INC, Audit reports
- [ ] Monthly / Annual reports
- [ ] Excel import with multi-sheet support
- [ ] PDF/Excel export (DomPDF, PhpSpreadsheet)

### Module 10 — Document Management
- [ ] Secure file upload
- [ ] Version control
- [ ] INC/Project document linking

### Module 11 — Notifications
- [ ] In-app notifications
- [ ] Approval/status change alerts
- [ ] Mark read/unread

### Module 12 — Audit Framework
- [ ] Audit log viewer (Admin)
- [ ] Login history viewer
- [ ] Export audit reports

## Phase 4: Finalization

### Module 13 — Integration & Testing
- [ ] End-to-end workflow testing
- [ ] Security audit
- [ ] Performance optimization
- [ ] Production deployment guide

---

## Estimated Timeline

| Module | Complexity | Status     |
|--------|------------|------------|
| 1      | Medium     | Complete   |
| 2      | High       | Complete   |
| 3      | Medium     | Complete   |
| 4      | High       | Complete   |
| 5      | Very High  | Next       |
| 6      | High       | Pending    |
| 7      | High       | Pending    |
| 8      | Medium     | Pending    |
| 9      | High       | Pending    |
| 10     | Medium     | Pending    |
| 11     | Low        | Pending    |
| 12     | Low        | Pending    |
| 13     | Medium     | Pending    |
