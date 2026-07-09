const pool = require('../config/database');
const { addAuditLog } = require('./authService');

async function list(query, currentUser) {
  try {
    const page = parseInt(query.page) || 1;
    const perPage = parseInt(query.perPage) || 20;
    const offset = (page - 1) * perPage;
    const search = query.search || '';
    const status = query.status || '';
    const departmentId = query.departmentId || '';
    const priority = query.priority || '';
    const sortBy = query.sortBy || 'created_at';
    const sortDir = (query.sortDir || 'DESC').toUpperCase() === 'ASC' ? 'ASC' : 'DESC';
    const allowedSort = ['created_at', 'name', 'status', 'priority', 'progress', 'start_date', 'end_date'];
    if (!allowedSort.includes(sortBy)) {
      return { success: false, error: { code: 'VALIDATION_ERROR', message: 'Invalid sort field.' } };
    }

    let where = 'WHERE p.deleted_at IS NULL';
    const params = [];

    if (!canViewAllProjects(currentUser)) {
      where += ' AND (p.manager_id = ? OR EXISTS (SELECT 1 FROM project_members pm WHERE pm.project_id = p.id AND pm.user_id = ? AND pm.left_at IS NULL))';
      params.push(currentUser.id, currentUser.id);
    }

    if (search) {
      where += ' AND (p.project_code LIKE ? OR p.name LIKE ? OR p.description LIKE ?)';
      const s = `%${search}%`;
      params.push(s, s, s);
    }
    if (status) {
      where += ' AND p.status = ?';
      params.push(status);
    }
    if (departmentId) {
      where += ' AND p.department_id = ?';
      params.push(departmentId);
    }
    if (priority) {
      where += ' AND p.priority = ?';
      params.push(priority);
    }

    const [countRows] = await pool.query(`SELECT COUNT(*) as total FROM projects p ${where}`, params);
    const total = countRows[0].total;

    const sql = `
      SELECT p.*, d.name as department_name,
             u.first_name as manager_first, u.last_name as manager_last,
             creator.first_name as created_by_first, creator.last_name as created_by_last
      FROM projects p
      LEFT JOIN departments d ON p.department_id = d.id
      LEFT JOIN users u ON p.manager_id = u.id
      LEFT JOIN users creator ON p.created_by = creator.id
      ${where}
      ORDER BY p.${sortBy} ${sortDir}
      LIMIT ? OFFSET ?`;
    params.push(perPage, offset);

    const [rows] = await pool.query(sql, params);
    return {
      success: true,
      data: {
        items: rows,
        pagination: { page, perPage, total, totalPages: Math.ceil(total / perPage) },
      },
    };
  } catch (err) {
    return { success: false, error: { code: 'INTERNAL_ERROR', message: err.message } };
  }
}

async function get(id, currentUser) {
  try {
    if (!(await canAccessProject(id, currentUser))) {
      return { success: false, error: { code: 'ACCESS_DENIED', message: 'Access denied.' } };
    }

    const [rows] = await pool.query(
      `SELECT p.*, d.name as department_name,
              u.first_name as manager_first, u.last_name as manager_last,
              creator.first_name as created_by_first, creator.last_name as created_by_last
       FROM projects p
       LEFT JOIN departments d ON p.department_id = d.id
       LEFT JOIN users u ON p.manager_id = u.id
       LEFT JOIN users creator ON p.created_by = creator.id
       WHERE p.id = ? AND p.deleted_at IS NULL`,
      [id]
    );
    if (rows.length === 0) {
      return { success: false, error: { code: 'NOT_FOUND', message: 'Project not found.' } };
    }
    return { success: true, data: rows[0] };
  } catch (err) {
    return { success: false, error: { code: 'INTERNAL_ERROR', message: err.message } };
  }
}

