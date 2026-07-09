# BEL Enterprise — Database Schema Reference

## Entity Relationship Overview

```
┌─────────────┐     ┌──────────────────┐     ┌──────────────┐
│   roles     │────<│  role_permissions │>────│ permissions  │
└──────┬──────┘     └──────────────────┘     └──────────────┘
       │
       │ 1:N
┌──────▼──────┐     ┌──────────────┐
│   users     │────>│ departments  │
└──────┬──────┘     └──────────────┘
       │
       ├──────────────────────────────────────────┐
       │                                          │
┌──────▼──────────┐                    ┌─────────▼─────────┐
│ login_history   │                    │  password_resets  │
└─────────────────┘                    └───────────────────┘

┌─────────────┐   ┌─────────────┐   ┌─────────────┐
│  fsc_master │<──│ clql_master │   │  mrc_master │
└──────┬──────┘   └──────┬──────┘   └──────┬──────┘
       │                 │                  │
       │    ┌────────────▼──────────────────▼──┐
       │    │         inc_master (CORE)         │
       │    │  inc_number, status, revision,    │
       │    │  bel_part_number, sap_code, ...   │
       │    └─┬────┬────┬────┬────┬────┬────┬──┘
       │      │    │    │    │    │    │    │
┌──────▼──┐ ┌─▼──┐ │ ┌──▼──┐ │ ┌──▼──┐ ┌▼────────┐
│nsn_master│ │mrc_│ │ │bom  │ │ │inc_ │ │approval_│
└─────────┘ │values│ │ │items│ │ │revis│ │requests │
            └────┘ │ └─────┘ │ └─────┘ └─────────┘
                   │         │
            ┌──────▼──┐ ┌────▼─────┐
            │vendors  │ │drawings  │
            └────┬────┘ └──────────┘
            ┌────▼────┐
            │cage_codes│
            └─────────┘

┌─────────────┐     ┌──────────────────┐
│  projects   │────<│ project_members  │
└──────┬──────┘     └──────────────────┘
       │
       ├── project_tasks ── project_task_dependencies
       ├── milestones
       ├── project_timeline
       ├── project_risks
       ├── project_comments
       ├── project_activity
       └── inc_project_links ── inc_master

┌─────────────┐   ┌───────────────┐   ┌────────────────┐
│  documents  │   │ notifications │   │  search_history │
└─────────────┘   └───────────────┘   └────────────────┘

┌─────────────┐   ┌──────────────────┐   ┌───────────────┐
│ audit_logs  │   │ excel_imports    │   │ software_     │
└─────────────┘   │ excel_import_    │   │ reports       │
                  │ sheets           │   │ installation_ │
                  └──────────────────┘   │ reports       │
                                         └───────────────┘
```

## Table Summary (42 tables)

| Group | Tables | Count |
|-------|--------|-------|
| RBAC | roles, permissions, role_permissions | 3 |
| Organization | departments | 1 |
| Auth | users, password_resets, login_history | 3 |
| Codification Masters | fsc_master, clql_master, mrc_master, nsn_master, vendors, cage_codes, drawings | 7 |
| INC Core | inc_master, mrc_values, inc_revisions, bom, bom_items, inc_project_links | 6 |
| Projects | projects, project_members, project_tasks, project_task_dependencies, milestones, project_timeline, project_risks, project_comments, project_activity | 9 |
| Approvals | approval_requests, approval_history | 2 |
| Documents | documents, revisions | 2 |
| Reports | software_reports, installation_reports, excel_imports, excel_import_sheets | 4 |
| System | notifications, search_history, audit_logs, migrations | 4 |

## Key Indexes

- **Full-text search** on: `inc_master`, `fsc_master`, `clql_master`, `nsn_master`, `vendors`, `drawings`, `documents`, `projects`, `mrc_values`
- **Composite unique**: `inc_master(inc_number, revision)`, `inc_project_links(inc_id, project_id)`
- **Status indexes** on all workflow tables for dashboard queries

## Soft Deletes

Tables with `deleted_at`: roles, departments, users, all master tables, inc_master, projects, project_tasks, documents, approval_requests

## Audit Fields

All mutable tables include: `created_at`, `updated_at`, `created_by` (where applicable)

## Sample Data

Seed includes:
- 5 roles, 30 permissions, role-permission mappings
- 6 departments, 5 users (one per role)
- 7 FSC, 5 CLQL, 5 MRC, 3 NSN codes
- 3 vendors, 3 CAGE codes, 3 drawings
- 3 projects, 4 INC records (including INC #108)
- BOM for INC 108 with 3 items
