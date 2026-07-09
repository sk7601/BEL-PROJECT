# BEL Enterprise REST API Specification v1

**Base URL:** `/api/v1`  
**Format:** JSON  
**Auth:** Session cookie (web) or `Authorization: Bearer {token}` (future)

---

## Standard Response Envelope

### Success
```json
{
  "success": true,
  "data": { },
  "meta": { "page": 1, "per_page": 25, "total": 100 }
}
```

### Error
```json
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Human-readable message",
    "details": { "field": ["error message"] }
  }
}
```

### HTTP Status Codes
| Code | Usage                    |
|------|--------------------------|
| 200  | Success                  |
| 201  | Created                  |
| 400  | Validation error         |
| 401  | Unauthenticated          |
| 403  | Forbidden (RBAC)         |
| 404  | Not found                |
| 409  | Conflict (duplicate)     |
| 422  | Unprocessable entity     |
| 429  | Rate limited             |
| 500  | Server error             |

---

## 1. Authentication (`/auth`)

| Method | Endpoint              | Auth | Description                |
|--------|-----------------------|------|----------------------------|
| POST   | `/auth/login`         | No   | Login with credentials     |
| POST   | `/auth/logout`        | Yes  | Destroy session            |
| GET    | `/auth/me`            | Yes  | Current user profile       |
| POST   | `/auth/forgot-password` | No | Send reset email/token   |
| POST   | `/auth/reset-password`  | No | Reset with token         |
| GET    | `/auth/login-history` | Yes  | User login history         |
| POST   | `/auth/change-password` | Yes | Change own password      |

### POST `/auth/login`
```json
// Request
{ "employee_id": "BEL10245", "password": "****", "portal": "user" }

// Response
{
  "success": true,
  "data": {
    "user": {
      "id": 1, "employee_id": "BEL10245", "name": "Rajesh Kumar",
      "role": "employee", "department": "Radar Systems",
      "permissions": ["inc.view", "project.view"]
    },
    "csrf_token": "abc123..."
  }
}
```

---

## 2. Users (`/users`) — Admin

| Method | Endpoint           | Permission      | Description        |
|--------|--------------------|-----------------|--------------------|
| GET    | `/users`           | `users.view`    | List users         |
| GET    | `/users/{id}`      | `users.view`    | Get user           |
| POST   | `/users`           | `users.create`  | Create user        |
| PUT    | `/users/{id}`      | `users.update`  | Update user        |
| DELETE | `/users/{id}`      | `users.delete`  | Soft delete        |
| POST   | `/users/{id}/reset-password` | `users.update` | Admin reset |

---

## 3. Projects (`/projects`)

| Method | Endpoint                        | Permission         | Description          |
|--------|---------------------------------|--------------------|----------------------|
| GET    | `/projects`                     | `project.view`     | List projects        |
| GET    | `/projects/{id}`                | `project.view`     | Project detail       |
| POST   | `/projects`                     | `project.create`   | Create project       |
| PUT    | `/projects/{id}`                | `project.update`   | Update project       |
| DELETE | `/projects/{id}`                | `project.delete`   | Soft delete          |
| GET    | `/projects/{id}/members`        | `project.view`     | List members         |
| POST   | `/projects/{id}/members`        | `project.update`   | Add member           |
| GET    | `/projects/{id}/tasks`          | `project.view`     | List tasks           |
| POST   | `/projects/{id}/tasks`          | `project.update`   | Create task          |
| GET    | `/projects/{id}/milestones`     | `project.view`     | List milestones      |
| GET    | `/projects/{id}/timeline`       | `project.view`     | Gantt/timeline data  |
| GET    | `/projects/{id}/activity`       | `project.view`     | Activity log         |

---

## 4. INC (`/inc`) — Core Module

| Method | Endpoint                    | Permission      | Description              |
|--------|-----------------------------|-----------------|--------------------------|
| GET    | `/inc`                      | `inc.view`      | List INC records         |
| GET    | `/inc/{id}`                 | `inc.view`      | Full INC with relations  |
| POST   | `/inc`                      | `inc.create`    | Create INC               |
| PUT    | `/inc/{id}`                 | `inc.update`    | Update INC               |
| DELETE | `/inc/{id}`                 | `inc.delete`    | Soft delete              |
| GET    | `/inc/{id}/bom`             | `inc.view`      | BOM items                |
| POST   | `/inc/{id}/bom`             | `inc.update`    | Add BOM item             |
| GET    | `/inc/{id}/documents`       | `inc.view`      | Linked documents         |
| GET    | `/inc/{id}/revisions`       | `inc.view`      | Revision history         |
| GET    | `/inc/{id}/approvals`       | `inc.view`      | Approval history         |
| GET    | `/inc/{id}/audit`           | `inc.view`      | Audit trail              |
| POST   | `/inc/{id}/revise`          | `inc.revise`    | Create new revision      |

### INC Record Structure
```json
{
  "id": 1,
  "inc_number": "108",
  "description": "Resistor, Fixed, Film",
  "status": "approved",
  "revision": "A",
  "fsc": { "code": "5905", "description": "Resistors" },
  "clql": { "code": "RC", "description": "..." },
  "mrc1": { "code": "MRC-001", "value": "10K OHM" },
  "mrc2": { "code": "MRC-002", "value": "1/4W" },
  "nsn": { "nsn": "5905-01-234-5678" },
  "bel_part_number": "BEL-R-1001",
  "sap_code": "SAP-5905-108",
  "drawing_number": "DWG-2024-001",
  "vendor": { "name": "Vishay", "cage_code": "12345" },
  "projects": [{ "id": 1, "name": "Codification Phase II" }],
  "bom": [],
  "attachments": []
}
```