async function create(input, userId) {
  try {
    const { projectCode, name, description, departmentId, priority, budget,
            startDate, endDate, managerId } = input;

    if (!projectCode || !name) {
      return { success: false, error: { code: 'VALIDATION_ERROR', message: 'Project code and name are required.' } };
    }

    const [existing] = await pool.query(
      'SELECT id FROM projects WHERE project_code = ? AND deleted_at IS NULL',
      [projectCode]
    );
    if (existing.length > 0) {
      return { success: false, error: { code: 'DUPLICATE', message: 'Project code already exists.' } };
    }

    const [result] = await pool.query(
      `INSERT INTO projects (project_code, name, description, department_id, status, priority,
        budget, start_date, end_date, manager_id, created_by)
       VALUES (?, ?, ?, ?, 'planning', ?, ?, ?, ?, ?, ?)`,
      [projectCode, name, description || null, departmentId || null,
       priority || 'medium', budget || null, startDate || null, endDate || null,
       managerId || null, userId]
    );
    const projectId = result.insertId;

    await logActivity(projectId, userId, 'project_created', 'project', projectId, { projectCode, name });

    await addAuditLog(userId, 'PROJECT_CREATED', 'project', 'project', projectId, null, { projectCode, name }, null, null, `Created project ${projectCode}`);

    return { success: true, data: { id: projectId, message: 'Project created successfully.' } };
  } catch (err) {
    return { success: false, error: { code: 'INTERNAL_ERROR', message: err.message } };
  }
}

async function update(id, input, userId, currentUser) {
  try {
    if (!(await canAccessProject(id, currentUser))) {
      return { success: false, error: { code: 'ACCESS_DENIED', message: 'Access denied.' } };
    }

    const [existing] = await pool.query(
      'SELECT * FROM projects WHERE id = ? AND deleted_at IS NULL',
      [id]
    );
    if (existing.length === 0) {
      return { success: false, error: { code: 'NOT_FOUND', message: 'Project not found.' } };
    }

    const allowedFields = [
      'name', 'description', 'departmentId', 'status', 'priority', 'progress',
      'budget', 'budgetSpent', 'startDate', 'endDate', 'actualEndDate', 'managerId',
    ];
    const updates = [];
    const params = [];

    for (const field of allowedFields) {
      if (input[field] !== undefined) {
        const snakeField = field.replace(/[A-Z]/g, c => `_${c.toLowerCase()}`);
        updates.push(`${snakeField} = ?`);
        params.push(input[field]);
      }
    }

    if (updates.length === 0) {
      return { success: false, error: { code: 'VALIDATION_ERROR', message: 'No fields to update.' } };
    }

    params.push(id);
    await pool.query(`UPDATE projects SET ${updates.join(', ')} WHERE id = ?`, params);

    await logActivity(id, userId, 'project_updated', 'project', id, input);
    await addAuditLog(userId, 'PROJECT_UPDATED', 'project', 'project', id, existing[0], input, null, null, 'Project updated');

    return { success: true, data: { message: 'Project updated successfully.' } };
  } catch (err) {
    return { success: false, error: { code: 'INTERNAL_ERROR', message: err.message } };
  }
}

async function deleteProject(id, userId, currentUser) {
  try {
    if (!(await canAccessProject(id, currentUser))) {
      return { success: false, error: { code: 'ACCESS_DENIED', message: 'Access denied.' } };
    }

    const [existing] = await pool.query(
      'SELECT * FROM projects WHERE id = ? AND deleted_at IS NULL',
      [id]
    );
    if (existing.length === 0) {
      return { success: false, error: { code: 'NOT_FOUND', message: 'Project not found.' } };
    }

    await pool.query('UPDATE projects SET deleted_at = NOW() WHERE id = ?', [id]);

    await logActivity(id, userId, 'project_deleted', 'project', id, null);
    await addAuditLog(userId, 'PROJECT_DELETED', 'project', 'project', id, existing[0], null, null, null, 'Project deleted');

    return { success: true, data: { message: 'Project deleted successfully.' } };
  } catch (err) {
    return { success: false, error: { code: 'INTERNAL_ERROR', message: err.message } };
  }
}

