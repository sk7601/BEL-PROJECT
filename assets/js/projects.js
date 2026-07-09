/**
 * BEL Enterprise — Project Management (Module 4)
 */

(function () {
    'use strict';

    const cfg = window.BEL_PROJECTS || {};
    const state = { page: 1, perPage: 12, search: '', status: '', priority: '', project: null };

    document.addEventListener('DOMContentLoaded', () => {
        if (cfg.mode === 'detail') initDetail();
        else initList();
    });

    /* ================================================================== */
    /*  LIST MODE                                                          */
    /* ================================================================== */

    async function initList() {
        bindListEvents();
        await loadDepartments();
        await loadProjects();
    }

    function bindListEvents() {
        document.getElementById('btn-add-project')?.addEventListener('click', () => openProjectModal());
        document.getElementById('project-form')?.addEventListener('submit', handleProjectSubmit);

        document.getElementById('project-search')?.addEventListener('input', debounce((e) => {
            state.search = e.target.value.trim();
            state.page = 1;
            loadProjects();
        }, 350));

        ['filter-status', 'filter-priority'].forEach((id) => {
            document.getElementById(id)?.addEventListener('change', (e) => {
                if (id === 'filter-status') state.status = e.target.value;
                if (id === 'filter-priority') state.priority = e.target.value;
                state.page = 1;
                loadProjects();
            });
        });

        bindModalDismiss();
    }

    async function loadDepartments() {
        try {
            const { data } = await apiRequest('/admin/departments');
            if (data.success) {
                const sel = document.getElementById('project_department');
                if (!sel) return;
                data.data.forEach((d) => {
                    const opt = document.createElement('option');
                    opt.value = d.id;
                    opt.textContent = d.name;
                    sel.appendChild(opt);
                });
            }
        } catch (e) { /* optional */ }
    }

    async function loadProjects() {
        const grid = document.getElementById('project-grid');
        if (!grid) return;
        grid.innerHTML = '<div class="bel-table__empty"><i class="fa-solid fa-spinner fa-spin"></i> Loading...</div>';

        const params = new URLSearchParams({ page: state.page, per_page: state.perPage });
        if (state.search) params.set('search', state.search);
        if (state.status) params.set('status', state.status);
        if (state.priority) params.set('priority', state.priority);

        try {
            const { data } = await apiRequest(`/projects?${params}`);
            if (!data.success) {
                grid.innerHTML = `<div class="bel-table__empty">${esc(data.error?.message || 'Failed to load.')}</div>`;
                return;
            }
            renderProjectCards(data.data);
            renderPagination('projects-pagination', data.meta, (p) => { state.page = p; loadProjects(); });
        } catch (e) {
            grid.innerHTML = '<div class="bel-table__empty">Network error.</div>';
        }
    }

    function renderProjectCards(projects) {
        const grid = document.getElementById('project-grid');
        if (!projects.length) {
            grid.innerHTML = '<div class="bel-table__empty">No projects found.</div>';
            return;
        }

        grid.innerHTML = projects.map((p) => `
            <a href="${cfg.portalBase}/project?id=${p.id}" class="bel-project-card">
                <div class="bel-project-card__header">
                    <span class="bel-project-card__code">${esc(p.project_code)}</span>
                    ${statusBadge(p.status)}
                </div>
                <h4 class="bel-project-card__name">${esc(p.name)}</h4>
                <p class="bel-project-card__desc">${esc(truncate(p.description, 100))}</p>
                <div class="bel-progress-bar"><div class="bel-progress-bar__fill" style="width:${p.progress}%"></div></div>
                <div class="bel-project-card__meta">
                    <span><i class="fa-solid fa-flag"></i> ${esc(p.priority)}</span>
                    <span><i class="fa-solid fa-user"></i> ${esc(p.manager?.name || '—')}</span>
                    <span><i class="fa-solid fa-percent"></i> ${p.progress}%</span>
                </div>
            </a>
        `).join('');
    }

    function openProjectModal(project = null) {
        const form = document.getElementById('project-form');
        form.reset();
        document.getElementById('project-id').value = '';
        document.getElementById('project-modal-title').textContent = project ? 'Edit Project' : 'New Project';
        hideEl('project-form-errors');

        if (project) {
            document.getElementById('project-id').value = project.id;
            document.getElementById('project_code').value = project.project_code;
            document.getElementById('project_name').value = project.name;
            document.getElementById('project_description').value = project.description || '';
            document.getElementById('project_status').value = project.status;
            document.getElementById('project_priority').value = project.priority;
            document.getElementById('project_department').value = project.department?.id || '';
            document.getElementById('project_manager').value = project.manager?.id || '';
            document.getElementById('project_start').value = project.start_date || '';
            document.getElementById('project_end').value = project.end_date || '';
            document.getElementById('project_budget').value = project.budget || '';
            document.getElementById('project_progress').value = project.progress || 0;
        }

        openModal('project-modal');
    }

    async function handleProjectSubmit(e) {
        e.preventDefault();
        hideEl('project-form-errors');
        const btn = document.getElementById('project-form-submit');
        setButtonLoading(btn, true);

        const id = document.getElementById('project-id').value;
        const body = {
            project_code: document.getElementById('project_code').value.trim(),
            name: document.getElementById('project_name').value.trim(),
            description: document.getElementById('project_description').value.trim(),
            status: document.getElementById('project_status').value,
            priority: document.getElementById('project_priority').value,
            department_id: document.getElementById('project_department').value || null,
            manager_id: document.getElementById('project_manager').value || null,
            start_date: document.getElementById('project_start').value || null,
            end_date: document.getElementById('project_end').value || null,
            budget: document.getElementById('project_budget').value || null,
            progress: document.getElementById('project_progress').value || 0,
        };

        try {
            const endpoint = id ? `/projects/${id}` : '/projects';
            const method = id ? 'PUT' : 'POST';
            const { data } = await apiRequest(endpoint, method, body);

            if (!data.success) {
                showFormErrors('project-form-errors', data.error);
                setButtonLoading(btn, false);
                return;
            }

            closeModals();
            showAlert('projects-alert', id ? 'Project updated.' : 'Project created.', 'success');

            if (!id) {
                window.location.href = `${cfg.portalBase}/project?id=${data.data.id}`;
            } else {
                await loadProjects();
            }
            setButtonLoading(btn, false);
        } catch (e) {
            showFormErrors('project-form-errors', { message: 'Network error.' });
            setButtonLoading(btn, false);
        }
    }

    /* ================================================================== */
    /*  DETAIL MODE                                                        */
    /* ================================================================== */

    async function initDetail() {
        bindTabEvents();
        bindModalDismiss();
        await loadProjectDetail();
    }

    function bindTabEvents() {
        document.querySelectorAll('.bel-tabs__btn').forEach((btn) => {
            btn.addEventListener('click', async () => {
                document.querySelectorAll('.bel-tabs__btn').forEach((b) => b.classList.remove('bel-tabs__btn--active'));
                document.querySelectorAll('.bel-tab-panel').forEach((p) => p.classList.remove('bel-tab-panel--active'));
                btn.classList.add('bel-tabs__btn--active');
                const panel = document.getElementById('tab-' + btn.dataset.tab);
                panel?.classList.add('bel-tab-panel--active');
                await loadTab(btn.dataset.tab);
            });
        });
    }

    async function loadProjectDetail() {
        const id = cfg.projectId;
        try {
            const { data } = await apiRequest(`/projects/${id}`);
            if (!data.success) {
                document.getElementById('project-header').innerHTML =
                    `<div class="bel-alert bel-alert--error">${esc(data.error?.message || 'Project not found.')}</div>`;
                return;
            }
            state.project = data.data;
            renderProjectHeader(data.data);
            await loadTab('overview');
        } catch (e) {
            document.getElementById('project-header').innerHTML =
                '<div class="bel-alert bel-alert--error">Network error loading project.</div>';
        }
    }

    function renderProjectHeader(p) {
        document.getElementById('project-header').innerHTML = `
            <div class="bel-project-header__main">
                <div>
                    <span class="bel-project-card__code">${esc(p.project_code)}</span>
                    <h2>${esc(p.name)}</h2>
                    <p class="bel-text-muted">${esc(p.description || '')}</p>
                </div>
                <div class="bel-project-header__badges">
                    ${statusBadge(p.status)}
                    <span class="bel-badge bel-badge--info">${esc(p.priority)}</span>
                </div>
            </div>
            <div class="bel-project-header__stats">
                <div class="bel-stat"><span class="bel-stat__value">${p.progress}%</span><span class="bel-stat__label">Progress</span></div>
                <div class="bel-stat"><span class="bel-stat__value">${p.counts?.members || 0}</span><span class="bel-stat__label">Members</span></div>
                <div class="bel-stat"><span class="bel-stat__value">${p.counts?.tasks || 0}</span><span class="bel-stat__label">Tasks</span></div>
                <div class="bel-stat"><span class="bel-stat__value">${p.counts?.milestones || 0}</span><span class="bel-stat__label">Milestones</span></div>
            </div>
            <div class="bel-progress-bar bel-progress-bar--lg"><div class="bel-progress-bar__fill" style="width:${p.progress}%"></div></div>
        `;
        document.title = `${p.project_code} — BEL Enterprise`;
    }

    async function loadTab(tab) {
        const id = cfg.projectId;
        const panel = document.getElementById('tab-' + tab);
        if (!panel) return;

        switch (tab) {
            case 'overview': renderOverview(panel, state.project); break;
            case 'tasks': await loadTasks(panel, id); break;
            case 'milestones': await loadMilestones(panel, id); break;
            case 'members': await loadMembers(panel, id); break;
            case 'risks': await loadRisks(panel, id); break;
            case 'gantt': await loadGantt(panel, id); break;
            case 'comments': await loadComments(panel, id); break;
            case 'activity': await loadActivity(panel, id); break;
        }
    }

    function renderOverview(panel, p) {
        if (!p) return;
        const budget = p.budget ? `₹${Number(p.budget).toLocaleString('en-IN')}` : '—';
        const spent = p.budget_spent ? `₹${Number(p.budget_spent).toLocaleString('en-IN')}` : '—';
        panel.innerHTML = `
            <div class="bel-detail-grid">
                <div class="bel-detail-card">
                    <h4>General</h4>
                    <dl class="bel-dl">
                        <dt>Department</dt><dd>${esc(p.department?.name || '—')}</dd>
                        <dt>Manager</dt><dd>${esc(p.manager?.name || '—')}</dd>
                        <dt>Created By</dt><dd>${esc(p.created_by_name || '—')}</dd>
                        <dt>Created</dt><dd>${fmtDate(p.created_at)}</dd>
                    </dl>
                </div>
                <div class="bel-detail-card">
                    <h4>Schedule & Budget</h4>
                    <dl class="bel-dl">
                        <dt>Start Date</dt><dd>${p.start_date || '—'}</dd>
                        <dt>End Date</dt><dd>${p.end_date || '—'}</dd>
                        <dt>Budget</dt><dd>${budget}</dd>
                        <dt>Spent</dt><dd>${spent}</dd>
                    </dl>
                </div>
            </div>
        `;
    }

    async function loadTasks(panel, id) {
        panel.innerHTML = '<div class="bel-table__empty"><i class="fa-solid fa-spinner fa-spin"></i></div>';
        const { data } = await apiRequest(`/projects/${id}/tasks`);
        const tasks = data.success ? data.data : [];

        let html = '';
        if (cfg.canUpdate) {
            html += `<div class="bel-panel-actions">
                <button class="bel-btn bel-btn--primary bel-btn--sm" id="btn-add-task"><i class="fa-solid fa-plus"></i> Add Task</button>
            </div>
            <form id="quick-task-form" class="bel-inline-form" style="display:none;">
                <input type="text" id="quick-task-title" placeholder="Task title" required>
                <select id="quick-task-status"><option value="todo">To Do</option><option value="in_progress">In Progress</option><option value="done">Done</option></select>
                <button type="submit" class="bel-btn bel-btn--primary bel-btn--sm">Save</button>
            </form>`;
        }

        if (!tasks.length) {
            html += '<div class="bel-table__empty">No tasks yet.</div>';
        } else {
            html += `<div class="bel-table-wrap"><table class="bel-table"><thead><tr>
                <th>Task</th><th>Status</th><th>Priority</th><th>Assignee</th><th>Due</th><th>Progress</th>
                ${cfg.canUpdate ? '<th></th>' : ''}</tr></thead><tbody>`;
            html += tasks.map((t) => `
                <tr>
                    <td><strong>${esc(t.title)}</strong></td>
                    <td>${statusBadge(t.status)}</td>
                    <td>${esc(t.priority)}</td>
                    <td>${esc(t.assignee || '—')}</td>
                    <td>${t.due_date || '—'}</td>
                    <td>${t.progress}%</td>
                    ${cfg.canUpdate ? `<td><button class="bel-btn-icon bel-btn-icon--danger" data-del-task="${t.id}"><i class="fa-solid fa-trash"></i></button></td>` : ''}
                </tr>
            `).join('');
            html += '</tbody></table></div>';
        }

        panel.innerHTML = html;

        document.getElementById('btn-add-task')?.addEventListener('click', () => {
            const f = document.getElementById('quick-task-form');
            f.style.display = f.style.display === 'none' ? 'flex' : 'none';
        });

        document.getElementById('quick-task-form')?.addEventListener('submit', async (e) => {
            e.preventDefault();
            const title = document.getElementById('quick-task-title').value.trim();
            const status = document.getElementById('quick-task-status').value;
            const { data } = await apiRequest(`/projects/${id}/tasks`, 'POST', { title, status });
            if (data.success) { showAlert('project-alert', 'Task added.', 'success'); await loadTasks(panel, id); }
            else showAlert('project-alert', data.error?.message || 'Failed.', 'error');
        });

        panel.querySelectorAll('[data-del-task]').forEach((btn) => {
            btn.addEventListener('click', async () => {
                if (!confirm('Delete this task?')) return;
                await apiRequest(`/projects/${id}/tasks/${btn.dataset.delTask}`, 'DELETE', {});
                await loadTasks(panel, id);
            });
        });
    }

    async function loadMilestones(panel, id) {
        panel.innerHTML = '<div class="bel-table__empty"><i class="fa-solid fa-spinner fa-spin"></i></div>';
        const { data } = await apiRequest(`/projects/${id}/milestones`);
        const items = data.success ? data.data : [];

        let html = cfg.canUpdate ? `<div class="bel-panel-actions">
            <button class="bel-btn bel-btn--primary bel-btn--sm" id="btn-add-milestone"><i class="fa-solid fa-plus"></i> Add Milestone</button>
        </div>
        <form id="quick-milestone-form" class="bel-inline-form" style="display:none;">
            <input type="text" id="ms-title" placeholder="Milestone title" required>
            <input type="date" id="ms-due" required>
            <button type="submit" class="bel-btn bel-btn--primary bel-btn--sm">Save</button>
        </form>` : '';

        if (!items.length) html += '<div class="bel-table__empty">No milestones.</div>';
        else {
            html += '<div class="bel-milestone-list">' + items.map((m) => `
                <div class="bel-milestone-item">
                    <div class="bel-milestone-item__dot bel-milestone-item__dot--${m.status}"></div>
                    <div><strong>${esc(m.title)}</strong><br><small>${m.due_date} — ${esc(m.status)}</small></div>
                    ${cfg.canUpdate && m.status === 'pending' ? `<button class="bel-btn bel-btn--sm bel-btn--secondary" data-achieve-ms="${m.id}">Mark Achieved</button>` : ''}
                </div>
            `).join('') + '</div>';
        }
        panel.innerHTML = html;

        document.getElementById('btn-add-milestone')?.addEventListener('click', () => {
            const f = document.getElementById('quick-milestone-form');
            f.style.display = f.style.display === 'none' ? 'flex' : 'none';
        });

        document.getElementById('quick-milestone-form')?.addEventListener('submit', async (e) => {
            e.preventDefault();
            const { data } = await apiRequest(`/projects/${id}/milestones`, 'POST', {
                title: document.getElementById('ms-title').value.trim(),
                due_date: document.getElementById('ms-due').value,
            });
            if (data.success) await loadMilestones(panel, id);
        });

        panel.querySelectorAll('[data-achieve-ms]').forEach((btn) => {
            btn.addEventListener('click', async () => {
                await apiRequest(`/projects/${id}/milestones/${btn.dataset.achieveMs}`, 'PUT', { status: 'achieved' });
                await loadMilestones(panel, id);
            });
        });
    }

    async function loadMembers(panel, id) {
        panel.innerHTML = '<div class="bel-table__empty"><i class="fa-solid fa-spinner fa-spin"></i></div>';
        const { data } = await apiRequest(`/projects/${id}/members`);
        const members = data.success ? data.data : [];

        let html = cfg.canUpdate ? `<div class="bel-panel-actions">
            <form id="add-member-form" class="bel-inline-form">
                <input type="number" id="member-user-id" placeholder="User ID" required min="1">
                <select id="member-role"><option value="member">Member</option><option value="lead">Lead</option><option value="manager">Manager</option><option value="observer">Observer</option></select>
                <button type="submit" class="bel-btn bel-btn--primary bel-btn--sm">Add</button>
            </form>
        </div>` : '';

        if (!members.length) html += '<div class="bel-table__empty">No members.</div>';
        else {
            html += `<div class="bel-table-wrap"><table class="bel-table"><thead><tr>
                <th>Employee ID</th><th>Name</th><th>Project Role</th><th>System Role</th><th>Joined</th>
                ${cfg.canUpdate ? '<th></th>' : ''}</tr></thead><tbody>`;
            html += members.map((m) => `
                <tr>
                    <td>${esc(m.employee_id)}</td>
                    <td>${esc(m.name)}</td>
                    <td><span class="bel-badge bel-badge--info">${esc(m.role)}</span></td>
                    <td>${esc(m.user_role)}</td>
                    <td>${fmtDate(m.joined_at)}</td>
                    ${cfg.canUpdate ? `<td><button class="bel-btn-icon bel-btn-icon--danger" data-rm-member="${m.user_id}"><i class="fa-solid fa-user-minus"></i></button></td>` : ''}
                </tr>
            `).join('');
            html += '</tbody></table></div>';
        }
        panel.innerHTML = html;

        document.getElementById('add-member-form')?.addEventListener('submit', async (e) => {
            e.preventDefault();
            const { data } = await apiRequest(`/projects/${id}/members`, 'POST', {
                user_id: parseInt(document.getElementById('member-user-id').value, 10),
                role: document.getElementById('member-role').value,
            });
            if (data.success) { showAlert('project-alert', 'Member added.', 'success'); await loadMembers(panel, id); }
            else showAlert('project-alert', data.error?.message || 'Failed.', 'error');
        });

        panel.querySelectorAll('[data-rm-member]').forEach((btn) => {
            btn.addEventListener('click', async () => {
                if (!confirm('Remove this member?')) return;
                await apiRequest(`/projects/${id}/members/${btn.dataset.rmMember}`, 'DELETE', {});
                await loadMembers(panel, id);
            });
        });
    }

    async function loadRisks(panel, id) {
        panel.innerHTML = '<div class="bel-table__empty"><i class="fa-solid fa-spinner fa-spin"></i></div>';
        const { data } = await apiRequest(`/projects/${id}/risks`);
        const risks = data.success ? data.data : [];

        let html = cfg.canUpdate ? `<div class="bel-panel-actions">
            <form id="add-risk-form" class="bel-inline-form">
                <input type="text" id="risk-title" placeholder="Risk title" required>
                <select id="risk-prob"><option value="low">Low Prob.</option><option value="medium" selected>Med Prob.</option><option value="high">High Prob.</option></select>
                <select id="risk-impact"><option value="low">Low Impact</option><option value="medium" selected>Med Impact</option><option value="high">High Impact</option><option value="critical">Critical</option></select>
                <button type="submit" class="bel-btn bel-btn--primary bel-btn--sm">Add Risk</button>
            </form>
        </div>` : '';

        if (!risks.length) html += '<div class="bel-table__empty">No risks identified.</div>';
        else {
            html += risks.map((r) => `
                <div class="bel-risk-card bel-risk-card--${r.impact}">
                    <strong>${esc(r.title)}</strong>
                    <p>${esc(r.description || '')}</p>
                    <div class="bel-risk-card__meta">
                        <span>Probability: ${esc(r.probability)}</span>
                        <span>Impact: ${esc(r.impact)}</span>
                        <span>Status: ${esc(r.status)}</span>
                    </div>
                </div>
            `).join('');
        }
        panel.innerHTML = html;

        document.getElementById('add-risk-form')?.addEventListener('submit', async (e) => {
            e.preventDefault();
            const { data } = await apiRequest(`/projects/${id}/risks`, 'POST', {
                title: document.getElementById('risk-title').value.trim(),
                probability: document.getElementById('risk-prob').value,
                impact: document.getElementById('risk-impact').value,
            });
            if (data.success) await loadRisks(panel, id);
        });
    }

    async function loadGantt(panel, id) {
        panel.innerHTML = '<div class="bel-table__empty"><i class="fa-solid fa-spinner fa-spin"></i></div>';
        const { data } = await apiRequest(`/projects/${id}/gantt`);
        if (!data.success) { panel.innerHTML = '<div class="bel-table__empty">Failed to load Gantt data.</div>'; return; }

        const { tasks, milestones } = data.data;
        let html = '<div class="bel-gantt">';

        if (milestones.length) {
            html += '<h4><i class="fa-solid fa-flag-checkered"></i> Milestones</h4><div class="bel-gantt__milestones">';
            html += milestones.map((m) => `
                <div class="bel-gantt__ms" title="${esc(m.title)}">
                    <span class="bel-gantt__ms-date">${m.date}</span>
                    <span class="bel-gantt__ms-label">${esc(m.title)}</span>
                </div>
            `).join('');
            html += '</div>';
        }

        if (!tasks.length) html += '<div class="bel-table__empty">No tasks for Gantt chart.</div>';
        else {
            html += '<h4><i class="fa-solid fa-bars-staggered"></i> Task Timeline</h4>';
            html += tasks.map((t) => {
                const start = t.start || '—';
                const end = t.end || '—';
                return `
                <div class="bel-gantt__row">
                    <div class="bel-gantt__label" title="${esc(t.title)}">${esc(truncate(t.title, 30))}</div>
                    <div class="bel-gantt__bar-wrap">
                        <div class="bel-gantt__bar bel-gantt__bar--${t.status}" style="width:${Math.max(t.progress, 5)}%">
                            <span>${start} → ${end}</span>
                        </div>
                    </div>
                    <span class="bel-gantt__pct">${t.progress}%</span>
                </div>`;
            }).join('');
        }
        html += '</div>';
        panel.innerHTML = html;
    }

    async function loadComments(panel, id) {
        panel.innerHTML = '<div class="bel-table__empty"><i class="fa-solid fa-spinner fa-spin"></i></div>';
        const { data } = await apiRequest(`/projects/${id}/comments`);
        const comments = data.success ? data.data : [];

        let html = `<form id="comment-form" class="bel-comment-form">
            <textarea id="comment-text" rows="3" placeholder="Add a comment..." required></textarea>
            <button type="submit" class="bel-btn bel-btn--primary bel-btn--sm"><i class="fa-solid fa-paper-plane"></i> Post</button>
        </form>`;

        if (!comments.length) html += '<div class="bel-table__empty">No comments yet.</div>';
        else {
            html += '<div class="bel-comment-list">' + comments.map((c) => `
                <div class="bel-comment">
                    <div class="bel-comment__header">
                        <strong>${esc(c.user_name)}</strong>
                        <span class="bel-badge bel-badge--muted">${esc(c.user_role)}</span>
                        <small>${fmtDate(c.created_at)}</small>
                    </div>
                    <p>${esc(c.comment)}</p>
                </div>
            `).join('') + '</div>';
        }
        panel.innerHTML = html;

        document.getElementById('comment-form')?.addEventListener('submit', async (e) => {
            e.preventDefault();
            const text = document.getElementById('comment-text').value.trim();
            const { data: res } = await apiRequest(`/projects/${id}/comments`, 'POST', { comment: text });
            if (res.success) await loadComments(panel, id);
        });
    }

    async function loadActivity(panel, id) {
        panel.innerHTML = '<div class="bel-table__empty"><i class="fa-solid fa-spinner fa-spin"></i></div>';
        const { data } = await apiRequest(`/projects/${id}/activity`);
        const items = data.success ? data.data : [];

        if (!items.length) { panel.innerHTML = '<div class="bel-table__empty">No activity recorded.</div>'; return; }

        panel.innerHTML = '<div class="bel-activity-feed">' + items.map((a) => `
            <div class="bel-activity-item">
                <div class="bel-activity-item__icon"><i class="fa-solid fa-circle-dot"></i></div>
                <div>
                    <strong>${esc(a.user_name || 'System')}</strong>
                    <span class="bel-text-muted">${esc(a.action)}</span>
                    ${a.entity_type ? `<span class="bel-badge bel-badge--muted">${esc(a.entity_type)}</span>` : ''}
                    <br><small>${fmtDate(a.created_at)}</small>
                </div>
            </div>
        `).join('') + '</div>';
    }

    /* ================================================================== */
    /*  HELPERS                                                            */
    /* ================================================================== */

    function bindModalDismiss() {
        document.querySelectorAll('[data-dismiss="modal"]').forEach((el) => {
            el.addEventListener('click', closeModals);
        });
    }

    function openModal(id) {
        const m = document.getElementById(id);
        m?.classList.add('bel-modal--open');
    }

    function closeModals() {
        document.querySelectorAll('.bel-modal').forEach((m) => m.classList.remove('bel-modal--open'));
    }

    function renderPagination(elId, meta, onPage) {
        const el = document.getElementById(elId);
        if (!el || !meta) return;
        if (meta.total_pages <= 1) {
            el.innerHTML = meta.total ? `<span class="bel-pagination__info">${meta.total} project(s)</span>` : '';
            return;
        }
        el.innerHTML = `
            <button class="bel-btn bel-btn--secondary bel-btn--sm" ${meta.page <= 1 ? 'disabled' : ''} data-page="${meta.page - 1}"><i class="fa-solid fa-chevron-left"></i></button>
            <span class="bel-pagination__info">Page ${meta.page} of ${meta.total_pages}</span>
            <button class="bel-btn bel-btn--secondary bel-btn--sm" ${meta.page >= meta.total_pages ? 'disabled' : ''} data-page="${meta.page + 1}"><i class="fa-solid fa-chevron-right"></i></button>
        `;
        el.querySelectorAll('[data-page]').forEach((btn) => {
            btn.addEventListener('click', () => onPage(parseInt(btn.dataset.page, 10)));
        });
    }

    function statusBadge(status) {
        const map = {
            planning: 'info', active: 'success', on_hold: 'warning', completed: 'success',
            cancelled: 'muted', todo: 'muted', in_progress: 'info', review: 'warning',
            done: 'success', blocked: 'error', pending: 'warning', achieved: 'success',
        };
        const cls = map[status] || 'muted';
        const label = (status || '').replace(/_/g, ' ');
        return `<span class="bel-badge bel-badge--${cls}">${esc(label)}</span>`;
    }

    function showAlert(id, msg, type) {
        const el = document.getElementById(id);
        if (!el) return;
        el.className = `bel-alert bel-alert--${type}`;
        el.innerHTML = msg;
        el.style.display = 'flex';
        setTimeout(() => { el.style.display = 'none'; }, 4000);
    }

    function showFormErrors(id, error) {
        const el = document.getElementById(id);
        if (!el) return;
        let html = esc(error?.message || 'Error');
        if (error?.details) {
            html += '<ul>' + Object.values(error.details).flat().map((m) => `<li>${esc(m)}</li>`).join('') + '</ul>';
        }
        el.innerHTML = html;
        el.style.display = 'block';
    }

    function hideEl(id) { const el = document.getElementById(id); if (el) el.style.display = 'none'; }
    function esc(s) { if (!s && s !== 0) return ''; const d = document.createElement('div'); d.textContent = String(s); return d.innerHTML; }
    function truncate(s, n) { return s && s.length > n ? s.slice(0, n) + '…' : (s || ''); }
    function fmtDate(s) { if (!s) return '—'; return new Date(s).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }); }
    function debounce(fn, ms) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; }
})();