---

## 5. Smart Search (`/search`)

| Method | Endpoint              | Permission     | Description              |
|--------|-----------------------|----------------|--------------------------|
| GET    | `/search`             | `search.use`   | Unified search           |
| GET    | `/search/autocomplete`| `search.use`   | Autocomplete suggestions |
| GET    | `/search/recent`      | `search.use`   | Recent searches          |
| DELETE | `/search/recent`      | `search.use`   | Clear recent searches    |

### GET `/search?q=108&type=auto`
Recognizes query type automatically. Searching "108" resolves to INC #108 with all related entities.

Query params: `q`, `type` (inc|fsc|clql|mrc|nsn|project|vendor|drawing|all), `filters[]`, `fuzzy` (bool)

---

## 6. Master Data

| Method | Endpoint        | Description          |
|--------|-----------------|----------------------|
| GET/POST | `/fsc`        | FSC master CRUD      |
| GET/POST | `/clql`       | CLQL master CRUD     |
| GET/POST | `/mrc`        | MRC master CRUD      |
| GET/POST | `/nsn`        | NSN master CRUD      |
| GET/POST | `/vendors`    | Vendor CRUD          |
| GET/POST | `/cage-codes` | CAGE code CRUD       |
| GET/POST | `/drawings`   | Drawing CRUD         |

---

## 7. Approvals (`/approvals`)

| Method | Endpoint                    | Permission        | Description           |
|--------|-----------------------------|-------------------|-----------------------|
| GET    | `/approvals`                | `approval.view`   | List requests         |
| GET    | `/approvals/{id}`           | `approval.view`   | Request detail        |
| POST   | `/approvals`                | `approval.create` | Submit for approval   |
| POST   | `/approvals/{id}/review`    | `approval.review` | Engineer review       |
| POST   | `/approvals/{id}/approve`   | `approval.approve`| Approver approve      |
| POST   | `/approvals/{id}/reject`    | `approval.reject` | Approver reject       |
| POST   | `/approvals/{id}/modify`    | `approval.modify` | Approver modify       |

### Workflow States
`draft` → `submitted` → `engineer_review` → `pending_approval` → `approved` | `rejected` | `modified`

---

## 8. Documents (`/documents`)

| Method | Endpoint              | Permission          | Description        |
|--------|-----------------------|---------------------|--------------------|
| GET    | `/documents`          | `document.view`     | List documents     |
| POST   | `/documents/upload`   | `document.upload`   | Upload file        |
| GET    | `/documents/{id}`     | `document.view`     | Download/view      |
| DELETE | `/documents/{id}`     | `document.delete`   | Soft delete        |

---

## 9. Dashboard (`/dashboard`)

| Method | Endpoint              | Permission          | Description        |
|--------|-----------------------|---------------------|--------------------|
| GET    | `/dashboard/user`     | Authenticated       | User KPIs & charts |
| GET    | `/dashboard/admin`    | `admin.dashboard`   | Admin analytics    |

---

## 10. Reports (`/reports`)

| Method | Endpoint                    | Permission        | Description          |
|--------|-----------------------------|-------------------|----------------------|
| GET    | `/reports/project`          | `report.view`     | Project report       |
| GET    | `/reports/inc`              | `report.view`     | INC report           |
| GET    | `/reports/vendor`           | `report.view`     | Vendor report        |
| GET    | `/reports/audit`            | `report.audit`    | Audit report         |
| GET    | `/reports/monthly`          | `report.view`     | Monthly summary      |
| GET    | `/reports/annual`           | `report.view`     | Annual summary       |
| POST   | `/reports/excel-import`     | `report.import`   | Import Excel         |
| GET    | `/reports/export/{type}`      | `report.export`   | Export PDF/Excel     |

---

## 11. Notifications (`/notifications`)

| Method | Endpoint                      | Description          |
|--------|-------------------------------|----------------------|
| GET    | `/notifications`              | List notifications   |
| PUT    | `/notifications/{id}/read`    | Mark as read         |
| PUT    | `/notifications/read-all`       | Mark all read        |

---

## 12. Audit (`/audit`) — Admin

| Method | Endpoint              | Permission        | Description        |
|--------|-----------------------|-------------------|--------------------|
| GET    | `/audit/logs`         | `audit.view`      | Audit log list     |
| GET    | `/audit/login-history`| `audit.view`      | Login history      |
| GET    | `/audit/export`       | `audit.export`    | Export audit data  |

---

## 13. Administration (`/admin`)

| Method | Endpoint              | Permission          | Description        |
|--------|-----------------------|---------------------|--------------------|
| GET    | `/admin/departments`  | `admin.manage`      | List departments   |
| GET    | `/admin/roles`        | `admin.manage`      | List roles         |
| GET    | `/admin/permissions`  | `admin.manage`      | List permissions   |
| GET    | `/admin/health`       | `admin.manage`      | System health      |
| GET    | `/admin/storage`      | `admin.manage`      | Storage usage      |

---

## Rate Limiting

| Endpoint Group | Limit              |
|----------------|--------------------|
| `/auth/login`  | 10 req / 15 min    |
| `/search`      | 60 req / min       |
| General API    | 120 req / min      |