async function getMembers(projectId, currentUser) {
  try {
    if (!(await canAccessProject(projectId, currentUser))) {
      return { success: false, error: { code: 'ACCESS_DENIED', message: 'Access denied.' } };
    }
    const [rows] = await pool.query(
      `SELECT pm.*, u.employee_id, u.first_name, u.last_name, u.email, u.avatar, d.name as department_name
       FROM project_members pm
       JOIN users u ON pm.user_id = u.id
       LEFT JOIN departments d ON u.department_id = d.id
       WHERE pm.project_id = ? AND pm.left_at IS NULL
       ORDER BY pm.role, u.last_name`,
      [projectId]
    );
    return { success: true, data: rows };
  } catch (err) {
    return { success: false, error: { code: 'INTERNAL_ERROR', message: err.message } };
  }
}

async function addMember(projectId, input, userId, currentUser) {
  try {
    if (!(await canAccessProject(projectId, currentUser))) {
      return { success: false, error: { code: 'ACCESS_DENIED', message: 'Access denied.' } };
    }
    const { memberUserId, role } = input;
    if (!memberUserId) {
      return { success: false, error: { code: 'VALIDATION_ERROR', message: 'User ID is required.' } };
    }

    const [existing] = await pool.query(
      'SELECT id FROM project_members WHERE project_id = ? AND user_id = ? AND left_at IS NULL',
      [projectId, memberUserId]
    );
    if (existing.length > 0) {
      return { success: false, error: { code: 'DUPLICATE', message: 'User is already a member.' } };
    }

    await pool.query(
      'INSERT INTO project_members (project_id, user_id, role) VALUES (?, ?, ?)',
      [projectId, memberUserId, role || 'member']
    );

    await logActivity(projectId, userId, 'member_added', 'project_member', memberUserId, { role: role || 'member' });

    return { success: true, data: { message: 'Member added successfully.' } };
  } catch (err) {
    return { success: false, error: { code: 'INTERNAL_ERROR', message: err.message } };
  }
}

async function removeMember(projectId, memberUserId, userId, currentUser) {
  try {
    if (!(await canAccessProject(projectId, currentUser))) {
      return { success: false, error: { code: 'ACCESS_DENIED', message: 'Access denied.' } };
    }
    await pool.query(
      'UPDATE project_members SET left_at = NOW() WHERE project_id = ? AND user_id = ? AND left_at IS NULL',
      [projectId, memberUserId]
    );

    await logActivity(projectId, userId, 'member_removed', 'project_member', memberUserId, null);

    return { success: true, data: { message: 'Member removed successfully.' } };
  } catch (err) {
    return { success: false, error: { code: 'INTERNAL_ERROR', message: err.message } };
  }
}

async function getTasks(projectId, currentUser) {
  try {
    if (!(await canAccessProject(projectId, currentUser))) {
      return { success: false, error: { code: 'ACCESS_DENIED', message: 'Access denied.' } };
    }
    const [rows] = await pool.query(
      `SELECT t.*, u.first_name as assigned_first, u.last_name as assigned_last,
              creator.first_name as created_by_first, creator.last_name as created_by_last
       FROM project_tasks t
       LEFT JOIN users u ON t.assigned_to = u.id
       LEFT JOIN users creator ON t.created_by = creator.id
       WHERE t.project_id = ? AND t.deleted_at IS NULL
       ORDER BY t.sort_order, t.created_at`,
      [projectId]
    );
    return { success: true, data: rows };
  } catch (err) {
    return { success: false, error: { code: 'INTERNAL_ERROR', message: err.message } };
  }
}

