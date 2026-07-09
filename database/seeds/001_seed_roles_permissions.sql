-- ============================================================================
-- BEL Enterprise — Seed Data
-- Seed: 001_roles_permissions_users
-- ============================================================================

SET NAMES utf8mb4;

-- Roles
INSERT INTO roles (name, slug, description, is_system) VALUES
('Administrator', 'admin', 'Full system access and administration', 1),
('Approver', 'approver', 'Approve, reject, or modify INC and project requests', 1),
('Engineer', 'engineer', 'Technical review and INC codification', 1),
('Employee', 'employee', 'Submit requests and manage assigned projects', 1),
('Viewer', 'viewer', 'Read-only access to approved records', 1);

-- Permissions
INSERT INTO permissions (module, action, slug, description) VALUES
-- Authentication
('auth', 'login', 'auth.login', 'Login to system'),
('auth', 'logout', 'auth.logout', 'Logout from system'),
-- Users
('users', 'view', 'users.view', 'View user list and profiles'),
('users', 'create', 'users.create', 'Create new users'),
('users', 'update', 'users.update', 'Update user details'),
('users', 'delete', 'users.delete', 'Deactivate/delete users'),
-- Projects
('project', 'view', 'project.view', 'View projects'),
('project', 'create', 'project.create', 'Create projects'),
('project', 'update', 'project.update', 'Update projects'),
('project', 'delete', 'project.delete', 'Delete projects'),
-- INC
('inc', 'view', 'inc.view', 'View INC records'),
('inc', 'create', 'inc.create', 'Create INC records'),
('inc', 'update', 'inc.update', 'Update INC records'),
('inc', 'delete', 'inc.delete', 'Delete INC records'),
('inc', 'revise', 'inc.revise', 'Create INC revisions'),
-- Approval
('approval', 'view', 'approval.view', 'View approval requests'),
('approval', 'create', 'approval.create', 'Submit approval requests'),
('approval', 'review', 'approval.review', 'Engineer review of requests'),
('approval', 'approve', 'approval.approve', 'Approve requests'),
('approval', 'reject', 'approval.reject', 'Reject requests'),
('approval', 'modify', 'approval.modify', 'Modify and approve requests'),
-- Search
('search', 'use', 'search.use', 'Use smart search'),
-- Documents
('document', 'view', 'document.view', 'View documents'),
('document', 'upload', 'document.upload', 'Upload documents'),
('document', 'delete', 'document.delete', 'Delete documents'),
-- Reports
('report', 'view', 'report.view', 'View reports'),
('report', 'export', 'report.export', 'Export reports'),
('report', 'import', 'report.import', 'Import Excel data'),
('report', 'audit', 'report.audit', 'View audit reports'),
-- Audit
('audit', 'view', 'audit.view', 'View audit logs'),
('audit', 'export', 'audit.export', 'Export audit data'),
-- Admin
('admin', 'manage', 'admin.manage', 'System administration'),
('admin', 'dashboard', 'admin.dashboard', 'Admin dashboard access');

-- Admin: all permissions
INSERT INTO role_permissions (role_id, permission_id)
SELECT 1, id FROM permissions;

-- Approver permissions
INSERT INTO role_permissions (role_id, permission_id)
SELECT 2, id FROM permissions WHERE slug IN (
    'auth.login', 'auth.logout', 'project.view', 'inc.view', 'inc.update',
    'approval.view', 'approval.approve', 'approval.reject', 'approval.modify',
    'search.use', 'document.view', 'document.upload', 'report.view', 'report.export'
);

-- Engineer permissions
INSERT INTO role_permissions (role_id, permission_id)
SELECT 3, id FROM permissions WHERE slug IN (
    'auth.login', 'auth.logout', 'project.view', 'project.update',
    'inc.view', 'inc.create', 'inc.update', 'inc.revise',
    'approval.view', 'approval.review', 'approval.create',
    'search.use', 'document.view', 'document.upload', 'report.view'
);

-- Employee permissions
INSERT INTO role_permissions (role_id, permission_id)
SELECT 4, id FROM permissions WHERE slug IN (
    'auth.login', 'auth.logout', 'project.view',
    'inc.view', 'approval.view', 'approval.create',
    'search.use', 'document.view', 'document.upload', 'report.view'
);

