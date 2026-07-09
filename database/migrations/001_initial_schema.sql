-- ============================================================================
-- BEL Enterprise — Initial Database Schema
-- Migration: 001_initial_schema
-- MySQL 8.0+ | Charset: utf8mb4_unicode_ci
-- ============================================================================

SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

-- ----------------------------------------------------------------------------
-- RBAC: Roles & Permissions
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS roles (
    id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    name        VARCHAR(50)  NOT NULL,
    slug        VARCHAR(50)  NOT NULL UNIQUE,
    description VARCHAR(255) NULL,
    is_system   TINYINT(1)   NOT NULL DEFAULT 0,
    created_at  TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at  TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    deleted_at  TIMESTAMP    NULL DEFAULT NULL,
    INDEX idx_roles_slug (slug),
    INDEX idx_roles_deleted (deleted_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS permissions (
    id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    module      VARCHAR(50)  NOT NULL,
    action      VARCHAR(50)  NOT NULL,
    slug        VARCHAR(100) NOT NULL UNIQUE,
    description VARCHAR(255) NULL,
    created_at  TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uk_permissions_module_action (module, action),
    INDEX idx_permissions_module (module)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS role_permissions (
    role_id       INT UNSIGNED NOT NULL,
    permission_id INT UNSIGNED NOT NULL,
    PRIMARY KEY (role_id, permission_id),
    CONSTRAINT fk_rp_role FOREIGN KEY (role_id) REFERENCES roles(id) ON DELETE CASCADE,
    CONSTRAINT fk_rp_permission FOREIGN KEY (permission_id) REFERENCES permissions(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- Organization
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS departments (
    id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    name        VARCHAR(100) NOT NULL,
    code        VARCHAR(20)  NOT NULL UNIQUE,
    description TEXT         NULL,
    head_user_id INT UNSIGNED NULL,
    is_active   TINYINT(1)   NOT NULL DEFAULT 1,
    created_at  TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at  TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    deleted_at  TIMESTAMP    NULL DEFAULT NULL,
    INDEX idx_departments_code (code),
    INDEX idx_departments_active (is_active)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- Users & Authentication
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS users (
    id                   INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    employee_id          VARCHAR(50)  NOT NULL UNIQUE,
    email                VARCHAR(150) NULL UNIQUE,
    password_hash        VARCHAR(255) NOT NULL,
    first_name           VARCHAR(80)  NOT NULL,
    last_name            VARCHAR(80)  NOT NULL,
    phone                VARCHAR(20)  NULL,
    avatar               VARCHAR(255) NULL,
    department_id        INT UNSIGNED NULL,
    role_id              INT UNSIGNED NOT NULL,
    is_active            TINYINT(1)   NOT NULL DEFAULT 1,
    failed_login_attempts INT UNSIGNED NOT NULL DEFAULT 0,
    locked_until         TIMESTAMP    NULL DEFAULT NULL,
    last_login_at        TIMESTAMP    NULL DEFAULT NULL,
    password_changed_at  TIMESTAMP    NULL DEFAULT NULL,
    must_change_password TINYINT(1)   NOT NULL DEFAULT 0,
    created_by           INT UNSIGNED NULL,
    created_at           TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at           TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    deleted_at           TIMESTAMP    NULL DEFAULT NULL,
    CONSTRAINT fk_users_department FOREIGN KEY (department_id) REFERENCES departments(id) ON DELETE SET NULL,
    CONSTRAINT fk_users_role FOREIGN KEY (role_id) REFERENCES roles(id),
    INDEX idx_users_employee_id (employee_id),
    INDEX idx_users_email (email),
    INDEX idx_users_role (role_id),
    INDEX idx_users_department (department_id),
    INDEX idx_users_active (is_active),
    INDEX idx_users_deleted (deleted_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE departments
    ADD CONSTRAINT fk_departments_head FOREIGN KEY (head_user_id) REFERENCES users(id) ON DELETE SET NULL;

CREATE TABLE IF NOT EXISTS password_resets (
    id         INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id    INT UNSIGNED NOT NULL,
    token      VARCHAR(100) NOT NULL UNIQUE,
    expires_at TIMESTAMP    NOT NULL,
    used_at    TIMESTAMP    NULL DEFAULT NULL,
    created_at TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_password_resets_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    INDEX idx_password_resets_token (token),
    INDEX idx_password_resets_expires (expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS login_history (
    id            INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id       INT UNSIGNED NULL,
    employee_id   VARCHAR(50)  NOT NULL,
    ip_address    VARCHAR(45)  NULL,
    user_agent    VARCHAR(500) NULL,
    status        ENUM('success','failed','locked','denied') NOT NULL,
    failure_reason VARCHAR(255) NULL,
    created_at    TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_login_history_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL,
    INDEX idx_login_history_user (user_id),
    INDEX idx_login_history_employee (employee_id),
    INDEX idx_login_history_status (status),
    INDEX idx_login_history_created (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- Codification Master Data
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS fsc_master (
    id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    fsc_code    VARCHAR(20)  NOT NULL UNIQUE,
    description VARCHAR(500) NOT NULL,
    is_active   TINYINT(1)   NOT NULL DEFAULT 1,
    created_by  INT UNSIGNED NULL,
    created_at  TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at  TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    deleted_at  TIMESTAMP    NULL DEFAULT NULL,
    CONSTRAINT fk_fsc_created_by FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
    INDEX idx_fsc_code (fsc_code),
    FULLTEXT INDEX ft_fsc_description (description)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS clql_master (
    id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    clql_code   VARCHAR(20)  NOT NULL UNIQUE,
    description VARCHAR(500) NOT NULL,
    fsc_id      INT UNSIGNED NULL,
    is_active   TINYINT(1)   NOT NULL DEFAULT 1,
    created_by  INT UNSIGNED NULL,
    created_at  TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at  TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    deleted_at  TIMESTAMP    NULL DEFAULT NULL,
    CONSTRAINT fk_clql_fsc FOREIGN KEY (fsc_id) REFERENCES fsc_master(id) ON DELETE SET NULL,
    CONSTRAINT fk_clql_created_by FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
    INDEX idx_clql_code (clql_code),
    INDEX idx_clql_fsc (fsc_id),
    FULLTEXT INDEX ft_clql_description (description)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS mrc_master (
    id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    mrc_code    VARCHAR(30)  NOT NULL UNIQUE,
    mrc_name    VARCHAR(200) NOT NULL,
    description TEXT         NULL,
    data_type   ENUM('text','number','date','boolean','list') NOT NULL DEFAULT 'text',
    is_active   TINYINT(1)   NOT NULL DEFAULT 1,
    created_by  INT UNSIGNED NULL,
    created_at  TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at  TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    deleted_at  TIMESTAMP    NULL DEFAULT NULL,
    CONSTRAINT fk_mrc_created_by FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
    INDEX idx_mrc_code (mrc_code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS nsn_master (
    id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    nsn_number  VARCHAR(30)  NOT NULL UNIQUE,
    description VARCHAR(500) NULL,
    fsc_id      INT UNSIGNED NULL,
    is_active   TINYINT(1)   NOT NULL DEFAULT 1,
    created_by  INT UNSIGNED NULL,
    created_at  TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at  TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    deleted_at  TIMESTAMP    NULL DEFAULT NULL,
    CONSTRAINT fk_nsn_fsc FOREIGN KEY (fsc_id) REFERENCES fsc_master(id) ON DELETE SET NULL,
    CONSTRAINT fk_nsn_created_by FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
    INDEX idx_nsn_number (nsn_number),
    FULLTEXT INDEX ft_nsn_description (description)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS vendors (
    id            INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    vendor_code   VARCHAR(30)  NOT NULL UNIQUE,
    vendor_name   VARCHAR(200) NOT NULL,
    contact_person VARCHAR(100) NULL,
    email         VARCHAR(150) NULL,
    phone         VARCHAR(20)  NULL,
    address       TEXT         NULL,
    country       VARCHAR(80)  NULL,
    is_active     TINYINT(1)   NOT NULL DEFAULT 1,
    created_by    INT UNSIGNED NULL,
    created_at    TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at    TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    deleted_at    TIMESTAMP    NULL DEFAULT NULL,
    CONSTRAINT fk_vendors_created_by FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
    INDEX idx_vendors_code (vendor_code),
    INDEX idx_vendors_name (vendor_name),
    FULLTEXT INDEX ft_vendors_name (vendor_name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS cage_codes (
    id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    cage_code   VARCHAR(10)  NOT NULL UNIQUE,
    vendor_id   INT UNSIGNED NULL,
    company_name VARCHAR(200) NOT NULL,
    country     VARCHAR(80)  NULL,
    is_active   TINYINT(1)   NOT NULL DEFAULT 1,
    created_at  TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at  TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    deleted_at  TIMESTAMP    NULL DEFAULT NULL,
    CONSTRAINT fk_cage_vendor FOREIGN KEY (vendor_id) REFERENCES vendors(id) ON DELETE SET NULL,
    INDEX idx_cage_code (cage_code),
    INDEX idx_cage_vendor (vendor_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS drawings (
    id              INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    drawing_number  VARCHAR(50)  NOT NULL UNIQUE,
    title           VARCHAR(300) NOT NULL,
    revision        VARCHAR(10)  NOT NULL DEFAULT 'A',
    sheet_count     INT UNSIGNED NULL DEFAULT 1,
    description     TEXT         NULL,
    is_active       TINYINT(1)   NOT NULL DEFAULT 1,
    created_by      INT UNSIGNED NULL,
    created_at      TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at      TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    deleted_at      TIMESTAMP    NULL DEFAULT NULL,
    CONSTRAINT fk_drawings_created_by FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
    INDEX idx_drawings_number (drawing_number),
    FULLTEXT INDEX ft_drawings_title (title, description)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- INC Master (Core Business Entity)
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS inc_master (
    id                INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    inc_number        VARCHAR(30)  NOT NULL,
    description       TEXT         NOT NULL,
    status            ENUM('draft','submitted','engineer_review','pending_approval','approved','rejected','obsolete') NOT NULL DEFAULT 'draft',
    revision          VARCHAR(10)  NOT NULL DEFAULT 'A',
    fsc_id            INT UNSIGNED NULL,
    clql_id           INT UNSIGNED NULL,
    nsn_id            INT UNSIGNED NULL,
    bel_part_number   VARCHAR(50)  NULL,
    sap_code          VARCHAR(50)  NULL,
    drawing_id        INT UNSIGNED NULL,
    vendor_id         INT UNSIGNED NULL,
    cage_code_id      INT UNSIGNED NULL,
    keywords          VARCHAR(500) NULL,
    notes             TEXT         NULL,
    is_current        TINYINT(1)   NOT NULL DEFAULT 1,
    approved_by       INT UNSIGNED NULL,
    approved_at       TIMESTAMP    NULL DEFAULT NULL,
    created_by        INT UNSIGNED NOT NULL,
    updated_by        INT UNSIGNED NULL,
    created_at        TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at        TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    deleted_at        TIMESTAMP    NULL DEFAULT NULL,
    CONSTRAINT fk_inc_fsc FOREIGN KEY (fsc_id) REFERENCES fsc_master(id) ON DELETE SET NULL,
    CONSTRAINT fk_inc_clql FOREIGN KEY (clql_id) REFERENCES clql_master(id) ON DELETE SET NULL,
    CONSTRAINT fk_inc_nsn FOREIGN KEY (nsn_id) REFERENCES nsn_master(id) ON DELETE SET NULL,
    CONSTRAINT fk_inc_drawing FOREIGN KEY (drawing_id) REFERENCES drawings(id) ON DELETE SET NULL,
    CONSTRAINT fk_inc_vendor FOREIGN KEY (vendor_id) REFERENCES vendors(id) ON DELETE SET NULL,
    CONSTRAINT fk_inc_cage FOREIGN KEY (cage_code_id) REFERENCES cage_codes(id) ON DELETE SET NULL,
    CONSTRAINT fk_inc_approved_by FOREIGN KEY (approved_by) REFERENCES users(id) ON DELETE SET NULL,
    CONSTRAINT fk_inc_created_by FOREIGN KEY (created_by) REFERENCES users(id),
    CONSTRAINT fk_inc_updated_by FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE SET NULL,
    UNIQUE KEY uk_inc_number_revision (inc_number, revision),
    INDEX idx_inc_number (inc_number),
    INDEX idx_inc_status (status),
    INDEX idx_inc_bel_part (bel_part_number),
    INDEX idx_inc_sap (sap_code),
    INDEX idx_inc_current (is_current),
    INDEX idx_inc_fsc (fsc_id),
    INDEX idx_inc_clql (clql_id),
    INDEX idx_inc_vendor (vendor_id),
    INDEX idx_inc_deleted (deleted_at),
    FULLTEXT INDEX ft_inc_search (inc_number, description, bel_part_number, sap_code, keywords)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS mrc_values (
    id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    inc_id      INT UNSIGNED NOT NULL,
    mrc_id      INT UNSIGNED NOT NULL,
    mrc_value   VARCHAR(500) NOT NULL,
    mrc_slot    TINYINT UNSIGNED NOT NULL DEFAULT 1 COMMENT '1=MRC1, 2=MRC2',
    created_at  TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at  TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_mrc_values_inc FOREIGN KEY (inc_id) REFERENCES inc_master(id) ON DELETE CASCADE,
    CONSTRAINT fk_mrc_values_mrc FOREIGN KEY (mrc_id) REFERENCES mrc_master(id),
    UNIQUE KEY uk_mrc_values_inc_slot (inc_id, mrc_slot),
    INDEX idx_mrc_values_inc (inc_id),
    INDEX idx_mrc_values_mrc (mrc_id),
    FULLTEXT INDEX ft_mrc_values (mrc_value)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS inc_revisions (
    id              INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    inc_id          INT UNSIGNED NOT NULL,
    revision        VARCHAR(10)  NOT NULL,
    change_summary  TEXT         NOT NULL,
    changed_fields  JSON         NULL,
    previous_data   JSON         NULL,
    created_by      INT UNSIGNED NOT NULL,
    created_at      TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_inc_revisions_inc FOREIGN KEY (inc_id) REFERENCES inc_master(id) ON DELETE CASCADE,
    CONSTRAINT fk_inc_revisions_user FOREIGN KEY (created_by) REFERENCES users(id),
    INDEX idx_inc_revisions_inc (inc_id),
    INDEX idx_inc_revisions_revision (revision)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- BOM (Bill of Materials)
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS bom (
    id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    inc_id      INT UNSIGNED NOT NULL,
    bom_number  VARCHAR(50)  NOT NULL,
    title       VARCHAR(300) NOT NULL,
    revision    VARCHAR(10)  NOT NULL DEFAULT 'A',
    is_active   TINYINT(1)   NOT NULL DEFAULT 1,
    created_by  INT UNSIGNED NOT NULL,
    created_at  TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at  TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    deleted_at  TIMESTAMP    NULL DEFAULT NULL,
    CONSTRAINT fk_bom_inc FOREIGN KEY (inc_id) REFERENCES inc_master(id) ON DELETE CASCADE,
    CONSTRAINT fk_bom_created_by FOREIGN KEY (created_by) REFERENCES users(id),
    INDEX idx_bom_inc (inc_id),
    INDEX idx_bom_number (bom_number)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS bom_items (
    id              INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    bom_id          INT UNSIGNED NOT NULL,
    item_number     VARCHAR(20)  NOT NULL,
    part_number     VARCHAR(50)  NOT NULL,
    description     VARCHAR(500) NOT NULL,
    quantity        DECIMAL(12,4) NOT NULL DEFAULT 1,
    unit_of_measure VARCHAR(20)  NOT NULL DEFAULT 'EA',
    reference_designator VARCHAR(100) NULL,
    child_inc_id    INT UNSIGNED NULL,
    notes           TEXT         NULL,
    sort_order      INT UNSIGNED NOT NULL DEFAULT 0,
    created_at      TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at      TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_bom_items_bom FOREIGN KEY (bom_id) REFERENCES bom(id) ON DELETE CASCADE,
    CONSTRAINT fk_bom_items_inc FOREIGN KEY (child_inc_id) REFERENCES inc_master(id) ON DELETE SET NULL,
    INDEX idx_bom_items_bom (bom_id),
    INDEX idx_bom_items_part (part_number)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- Projects
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS projects (
    id              INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    project_code    VARCHAR(30)  NOT NULL UNIQUE,
    name            VARCHAR(300) NOT NULL,
    description     TEXT         NULL,
    department_id   INT UNSIGNED NULL,
    status          ENUM('planning','active','on_hold','completed','cancelled') NOT NULL DEFAULT 'planning',
    priority        ENUM('low','medium','high','critical') NOT NULL DEFAULT 'medium',
    progress        DECIMAL(5,2) NOT NULL DEFAULT 0.00,
    budget          DECIMAL(15,2) NULL,
    budget_spent    DECIMAL(15,2) NULL DEFAULT 0.00,
    start_date      DATE         NULL,
    end_date        DATE         NULL,
    actual_end_date DATE         NULL,
    manager_id      INT UNSIGNED NULL,
    created_by      INT UNSIGNED NOT NULL,
    created_at      TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at      TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    deleted_at      TIMESTAMP    NULL DEFAULT NULL,
    CONSTRAINT fk_projects_department FOREIGN KEY (department_id) REFERENCES departments(id) ON DELETE SET NULL,
    CONSTRAINT fk_projects_manager FOREIGN KEY (manager_id) REFERENCES users(id) ON DELETE SET NULL,
    CONSTRAINT fk_projects_created_by FOREIGN KEY (created_by) REFERENCES users(id),
    INDEX idx_projects_code (project_code),
    INDEX idx_projects_status (status),
    INDEX idx_projects_department (department_id),
    INDEX idx_projects_manager (manager_id),
    FULLTEXT INDEX ft_projects_search (project_code, name, description)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS project_members (
    id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    project_id  INT UNSIGNED NOT NULL,
    user_id     INT UNSIGNED NOT NULL,
    role        ENUM('manager','lead','member','observer') NOT NULL DEFAULT 'member',
    joined_at   TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    left_at     TIMESTAMP    NULL DEFAULT NULL,
    CONSTRAINT fk_pm_project FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
    CONSTRAINT fk_pm_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    UNIQUE KEY uk_project_members (project_id, user_id),
    INDEX idx_pm_project (project_id),
    INDEX idx_pm_user (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS project_tasks (
    id              INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    project_id      INT UNSIGNED NOT NULL,
    parent_task_id  INT UNSIGNED NULL,
    title           VARCHAR(300) NOT NULL,
    description     TEXT         NULL,
    status          ENUM('todo','in_progress','review','done','blocked') NOT NULL DEFAULT 'todo',
    priority        ENUM('low','medium','high','critical') NOT NULL DEFAULT 'medium',
    progress        DECIMAL(5,2) NOT NULL DEFAULT 0.00,
    assigned_to     INT UNSIGNED NULL,
    start_date      DATE         NULL,
    due_date        DATE         NULL,
    completed_at    TIMESTAMP    NULL DEFAULT NULL,
    estimated_hours DECIMAL(8,2) NULL,
    actual_hours    DECIMAL(8,2) NULL,
    sort_order      INT UNSIGNED NOT NULL DEFAULT 0,
    created_by      INT UNSIGNED NOT NULL,
    created_at      TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at      TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    deleted_at      TIMESTAMP    NULL DEFAULT NULL,
    CONSTRAINT fk_tasks_project FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
    CONSTRAINT fk_tasks_parent FOREIGN KEY (parent_task_id) REFERENCES project_tasks(id) ON DELETE SET NULL,
    CONSTRAINT fk_tasks_assigned FOREIGN KEY (assigned_to) REFERENCES users(id) ON DELETE SET NULL,
    CONSTRAINT fk_tasks_created_by FOREIGN KEY (created_by) REFERENCES users(id),
    INDEX idx_tasks_project (project_id),
    INDEX idx_tasks_status (status),
    INDEX idx_tasks_assigned (assigned_to),
    INDEX idx_tasks_due (due_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS project_task_dependencies (
    id                  INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    task_id             INT UNSIGNED NOT NULL,
    depends_on_task_id  INT UNSIGNED NOT NULL,
    dependency_type     ENUM('finish_to_start','start_to_start','finish_to_finish') NOT NULL DEFAULT 'finish_to_start',
    created_at          TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_dep_task FOREIGN KEY (task_id) REFERENCES project_tasks(id) ON DELETE CASCADE,
    CONSTRAINT fk_dep_depends_on FOREIGN KEY (depends_on_task_id) REFERENCES project_tasks(id) ON DELETE CASCADE,
    UNIQUE KEY uk_task_dependency (task_id, depends_on_task_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS milestones (
    id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    project_id  INT UNSIGNED NOT NULL,
    title       VARCHAR(300) NOT NULL,
    description TEXT         NULL,
    due_date    DATE         NOT NULL,
    status      ENUM('pending','achieved','missed','cancelled') NOT NULL DEFAULT 'pending',
    achieved_at TIMESTAMP    NULL DEFAULT NULL,
    created_by  INT UNSIGNED NOT NULL,
    created_at  TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at  TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_milestones_project FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
    CONSTRAINT fk_milestones_created_by FOREIGN KEY (created_by) REFERENCES users(id),
    INDEX idx_milestones_project (project_id),
    INDEX idx_milestones_due (due_date),
    INDEX idx_milestones_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS project_timeline (
    id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    project_id  INT UNSIGNED NOT NULL,
    event_type  ENUM('milestone','task','status_change','comment','document','inc_linked') NOT NULL,
    title       VARCHAR(300) NOT NULL,
    description TEXT         NULL,
    reference_id INT UNSIGNED NULL,
    event_date  TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    created_by  INT UNSIGNED NULL,
    created_at  TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_timeline_project FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
    CONSTRAINT fk_timeline_created_by FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
    INDEX idx_timeline_project (project_id),
    INDEX idx_timeline_date (event_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS project_risks (
    id              INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    project_id      INT UNSIGNED NOT NULL,
    title           VARCHAR(300) NOT NULL,
    description     TEXT         NULL,
    probability     ENUM('low','medium','high') NOT NULL DEFAULT 'medium',
    impact          ENUM('low','medium','high','critical') NOT NULL DEFAULT 'medium',
    status          ENUM('identified','mitigating','resolved','accepted') NOT NULL DEFAULT 'identified',
    mitigation_plan TEXT         NULL,
    owner_id        INT UNSIGNED NULL,
    created_by      INT UNSIGNED NOT NULL,
    created_at      TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at      TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_risks_project FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
    CONSTRAINT fk_risks_owner FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE SET NULL,
    CONSTRAINT fk_risks_created_by FOREIGN KEY (created_by) REFERENCES users(id),
    INDEX idx_risks_project (project_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS project_comments (
    id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    project_id  INT UNSIGNED NOT NULL,
    user_id     INT UNSIGNED NOT NULL,
    comment     TEXT         NOT NULL,
    created_at  TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at  TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    deleted_at  TIMESTAMP    NULL DEFAULT NULL,
    CONSTRAINT fk_comments_project FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
    CONSTRAINT fk_comments_user FOREIGN KEY (user_id) REFERENCES users(id),
    INDEX idx_comments_project (project_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS project_activity (
    id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    project_id  INT UNSIGNED NOT NULL,
    user_id     INT UNSIGNED NULL,
    action      VARCHAR(100) NOT NULL,
    entity_type VARCHAR(50)  NULL,
    entity_id   INT UNSIGNED NULL,
    details     JSON         NULL,
    created_at  TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_activity_project FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
    CONSTRAINT fk_activity_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL,
    INDEX idx_activity_project (project_id),
    INDEX idx_activity_created (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS inc_project_links (
    id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    inc_id      INT UNSIGNED NOT NULL,
    project_id  INT UNSIGNED NOT NULL,
    linked_by   INT UNSIGNED NOT NULL,
    linked_at   TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    notes       TEXT         NULL,
    CONSTRAINT fk_ipl_inc FOREIGN KEY (inc_id) REFERENCES inc_master(id) ON DELETE CASCADE,
    CONSTRAINT fk_ipl_project FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
    CONSTRAINT fk_ipl_linked_by FOREIGN KEY (linked_by) REFERENCES users(id),
    UNIQUE KEY uk_inc_project (inc_id, project_id),
    INDEX idx_ipl_inc (inc_id),
    INDEX idx_ipl_project (project_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- Approval Workflow
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS approval_requests (
    id              INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    request_number  VARCHAR(30)  NOT NULL UNIQUE,
    entity_type     ENUM('inc','project','document') NOT NULL DEFAULT 'inc',
    entity_id       INT UNSIGNED NOT NULL,
    inc_id          INT UNSIGNED NULL,
    title           VARCHAR(300) NOT NULL,
    description     TEXT         NULL,
    status          ENUM('draft','submitted','engineer_review','pending_approval','approved','rejected','modified') NOT NULL DEFAULT 'draft',
    priority        ENUM('low','medium','high','critical') NOT NULL DEFAULT 'medium',
    submitted_by    INT UNSIGNED NOT NULL,
    engineer_id     INT UNSIGNED NULL,
    approver_id     INT UNSIGNED NULL,
    suggested_inc_data JSON      NULL,
    submitted_at    TIMESTAMP    NULL DEFAULT NULL,
    engineer_reviewed_at TIMESTAMP NULL DEFAULT NULL,
    decided_at      TIMESTAMP    NULL DEFAULT NULL,
    created_at      TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at      TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    deleted_at      TIMESTAMP    NULL DEFAULT NULL,
    CONSTRAINT fk_approval_inc FOREIGN KEY (inc_id) REFERENCES inc_master(id) ON DELETE SET NULL,
    CONSTRAINT fk_approval_submitted_by FOREIGN KEY (submitted_by) REFERENCES users(id),
    CONSTRAINT fk_approval_engineer FOREIGN KEY (engineer_id) REFERENCES users(id) ON DELETE SET NULL,
    CONSTRAINT fk_approval_approver FOREIGN KEY (approver_id) REFERENCES users(id) ON DELETE SET NULL,
    INDEX idx_approval_status (status),
    INDEX idx_approval_entity (entity_type, entity_id),
    INDEX idx_approval_inc (inc_id),
    INDEX idx_approval_submitted (submitted_by)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS approval_history (
    id              INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    approval_id     INT UNSIGNED NOT NULL,
    from_status     VARCHAR(30)  NULL,
    to_status       VARCHAR(30)  NOT NULL,
    action          ENUM('submit','review','suggest','approve','reject','modify','comment','reassign') NOT NULL,
    comments        TEXT         NULL,
    changes_made    JSON         NULL,
    acted_by        INT UNSIGNED NOT NULL,
    acted_at        TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_ah_approval FOREIGN KEY (approval_id) REFERENCES approval_requests(id) ON DELETE CASCADE,
    CONSTRAINT fk_ah_acted_by FOREIGN KEY (acted_by) REFERENCES users(id),
    INDEX idx_ah_approval (approval_id),
    INDEX idx_ah_acted_at (acted_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- Documents
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS documents (
    id              INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    document_number VARCHAR(50)  NULL,
    title           VARCHAR(300) NOT NULL,
    description     TEXT         NULL,
    file_name       VARCHAR(255) NOT NULL,
    file_path       VARCHAR(500) NOT NULL,
    file_size       INT UNSIGNED NOT NULL DEFAULT 0,
    mime_type       VARCHAR(100) NULL,
    file_hash       VARCHAR(64)  NULL,
    entity_type     ENUM('inc','project','vendor','general') NULL,
    entity_id       INT UNSIGNED NULL,
    inc_id          INT UNSIGNED NULL,
    project_id      INT UNSIGNED NULL,
    version         INT UNSIGNED NOT NULL DEFAULT 1,
    is_current      TINYINT(1)   NOT NULL DEFAULT 1,
    uploaded_by     INT UNSIGNED NOT NULL,
    created_at      TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at      TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    deleted_at      TIMESTAMP    NULL DEFAULT NULL,
    CONSTRAINT fk_documents_inc FOREIGN KEY (inc_id) REFERENCES inc_master(id) ON DELETE SET NULL,
    CONSTRAINT fk_documents_project FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE SET NULL,
    CONSTRAINT fk_documents_uploaded_by FOREIGN KEY (uploaded_by) REFERENCES users(id),
    INDEX idx_documents_entity (entity_type, entity_id),
    INDEX idx_documents_inc (inc_id),
    INDEX idx_documents_project (project_id),
    INDEX idx_documents_number (document_number),
    FULLTEXT INDEX ft_documents_title (title, description)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS revisions (
    id              INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    entity_type     ENUM('inc','document','drawing','bom') NOT NULL,
    entity_id       INT UNSIGNED NOT NULL,
    revision        VARCHAR(10)  NOT NULL,
    change_summary  TEXT         NOT NULL,
    previous_data   JSON         NULL,
    created_by      INT UNSIGNED NOT NULL,
    created_at      TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_revisions_created_by FOREIGN KEY (created_by) REFERENCES users(id),
    INDEX idx_revisions_entity (entity_type, entity_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- Reports
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS software_reports (
    id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    report_number VARCHAR(30) NOT NULL UNIQUE,
    title       VARCHAR(300) NOT NULL,
    inc_id      INT UNSIGNED NULL,
    project_id  INT UNSIGNED NULL,
    version     VARCHAR(20)  NULL,
    status      ENUM('draft','published','archived') NOT NULL DEFAULT 'draft',
    content     JSON         NULL,
    created_by  INT UNSIGNED NOT NULL,
    created_at  TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at  TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_sw_reports_inc FOREIGN KEY (inc_id) REFERENCES inc_master(id) ON DELETE SET NULL,
    CONSTRAINT fk_sw_reports_project FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE SET NULL,
    CONSTRAINT fk_sw_reports_created_by FOREIGN KEY (created_by) REFERENCES users(id),
    INDEX idx_sw_reports_inc (inc_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS installation_reports (
    id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    report_number VARCHAR(30) NOT NULL UNIQUE,
    title       VARCHAR(300) NOT NULL,
    inc_id      INT UNSIGNED NULL,
    project_id  INT UNSIGNED NULL,
    site_location VARCHAR(200) NULL,
    status      ENUM('draft','published','archived') NOT NULL DEFAULT 'draft',
    content     JSON         NULL,
    created_by  INT UNSIGNED NOT NULL,
    created_at  TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at  TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_inst_reports_inc FOREIGN KEY (inc_id) REFERENCES inc_master(id) ON DELETE SET NULL,
    CONSTRAINT fk_inst_reports_project FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE SET NULL,
    CONSTRAINT fk_inst_reports_created_by FOREIGN KEY (created_by) REFERENCES users(id),
    INDEX idx_inst_reports_inc (inc_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS excel_imports (
    id              INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    file_name       VARCHAR(255) NOT NULL,
    original_name   VARCHAR(255) NOT NULL,
    file_path       VARCHAR(500) NOT NULL,
    file_size       INT UNSIGNED NOT NULL,
    sheet_count     INT UNSIGNED NOT NULL DEFAULT 1,
    row_count       INT UNSIGNED NOT NULL DEFAULT 0,
    import_status   ENUM('pending','processing','completed','failed') NOT NULL DEFAULT 'pending',
    error_message   TEXT         NULL,
    metadata        JSON         NULL,
    imported_by     INT UNSIGNED NOT NULL,
    created_at      TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_excel_imports_user FOREIGN KEY (imported_by) REFERENCES users(id),
    INDEX idx_excel_imports_status (import_status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS excel_import_sheets (
    id              INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    import_id       INT UNSIGNED NOT NULL,
    sheet_name      VARCHAR(100) NOT NULL,
    sheet_index     INT UNSIGNED NOT NULL DEFAULT 0,
    row_count       INT UNSIGNED NOT NULL DEFAULT 0,
    column_headers  JSON         NULL,
    sample_data     JSON         NULL,
    created_at      TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_excel_sheets_import FOREIGN KEY (import_id) REFERENCES excel_imports(id) ON DELETE CASCADE,
    INDEX idx_excel_sheets_import (import_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- Notifications
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS notifications (
    id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id     INT UNSIGNED NOT NULL,
    type        ENUM('approval','project','inc','system') NOT NULL DEFAULT 'system',
    title       VARCHAR(300) NOT NULL,
    message     TEXT         NOT NULL,
    link        VARCHAR(500) NULL,
    reference_type VARCHAR(50) NULL,
    reference_id   INT UNSIGNED NULL,
    is_read     TINYINT(1)   NOT NULL DEFAULT 0,
    read_at     TIMESTAMP    NULL DEFAULT NULL,
    created_at  TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_notifications_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    INDEX idx_notifications_user (user_id),
    INDEX idx_notifications_read (is_read),
    INDEX idx_notifications_created (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- Smart Search
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS search_history (
    id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id     INT UNSIGNED NOT NULL,
    query       VARCHAR(500) NOT NULL,
    search_type VARCHAR(30)  NULL,
    result_count INT UNSIGNED NOT NULL DEFAULT 0,
    clicked_result_type VARCHAR(50) NULL,
    clicked_result_id   INT UNSIGNED NULL,
    created_at  TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_search_history_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    INDEX idx_search_history_user (user_id),
    INDEX idx_search_history_created (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- Audit Framework
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS audit_logs (
    id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id     INT UNSIGNED NULL,
    action      VARCHAR(50)  NOT NULL,
    module      VARCHAR(50)  NULL,
    entity_type VARCHAR(50)  NULL,
    entity_id   INT UNSIGNED NULL,
    old_values  JSON         NULL,
    new_values  JSON         NULL,
    ip_address  VARCHAR(45)  NULL,
    user_agent  VARCHAR(500) NULL,
    details     TEXT         NULL,
    created_at  TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_audit_logs_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL,
    INDEX idx_audit_user (user_id),
    INDEX idx_audit_action (action),
    INDEX idx_audit_module (module),
    INDEX idx_audit_entity (entity_type, entity_id),
    INDEX idx_audit_created (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- Migration Tracking
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS migrations (
    id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    migration   VARCHAR(255) NOT NULL UNIQUE,
    batch       INT UNSIGNED NOT NULL DEFAULT 1,
    executed_at TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

SET FOREIGN_KEY_CHECKS = 1;