async function createTask(projectId, input, userId, currentUser) {
  try {
    if (!(await canAccessProject(projectId, currentUser))) {
      return { success: false, error: { code: 'ACCESS_DENIED', message: 'Access denied.' } };
    }
    const { title, description, assignedTo, priority, startDate, dueDate,
            estimatedHours, parentTaskId } = input;
    if (!title) {
      return { success: false, error: { code: 'VALIDATION_ERROR', message: 'Title is required.' } };
    }

    const [result] = await pool.query(
      `INSERT INTO project_tasks (project_id, parent_task_id, title, description, status, priority,
        assigned_to, start_date, due_date, estimated_hours, created_by)
       VALUES (?, ?, ?, ?, 'todo', ?, ?, ?, ?, ?, ?)`,
      [projectId, parentTaskId || null, title, description || null,
       priority || 'medium', assignedTo || null, startDate || null, dueDate || null,
       estimatedHours || null, userId]
    );

    await logActivity(projectId, userId, 'task_created', 'task', result.insertId, { title });
    await addTimelineEvent(projectId, 'task', `Task created: ${title}`, result.insertId, userId);

    return { success: true, data: { id: result.insertId, message: 'Task created.' } };
  } catch (err) {
    return { success: false, error: { code: 'INTERNAL_ERROR', message: err.message } };
  }
}

async function updateTask(projectId, taskId, input, userId, currentUser) {
  try {
    if (!(await canAccessProject(projectId, currentUser))) {
      return { success: false, error: { code: 'ACCESS_DENIED', message: 'Access denied.' } };
    }
    const allowedFields = ['title', 'description', 'status', 'priority', 'progress',
      'assignedTo', 'startDate', 'dueDate', 'estimatedHours', 'actualHours', 'sortOrder'];
    const updates = [];
    const params = [];
    for (const field of allowedFields) {
      if (input[field] !== undefined) {
        const snakeField = field.replace(/[A-Z]/g, c => `_${c.toLowerCase()}`);
        updates.push(`${snakeField} = ?`);
        params.push(input[field]);
      }
    }
    if (updates.length === 0) {
      return { success: false, error: { code: 'VALIDATION_ERROR', message: 'No fields to update.' } };
    }
    if (input.status === 'done') {
      updates.push('completed_at = NOW()');
    }
    params.push(taskId);
    await pool.query(`UPDATE project_tasks SET ${updates.join(', ')} WHERE id = ? AND project_id = ?`, [...params, projectId]);

    await logActivity(projectId, userId, 'task_updated', 'task', taskId, input);
    return { success: true, data: { message: 'Task updated.' } };
  } catch (err) {
    return { success: false, error: { code: 'INTERNAL_ERROR', message: err.message } };
  }
}

async function deleteTask(projectId, taskId, userId, currentUser) {
  try {
    if (!(await canAccessProject(projectId, currentUser))) {
      return { success: false, error: { code: 'ACCESS_DENIED', message: 'Access denied.' } };
    }
    await pool.query('UPDATE project_tasks SET deleted_at = NOW() WHERE id = ? AND project_id = ?', [taskId, projectId]);
    await logActivity(projectId, userId, 'task_deleted', 'task', taskId, null);
    return { success: true, data: { message: 'Task deleted.' } };
  } catch (err) {
    return { success: false, error: { code: 'INTERNAL_ERROR', message: err.message } };
  }
}

async function getMilestones(projectId, currentUser) {
  try {
    if (!(await canAccessProject(projectId, currentUser))) {
      return { success: false, error: { code: 'ACCESS_DENIED', message: 'Access denied.' } };
    }
    const [rows] = await pool.query(
      `SELECT m.*, u.first_name, u.last_name
       FROM milestones m
       LEFT JOIN users u ON m.created_by = u.id
       WHERE m.project_id = ?
       ORDER BY m.due_date`,
      [projectId]
    );
    return { success: true, data: rows };
  } catch (err) {
    return { success: false, error: { code: 'INTERNAL_ERROR', message: err.message } };
  }
}