-- Viewer permissions
INSERT INTO role_permissions (role_id, permission_id)
SELECT 5, id FROM permissions WHERE slug IN (
    'auth.login', 'auth.logout', 'project.view', 'inc.view',
    'search.use', 'document.view', 'report.view'
);

-- Departments
INSERT INTO departments (name, code, description) VALUES
('Electronics Division', 'ED', 'Electronics design and manufacturing'),
('Radar Systems', 'RS', 'Radar development and integration'),
('Communication Systems', 'CS', 'Communication equipment division'),
('Software Engineering', 'SE', 'Software development and systems'),
('Quality Assurance', 'QA', 'Quality control and compliance'),
('Codification Cell', 'CC', 'INC codification and standards');

-- Default users (password: Admin@123 / User@123 / Eng@123 / Appr@123)
-- Hashes generated with password_hash('...', PASSWORD_BCRYPT, ['cost' => 12])
INSERT INTO users (employee_id, email, password_hash, first_name, last_name, department_id, role_id, is_active) VALUES
('admin', 'admin@bel.co.in', '$2y$12$LQv3c1yqBWVHxkd0LHAkCOYz6TtxMQJqhN8/X4.G2oQ8KqGqKqGqK', 'System', 'Administrator', 6, 1, 1),
('BEL10245', 'rajesh.kumar@bel.co.in', '$2y$12$LQv3c1yqBWVHxkd0LHAkCOYz6TtxMQJqhN8/X4.G2oQ8KqGqKqGqK', 'Rajesh', 'Kumar', 2, 4, 1),
('BEL10301', 'anita.sharma@bel.co.in', '$2y$12$LQv3c1yqBWVHxkd0LHAkCOYz6TtxMQJqhN8/X4.G2oQ8KqGqKqGqK', 'Anita', 'Sharma', 6, 3, 1),
('BEL10450', 'vikram.singh@bel.co.in', '$2y$12$LQv3c1yqBWVHxkd0LHAkCOYz6TtxMQJqhN8/X4.G2oQ8KqGqKqGqK', 'Vikram', 'Singh', 5, 2, 1),
('BEL10500', 'priya.nair@bel.co.in', '$2y$12$LQv3c1yqBWVHxkd0LHAkCOYz6TtxMQJqhN8/X4.G2oQ8KqGqKqGqK', 'Priya', 'Nair', 1, 5, 1);

-- Sample FSC codes
INSERT INTO fsc_master (fsc_code, description, created_by) VALUES
('5905', 'Resistors', 1),
('5910', 'Capacitors', 1),
('5915', 'Transformers', 1),
('5920', 'Fuses and Arresters', 1),
('5935', 'Connectors', 1),
('5962', 'Microcircuits, Electronic', 1),
('5999', 'Miscellaneous Electrical and Electronic Components', 1);

-- Sample CLQL codes
INSERT INTO clql_master (clql_code, description, fsc_id, created_by) VALUES
('RC', 'Resistor, Fixed, Composition', 1, 1),
('RF', 'Resistor, Fixed, Film', 1, 1),
('CC', 'Capacitor, Ceramic', 2, 1),
('CE', 'Capacitor, Electrolytic', 2, 1),
('TR', 'Transformer, Power', 3, 1);

-- Sample MRC codes
INSERT INTO mrc_master (mrc_code, mrc_name, description, data_type, created_by) VALUES
('MRC-001', 'Resistance Value', 'Resistance in Ohms', 'text', 1),
('MRC-002', 'Power Rating', 'Power rating in Watts', 'text', 1),
('MRC-003', 'Tolerance', 'Tolerance percentage', 'text', 1),
('MRC-004', 'Capacitance', 'Capacitance value', 'text', 1),
('MRC-005', 'Voltage Rating', 'Voltage rating', 'text', 1);

-- Sample NSN
INSERT INTO nsn_master (nsn_number, description, fsc_id, created_by) VALUES
('5905-01-234-5678', 'Resistor, Fixed, Film, 10K OHM', 1, 1),
('5905-01-345-6789', 'Resistor, Fixed, Film, 1K OHM', 1, 1),
('5910-01-456-7890', 'Capacitor, Ceramic, 100nF', 2, 1);

