/**
 * BEL Enterprise — User Management (Module 3)
 */

(function () {
    'use strict';

    const state = {
        page: 1,
        perPage: 25,
        search: '',
        roleId: '',
        departmentId: '',
        isActive: '',
        roles: [],
        departments: [],
        searchTimer: null,
    };

    document.addEventListener('DOMContentLoaded', init);

    async function init() {
        await loadMeta();
        bindEvents();
        await loadUsers();
    }

    function bindEvents() {
        document.getElementById('btn-add-user')?.addEventListener('click', () => openUserModal());
        document.getElementById('user-form')?.addEventListener('submit', handleUserSubmit);
        document.getElementById('reset-form')?.addEventListener('submit', handleResetSubmit);
        document.getElementById('confirm-delete')?.addEventListener('click', handleDeleteConfirm);

        document.getElementById('user-search')?.addEventListener('input', (e) => {
            clearTimeout(state.searchTimer);
            state.searchTimer = setTimeout(() => {
                state.search = e.target.value.trim();
                state.page = 1;
                loadUsers();
            }, 350);
        });

        ['filter-role', 'filter-department', 'filter-status'].forEach((id) => {
            document.getElementById(id)?.addEventListener('change', (e) => {
                if (id === 'filter-role') state.roleId = e.target.value;
                if (id === 'filter-department') state.departmentId = e.target.value;
                if (id === 'filter-status') state.isActive = e.target.value;
                state.page = 1;
                loadUsers();
            });
        });

        document.getElementById('generate-password')?.addEventListener('change', (e) => {
            const manual = document.getElementById('manual-password-group');
            if (manual) manual.style.display = e.target.checked ? 'none' : 'block';
        });

        document.querySelectorAll('[data-dismiss="modal"]').forEach((el) => {
            el.addEventListener('click', () => closeModals());
        });

        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') closeModals();
        });
    }

    async function loadMeta() {
        try {
            const [rolesRes, deptRes] = await Promise.all([
                apiRequest('/admin/roles'),
                apiRequest('/admin/departments'),
            ]);

            if (rolesRes.data.success) {
                state.roles = rolesRes.data.data;
                populateSelect('filter-role', state.roles, 'id', 'name', 'All Roles');
                populateSelect('role_id', state.roles, 'id', 'name');
            }

            if (deptRes.data.success) {
                state.departments = deptRes.data.data;
                populateSelect('filter-department', state.departments, 'id', 'name', 'All Departments');
                populateSelect('department_id', state.departments, 'id', 'name', '— None —', true);
            }
        } catch (err) {
            showAlert('Failed to load roles and departments.', 'error');
        }
    }

    function populateSelect(id, items, valueKey, labelKey, firstLabel = null, skipFirst = false) {
        const select = document.getElementById(id);
        if (!select) return;

        const current = select.value;
        select.innerHTML = '';

        if (firstLabel !== null && !skipFirst) {
            const opt = document.createElement('option');
            opt.value = '';
            opt.textContent = firstLabel;
            select.appendChild(opt);
        }

        if (skipFirst) {
            const opt = document.createElement('option');
            opt.value = '';
            opt.textContent = firstLabel || '— None —';
            select.appendChild(opt);
        }

        items.forEach((item) => {
            const opt = document.createElement('option');
            opt.value = item[valueKey];
            opt.textContent = item[labelKey];
            select.appendChild(opt);
        });

        if (current) select.value = current;
    }

    async function loadUsers() {
        const tbody = document.getElementById('users-tbody');
        if (!tbody) return;

        tbody.innerHTML = '<tr><td colspan="8" class="bel-table__empty"><i class="fa-solid fa-spinner fa-spin"></i> Loading...</td></tr>';

        const params = new URLSearchParams({
            page: state.page,
            per_page: state.perPage,
        });
        if (state.search) params.set('search', state.search);
        if (state.roleId) params.set('role_id', state.roleId);
        if (state.departmentId) params.set('department_id', state.departmentId);
        if (state.isActive !== '') params.set('is_active', state.isActive);

        try {
            const { data } = await apiRequest(`/users?${params}`);
            if (!data.success) {
                tbody.innerHTML = `<tr><td colspan="8" class="bel-table__empty">${escapeHtml(data.error?.message || 'Failed to load users.')}</td></tr>`;
                return;
            }

            renderUsers(data.data);
            renderPagination(data.meta);
        } catch (err) {
            tbody.innerHTML = '<tr><td colspan="8" class="bel-table__empty">Network error loading users.</td></tr>';
        }
    }

    function renderUsers(users) {
        const tbody = document.getElementById('users-tbody');
        if (!tbody) return;

        if (!users.length) {
            tbody.innerHTML = '<tr><td colspan="8" class="bel-table__empty">No users found.</td></tr>';
            return;
        }

        tbody.innerHTML = users.map((u) => `
            <tr data-id="${u.id}">
                <td><strong>${escapeHtml(u.employee_id)}</strong></td>
                <td>${escapeHtml(u.name)}</td>
                <td>${escapeHtml(u.email || '—')}</td>
                <td><span class="bel-badge bel-badge--info">${escapeHtml(u.role?.name || '')}</span></td>
                <td>${escapeHtml(u.department?.name || '—')}</td>
                <td>${u.is_active
                    ? '<span class="bel-badge bel-badge--success">Active</span>'
                    : '<span class="bel-badge bel-badge--muted">Inactive</span>'}</td>
                <td>${formatDate(u.last_login_at)}</td>
                <td class="bel-table__actions">
                    <button type="button" class="bel-btn-icon" title="Edit" data-action="edit" data-id="${u.id}">
                        <i class="fa-solid fa-pen"></i>
                    </button>
                    <button type="button" class="bel-btn-icon" title="Reset Password" data-action="reset" data-id="${u.id}" data-name="${escapeAttr(u.name)}">
                        <i class="fa-solid fa-key"></i>
                    </button>
                    <button type="button" class="bel-btn-icon bel-btn-icon--danger" title="Delete" data-action="delete" data-id="${u.id}" data-name="${escapeAttr(u.name)}">
                        <i class="fa-solid fa-trash"></i>
                    </button>
                </td>
            </tr>
        `).join('');

        tbody.querySelectorAll('[data-action]').forEach((btn) => {
            btn.addEventListener('click', () => {
                const id = parseInt(btn.dataset.id, 10);
                const action = btn.dataset.action;
                if (action === 'edit') editUser(id);
                if (action === 'reset') openResetModal(id, btn.dataset.name);
                if (action === 'delete') openDeleteModal(id, btn.dataset.name);
            });
        });
    }

    function renderPagination(meta) {
        const el = document.getElementById('users-pagination');
        if (!el || !meta) return;

        if (meta.total_pages <= 1) {
            el.innerHTML = meta.total ? `<span class="bel-pagination__info">${meta.total} user(s)</span>` : '';
            return;
        }

        el.innerHTML = `
            <button type="button" class="bel-btn bel-btn--secondary bel-btn--sm" ${meta.page <= 1 ? 'disabled' : ''} data-page="${meta.page - 1}">
                <i class="fa-solid fa-chevron-left"></i> Prev
            </button>
            <span class="bel-pagination__info">Page ${meta.page} of ${meta.total_pages} (${meta.total} users)</span>
            <button type="button" class="bel-btn bel-btn--secondary bel-btn--sm" ${meta.page >= meta.total_pages ? 'disabled' : ''} data-page="${meta.page + 1}">
                Next <i class="fa-solid fa-chevron-right"></i>
            </button>
        `;

        el.querySelectorAll('[data-page]').forEach((btn) => {
            btn.addEventListener('click', () => {
                state.page = parseInt(btn.dataset.page, 10);
                loadUsers();
            });
        });
    }

    function openUserModal(user = null) {
        const form = document.getElementById('user-form');
        const modal = document.getElementById('user-modal');
        const passwordGroup = document.getElementById('password-group');
        const passwordInput = document.getElementById('password');
        hideFormErrors();

        form.reset();
        document.getElementById('user-id').value = '';
        document.getElementById('modal-title-text').textContent = user ? 'Edit User' : 'Add User';
        document.getElementById('is_active').checked = true;

        if (user) {
            document.getElementById('user-id').value = user.id;
            document.getElementById('employee_id').value = user.employee_id;
            document.getElementById('email').value = user.email || '';
            document.getElementById('first_name').value = user.first_name;
            document.getElementById('last_name').value = user.last_name;
            document.getElementById('phone').value = user.phone || '';
            document.getElementById('role_id').value = user.role?.id || '';
            document.getElementById('department_id').value = user.department?.id || '';
            document.getElementById('is_active').checked = user.is_active;
            document.getElementById('must_change_password').checked = user.must_change_password;
            passwordGroup.querySelector('label').textContent = 'New Password (leave blank to keep)';
            passwordInput.required = false;
        } else {
            passwordGroup.querySelector('label').textContent = 'Password *';
            passwordInput.required = true;
        }

        modal.classList.add('bel-modal--open');
        modal.setAttribute('aria-hidden', 'false');
    }

    async function editUser(id) {
        try {
            const { data } = await apiRequest(`/users/${id}`);
            if (!data.success) {
                showAlert(data.error?.message || 'Failed to load user.', 'error');
                return;
            }
            openUserModal(data.data);
        } catch (err) {
            showAlert('Network error loading user.', 'error');
        }
    }

    async function handleUserSubmit(e) {
        e.preventDefault();
        hideFormErrors();

        const id = document.getElementById('user-id').value;
        const isEdit = !!id;
        const btn = document.getElementById('user-form-submit');
        setButtonLoading(btn, true);

        const body = {
            employee_id: document.getElementById('employee_id').value.trim(),
            email: document.getElementById('email').value.trim(),
            first_name: document.getElementById('first_name').value.trim(),
            last_name: document.getElementById('last_name').value.trim(),
            phone: document.getElementById('phone').value.trim(),
            role_id: parseInt(document.getElementById('role_id').value, 10),
            department_id: document.getElementById('department_id').value || null,
            is_active: document.getElementById('is_active').checked ? 1 : 0,
            must_change_password: document.getElementById('must_change_password').checked ? 1 : 0,
        };

        const password = document.getElementById('password').value;
        if (password) body.password = password;

        try {
            const endpoint = isEdit ? `/users/${id}` : '/users';
            const method = isEdit ? 'PUT' : 'POST';
            const { data } = await apiRequest(endpoint, method, body);

            if (!data.success) {
                showFormErrors(data.error?.details, data.error?.message);
                setButtonLoading(btn, false);
                return;
            }

            closeModals();
            showAlert(isEdit ? 'User updated successfully.' : 'User created successfully.', 'success');
            await loadUsers();
            setButtonLoading(btn, false);
        } catch (err) {
            showFormErrors(null, 'Network error saving user.');
            setButtonLoading(btn, false);
        }
    }

    function openResetModal(id, name) {
        document.getElementById('reset-user-id').value = id;
        document.getElementById('reset-user-label').textContent = `Reset password for ${name}`;
        document.getElementById('reset-errors').style.display = 'none';
        document.getElementById('reset-success').style.display = 'none';
        document.getElementById('generate-password').checked = true;
        document.getElementById('manual-password-group').style.display = 'none';
        document.getElementById('reset-password').value = '';
        document.getElementById('reset-submit').disabled = false;

        const modal = document.getElementById('reset-modal');
        modal.classList.add('bel-modal--open');
        modal.setAttribute('aria-hidden', 'false');
    }

    async function handleResetSubmit(e) {
        e.preventDefault();
        const id = document.getElementById('reset-user-id').value;
        const btn = document.getElementById('reset-submit');
        const errEl = document.getElementById('reset-errors');
        const okEl = document.getElementById('reset-success');
        errEl.style.display = 'none';
        okEl.style.display = 'none';
        setButtonLoading(btn, true);

        const generate = document.getElementById('generate-password').checked;
        const body = { generate: generate ? 1 : 0, return_password: 1 };
        if (!generate) {
            body.password = document.getElementById('reset-password').value;
        }

        try {
            const { data } = await apiRequest(`/users/${id}/reset-password`, 'POST', body);
            if (!data.success) {
                errEl.innerHTML = escapeHtml(data.error?.message || 'Reset failed.');
                errEl.style.display = 'block';
                setButtonLoading(btn, false);
                return;
            }

            let msg = data.data.message;
            if (data.data.temporary_password) {
                msg += `<br><strong>Temporary password:</strong> <code>${escapeHtml(data.data.temporary_password)}</code>`;
            }
            okEl.innerHTML = msg;
            okEl.style.display = 'block';
            btn.disabled = true;
            setButtonLoading(btn, false);
        } catch (err) {
            errEl.textContent = 'Network error resetting password.';
            errEl.style.display = 'block';
            setButtonLoading(btn, false);
        }
    }

    function openDeleteModal(id, name) {
        document.getElementById('delete-user-id').value = id;
        document.getElementById('delete-message').textContent =
            `Are you sure you want to delete "${name}"? This will deactivate and remove the user from the system.`;
        document.getElementById('delete-modal').classList.add('bel-modal--open');
    }

    async function handleDeleteConfirm() {
        const id = document.getElementById('delete-user-id').value;
        const btn = document.getElementById('confirm-delete');
        setButtonLoading(btn, true);

        try {
            const { data } = await apiRequest(`/users/${id}`, 'DELETE', {});
            closeModals();
            if (!data.success) {
                showAlert(data.error?.message || 'Delete failed.', 'error');
            } else {
                showAlert('User deleted successfully.', 'success');
                await loadUsers();
            }
        } catch (err) {
            showAlert('Network error deleting user.', 'error');
        }
        setButtonLoading(btn, false);
    }

    function closeModals() {
        document.querySelectorAll('.bel-modal').forEach((m) => {
            m.classList.remove('bel-modal--open');
            m.setAttribute('aria-hidden', 'true');
        });
    }

    function showAlert(message, type = 'success') {
        const el = document.getElementById('users-alert');
        if (!el) return;
        el.className = `bel-alert bel-alert--${type}`;
        el.innerHTML = `<i class="fa-solid fa-${type === 'success' ? 'circle-check' : 'circle-exclamation'}"></i> ${message}`;
        el.style.display = 'flex';
        setTimeout(() => { el.style.display = 'none'; }, 5000);
    }

    function showFormErrors(details, message) {
        const el = document.getElementById('form-errors');
        if (!el) return;
        let html = message ? `<strong>${escapeHtml(message)}</strong>` : '';
        if (details) {
            html += '<ul>';
            Object.values(details).forEach((msgs) => {
                msgs.forEach((m) => { html += `<li>${escapeHtml(m)}</li>`; });
            });
            html += '</ul>';
        }
        el.innerHTML = html;
        el.style.display = 'block';
    }

    function hideFormErrors() {
        const el = document.getElementById('form-errors');
        if (el) el.style.display = 'none';
    }

    function formatDate(str) {
        if (!str) return '—';
        const d = new Date(str);
        return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
    }

    function escapeHtml(str) {
        if (!str) return '';
        const div = document.createElement('div');
        div.textContent = str;
        return div.innerHTML;
    }

    function escapeAttr(str) {
        return escapeHtml(str).replace(/"/g, '&quot;');
    }
})();