async function createMilestone(projectId, input, userId, currentUser) {
  try {
    if (!(await canAccessProject(projectId, currentUser))) {
      return { success: false, error: { code: 'ACCESS_DENIED', message: 'Access denied.' } };
    }
    const { title, description, dueDate } = input;
    if (!title || !dueDate) {
      return { success: false, error: { code: 'VALIDATION_ERROR', message: 'Title and due date are required.' } };
    }
    const [result] = await pool.query(
      'INSERT INTO milestones (project_id, title, description, due_date, created_by) VALUES (?, ?, ?, ?, ?)',
      [projectId, title, description || null, dueDate, userId]
    );
    await logActivity(projectId, userId, 'milestone_created', 'milestone', result.insertId, { title });
    await addTimelineEvent(projectId, 'milestone', `Milestone: ${title}`, result.insertId, userId);
    return { success: true, data: { id: result.insertId, message: 'Milestone created.' } };
  } catch (err) {
    return { success: false, error: { code: 'INTERNAL_ERROR', message: err.message } };
  }
}

async function updateMilestone(projectId, milestoneId, input, userId, currentUser) {
  try {
    if (!(await canAccessProject(projectId, currentUser))) {
      return { success: false, error: { code: 'ACCESS_DENIED', message: 'Access denied.' } };
    }
    const allowedFields = ['title', 'description', 'dueDate', 'status'];
    const updates = [];
    const params = [];
    for (const field of allowedFields) {
      if (input[field] !== undefined) {
        const snakeField = field.replace(/[A-Z]/g, c => `_${c.toLowerCase()}`);
        updates.push(`${snakeField} = ?`);
        params.push(input[field]);
      }
    }
    if (input.status === 'achieved') {
      updates.push('achieved_at = NOW()');
    }
    if (updates.length === 0) {
      return { success: false, error: { code: 'VALIDATION_ERROR', message: 'No fields to update.' } };
    }
    params.push(milestoneId);
    await pool.query(`UPDATE milestones SET ${updates.join(', ')} WHERE id = ? AND project_id = ?`, [...params, projectId]);
    await logActivity(projectId, userId, 'milestone_updated', 'milestone', milestoneId, input);
    return { success: true, data: { message: 'Milestone updated.' } };
  } catch (err) {
    return { success: false, error: { code: 'INTERNAL_ERROR', message: err.message } };
  }
}

async function getRisks(projectId, currentUser) {
  try {
    if (!(await canAccessProject(projectId, currentUser))) {
      return { success: false, error: { code: 'ACCESS_DENIED', message: 'Access denied.' } };
    }
    const [rows] = await pool.query(
      `SELECT r.*, u.first_name as owner_first, u.last_name as owner_last,
              creator.first_name as created_by_first, creator.last_name as created_by_last
       FROM project_risks r
       LEFT JOIN users u ON r.owner_id = u.id
       LEFT JOIN users creator ON r.created_by = creator.id
       WHERE r.project_id = ?
       ORDER BY FIELD(r.status, 'identified', 'mitigating', 'resolved', 'accepted'), r.created_at DESC`,
      [projectId]
    );
    return { success: true, data: rows };
  } catch (err) {
    return { success: false, error: { code: 'INTERNAL_ERROR', message: err.message } };
  }
}