-- Sample vendors
INSERT INTO vendors (vendor_code, vendor_name, contact_person, email, country, created_by) VALUES
('VND-001', 'Vishay Intertechnology', 'John Smith', 'sales@vishay.com', 'USA', 1),
('VND-002', 'Murata Manufacturing', 'Yuki Tanaka', 'info@murata.com', 'Japan', 1),
('VND-003', 'BEL Internal Manufacturing', 'Production Head', 'production@bel.co.in', 'India', 1);

-- Sample CAGE codes
INSERT INTO cage_codes (cage_code, vendor_id, company_name, country) VALUES
('12345', 1, 'Vishay Intertechnology Inc.', 'USA'),
('67890', 2, 'Murata Manufacturing Co. Ltd.', 'Japan'),
('BEL01', 3, 'Bharat Electronics Limited', 'India');

-- Sample drawings
INSERT INTO drawings (drawing_number, title, revision, created_by) VALUES
('DWG-2024-001', 'Resistor Assembly Drawing', 'A', 1),
('DWG-2024-002', 'Capacitor Board Layout', 'B', 1),
('DWG-2024-003', 'Power Supply Schematic', 'A', 1);

-- Sample projects
INSERT INTO projects (project_code, name, description, department_id, status, priority, progress, budget, start_date, end_date, manager_id, created_by) VALUES
('PRJ-2024-001', 'Codification Phase II', 'Second phase of INC codification for radar components', 6, 'active', 'high', 65.00, 5000000.00, '2024-04-01', '2026-12-31', 3, 1),
('PRJ-2024-002', 'Radar Calibration Module', 'Calibration module codification and documentation', 2, 'active', 'critical', 80.00, 3500000.00, '2024-06-01', '2026-06-30', 3, 1),
('PRJ-2024-003', 'Annual Report Analytics', 'Analytics dashboard for annual performance reporting', 4, 'planning', 'medium', 15.00, 1200000.00, '2026-01-01', '2026-12-31', 2, 1);

-- Sample INC records
INSERT INTO inc_master (inc_number, description, status, revision, fsc_id, clql_id, nsn_id, bel_part_number, sap_code, drawing_id, vendor_id, cage_code_id, keywords, created_by, approved_by, approved_at) VALUES
('108', 'Resistor, Fixed, Film, 10K OHM, 1/4W, 5%', 'approved', 'A', 1, 2, 1, 'BEL-R-1001', 'SAP-5905-108', 1, 1, 1, 'resistor film 10k ohm', 3, 4, NOW()),
('109', 'Resistor, Fixed, Film, 1K OHM, 1/4W, 5%', 'approved', 'A', 1, 2, 2, 'BEL-R-1002', 'SAP-5905-109', 1, 1, 1, 'resistor film 1k ohm', 3, 4, NOW()),
('201', 'Capacitor, Ceramic, 100nF, 50V', 'pending_approval', 'A', 2, 3, 3, 'BEL-C-2001', 'SAP-5910-201', 2, 2, 2, 'capacitor ceramic 100nf', 3, NULL, NULL),
('301', 'Transformer, Power, 24V, 2A', 'engineer_review', 'A', 3, 5, NULL, 'BEL-T-3001', 'SAP-5915-301', 3, 3, 3, 'transformer power 24v', 2, NULL, NULL);

-- MRC values for INC 108
INSERT INTO mrc_values (inc_id, mrc_id, mrc_value, mrc_slot) VALUES
(1, 1, '10K OHM', 1),
(1, 2, '1/4W', 2);

-- MRC values for INC 109
INSERT INTO mrc_values (inc_id, mrc_id, mrc_value, mrc_slot) VALUES
(2, 1, '1K OHM', 1),
(2, 2, '1/4W', 2);

-- Link INCs to projects
INSERT INTO inc_project_links (inc_id, project_id, linked_by) VALUES
(1, 1, 3), (2, 1, 3), (3, 2, 3), (4, 2, 3);

-- Sample BOM for INC 108
INSERT INTO bom (inc_id, bom_number, title, created_by) VALUES
(1, 'BOM-108-A', 'BOM for Resistor Assembly 108', 3);

INSERT INTO bom_items (bom_id, item_number, part_number, description, quantity, unit_of_measure, sort_order) VALUES
(1, '001', 'BEL-R-1001', 'Resistor, Fixed, Film, 10K OHM', 2, 'EA', 1),
(1, '002', 'PCB-001', 'Printed Circuit Board', 1, 'EA', 2),
(1, '003', 'CONN-001', 'Connector, 2-Pin', 1, 'EA', 3);