async function createRisk(projectId, input, userId, currentUser) {
  try {
    if (!(await canAccessProject(projectId, currentUser))) {
      return { success: false, error: { code: 'ACCESS_DENIED', message: 'Access denied.' } };
    }
    const { title, description, probability, impact, mitigationPlan, ownerId } = input;
    if (!title) {
      return { success: false, error: { code: 'VALIDATION_ERROR', message: 'Title is required.' } };
    }
    const [result] = await pool.query(
      `INSERT INTO project_risks (project_id, title, description, probability, impact, mitigation_plan, owner_id, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [projectId, title, description || null, probability || 'medium', impact || 'medium',
       mitigationPlan || null, ownerId || null, userId]
    );
    await logActivity(projectId, userId, 'risk_created', 'risk', result.insertId, { title });
    return { success: true, data: { id: result.insertId, message: 'Risk created.' } };
  } catch (err) {
    return { success: false, error: { code: 'INTERNAL_ERROR', message: err.message } };
  }
}

async function getComments(projectId, currentUser) {
  try {
    if (!(await canAccessProject(projectId, currentUser))) {
      return { success: false, error: { code: 'ACCESS_DENIED', message: 'Access denied.' } };
    }
    const [rows] = await pool.query(
      `SELECT c.*, u.employee_id, u.first_name, u.last_name, u.avatar
       FROM project_comments c
       JOIN users u ON c.user_id = u.id
       WHERE c.project_id = ? AND c.deleted_at IS NULL
       ORDER BY c.created_at DESC`,
      [projectId]
    );
    return { success: true, data: rows };
  } catch (err) {
    return { success: false, error: { code: 'INTERNAL_ERROR', message: err.message } };
  }
}

async function addComment(projectId, input, userId, currentUser) {
  try {
    if (!(await canAccessProject(projectId, currentUser))) {
      return { success: false, error: { code: 'ACCESS_DENIED', message: 'Access denied.' } };
    }
    const { comment } = input;
    if (!comment) {
      return { success: false, error: { code: 'VALIDATION_ERROR', message: 'Comment is required.' } };
    }
    const [result] = await pool.query(
      'INSERT INTO project_comments (project_id, user_id, comment) VALUES (?, ?, ?)',
      [projectId, userId, comment]
    );
    await logActivity(projectId, userId, 'comment_added', 'comment', result.insertId, null);
    await addTimelineEvent(projectId, 'comment', `Comment added`, result.insertId, userId);
    return { success: true, data: { id: result.insertId, message: 'Comment added.' } };
  } catch (err) {
    return { success: false, error: { code: 'INTERNAL_ERROR', message: err.message } };
  }
}

async function getActivity(projectId, currentUser) {
  try {
    if (!(await canAccessProject(projectId, currentUser))) {
      return { success: false, error: { code: 'ACCESS_DENIED', message: 'Access denied.' } };
    }
    const [rows] = await pool.query(
      `SELECT pa.*, u.first_name, u.last_name, u.avatar
       FROM project_activity pa
       LEFT JOIN users u ON pa.user_id = u.id
       WHERE pa.project_id = ?
       ORDER BY pa.created_at DESC
       LIMIT 50`,
      [projectId]
    );
    return { success: true, data: rows };
  } catch (err) {
    return { success: false, error: { code: 'INTERNAL_ERROR', message: err.message } };
  }
}

async function getTimeline(projectId, currentUser) {
  try {
    if (!(await canAccessProject(projectId, currentUser))) {
      return { success: false, error: { code: 'ACCESS_DENIED', message: 'Access denied.' } };
    }
    const [rows] = await pool.query(
      `SELECT t.*, u.first_name, u.last_name
       FROM project_timeline t
       LEFT JOIN users u ON t.created_by = u.id
       WHERE t.project_id = ?
       ORDER BY t.event_date DESC
       LIMIT 100`,
      [projectId]
    );
    return { success: true, data: rows };
  } catch (err) {
    return { success: false, error: { code: 'INTERNAL_ERROR', message: err.message } };
  }
}

async function getGantt(projectId, currentUser) {
  try {
    if (!(await canAccessProject(projectId, currentUser))) {
      return { success: false, error: { code: 'ACCESS_DENIED', message: 'Access denied.' } };
    }
    const [tasks] = await pool.query(
      `SELECT id, parent_task_id as parentId, title, start_date as start, due_date as end,
              progress, status, assigned_to as assignedTo,
              estimated_hours as estimatedHours, actual_hours as actualHours
       FROM project_tasks
       WHERE project_id = ? AND deleted_at IS NULL
       ORDER BY sort_order`,
      [projectId]
    );
    const [milestones] = await pool.query(
      `SELECT id, title, due_date as date, status
       FROM milestones WHERE project_id = ?
       ORDER BY due_date`,
      [projectId]
    );
    const [deps] = await pool.query(
      `SELECT task_id as fromId, depends_on_task_id as toId, dependency_type as type
       FROM project_task_dependencies
       WHERE task_id IN (SELECT id FROM project_tasks WHERE project_id = ? AND deleted_at IS NULL)`,
      [projectId]
    );
    return { success: true, data: { tasks, milestones, dependencies: deps } };
  } catch (err) {
    return { success: false, error: { code: 'INTERNAL_ERROR', message: err.message } };
  }
}

async function getStats(currentUser) {
  try {
    let where = 'WHERE p.deleted_at IS NULL';
    const params = [];
    if (!canViewAllProjects(currentUser)) {
      where += ' AND (p.manager_id = ? OR EXISTS (SELECT 1 FROM project_members pm WHERE pm.project_id = p.id AND pm.user_id = ? AND pm.left_at IS NULL))';
      params.push(currentUser.id, currentUser.id);
    }

    const [byStatus] = await pool.query(
      `SELECT p.status, COUNT(*) as count FROM projects p ${where} GROUP BY p.status`,
      params
    );
    const [totalRow] = await pool.query(
      `SELECT COUNT(*) as total, COALESCE(SUM(p.budget), 0) as totalBudget,
              COALESCE(SUM(p.budget_spent), 0) as totalSpent
       FROM projects p ${where}`,
      params
    );
    const byPriority = await pool.query(
      `SELECT p.priority, COUNT(*) as count FROM projects p ${where} GROUP BY p.priority`,
      params
    );

    return {
      success: true,
      data: {
        total: totalRow[0].total,
        totalBudget: totalRow[0].totalBudget,
        totalSpent: totalRow[0].totalSpent,
        byStatus: byStatus.reduce((acc, r) => { acc[r.status] = r.count; return acc; }, {}),
        byPriority: byPriority[0].reduce((acc, r) => { acc[r.priority] = r.count; return acc; }, {}),
      },
    };
  } catch (err) {
    return { success: false, error: { code: 'INTERNAL_ERROR', message: err.message } };
  }
}

function canViewAllProjects(user) {
  return user && ['admin', 'approver'].includes(user.role);
}

async function canAccessProject(projectId, user) {
  if (!user) return false;
  if (['admin', 'approver'].includes(user.role)) return true;
  try {
    const [rows] = await pool.query(
      `SELECT 1 FROM projects p
       LEFT JOIN project_members pm ON pm.project_id = p.id AND pm.user_id = ? AND pm.left_at IS NULL
       WHERE p.id = ? AND p.deleted_at IS NULL AND (p.manager_id = ? OR pm.id IS NOT NULL)`,
      [user.id, projectId, user.id]
    );
    return rows.length > 0;
  } catch {
    return false;
  }
}

async function logActivity(projectId, userId, action, entityType, entityId, details) {
  await pool.query(
    'INSERT INTO project_activity (project_id, user_id, action, entity_type, entity_id, details) VALUES (?, ?, ?, ?, ?, ?)',
    [projectId, userId, action, entityType, entityId, details ? JSON.stringify(details) : null]
  );
}

async function addTimelineEvent(projectId, eventType, title, referenceId, userId) {
  await pool.query(
    'INSERT INTO project_timeline (project_id, event_type, title, reference_id, created_by) VALUES (?, ?, ?, ?, ?)',
    [projectId, eventType, title, referenceId, userId]
  );
}

module.exports = {
  list, get, create, update, delete: deleteProject,
  getMembers, addMember, removeMember,
  getTasks, createTask, updateTask, deleteTask,
  getMilestones, createMilestone, updateMilestone,
  getRisks, createRisk,
  getComments, addComment,
  getActivity, getTimeline, getGantt, getStats,
  canViewAllProjects, canAccessProject,
};
