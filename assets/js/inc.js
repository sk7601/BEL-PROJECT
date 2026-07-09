/**
 * BEL Enterprise — INC Management JS
 */

(function () {
    'use strict';

    const state = {
        page: 1,
        perPage: 25,
        search: '',
        status: '',
        fscId: '',
        masters: {},
        searchTimer: null,
    };

    document.addEventListener('DOMContentLoaded', init);

    async function init() {
        await loadMasters();
        bindEvents();
        await loadIncs();
    }

    function bindEvents() {
        document.getElementById('btn-add-inc')?.addEventListener('click', () => openIncModal());
        document.getElementById('inc-form')?.addEventListener('submit', handleIncSubmit);
        document.getElementById('approval-form')?.addEventListener('submit', handleApprovalSubmit);
        document.getElementById('confirm-delete')?.addEventListener('click', handleDeleteConfirm);

        document.getElementById('inc-search')?.addEventListener('input', (e) => {
            clearTimeout(state.searchTimer);
            state.searchTimer = setTimeout(() => {
                state.search = e.target.value.trim();
                state.page = 1;
                loadIncs();
            }, 350);
        });

        document.getElementById('filter-status')?.addEventListener('change', (e) => {
            state.status = e.target.value;
            state.page = 1;
            loadIncs();
        });

        document.getElementById('filter-fsc')?.addEventListener('change', (e) => {
            state.fscId = e.target.value;
            state.page = 1;
            loadIncs();
        });

        document.getElementById('vendor_id')?.addEventListener('change', (e) => {
            loadCageCodes(e.target.value);
        });

        document.querySelectorAll('[data-dismiss="modal"]').forEach((el) => {
            el.addEventListener('click', () => closeModals());
        });

        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') closeModals();
        });
    }

    async function loadMasters() {
        try {
            const { data } = await apiRequest('/inc/masters');
            if (data.success) {
                state.masters = data.data;

                populateSelect('filter-fsc', state.masters.fsc, 'id', 'fsc_code', 'All FSC Codes');
                populateSelect('fsc_id', state.masters.fsc, 'id', 'fsc_code', '— Select FSC —');
                populateSelect('clql_id', state.masters.clql, 'id', 'clql_code', '— Select CLQL —');
                populateSelect('nsn_id', state.masters.nsn, 'id', 'nsn_number', '— Select NSN —');
                populateSelect('drawing_id', state.masters.drawings, 'id', 'drawing_number', '— Select Drawing —');
                populateSelect('vendor_id', state.masters.vendors, 'id', 'vendor_name', '— Select Vendor —');

                // Populate MRC params (using both mrc1_id and mrc2_id)
                populateSelect('mrc1_id', state.masters.mrc, 'id', 'mrc_code', '— Select Parameter —');
                populateSelect('mrc2_id', state.masters.mrc, 'id', 'mrc_code', '— Select Parameter —');
            }
        } catch (err) {
            showAlert('Failed to load metadata. Please refresh.', 'error');
        }
    }

    async function loadCageCodes(vendorId, selectValue = null) {
        const cageSelect = document.getElementById('cage_code_id');
        if (!cageSelect) return;
        
        cageSelect.innerHTML = '<option value="">— Select CAGE Code —</option>';
        if (!vendorId) return;

        try {
            const { data } = await apiRequest(`/inc/cage-codes?vendor_id=${vendorId}`);
            if (data.success && data.data) {
                populateSelect('cage_code_id', data.data, 'id', 'cage_code', '— Select CAGE Code —');
                if (selectValue) {
                    cageSelect.value = selectValue;
                }
            }
        } catch (err) {
            showAlert('Failed to load CAGE codes.', 'error');
        }
    }

    function populateSelect(id, items, valueKey, labelKey, firstLabel = null) {
        const select = document.getElementById(id);
        if (!select || !items) return;

        select.innerHTML = '';

        if (firstLabel !== null) {
            const opt = document.createElement('option');
            opt.value = '';
            opt.textContent = firstLabel;
            select.appendChild(opt);
        }

        items.forEach((item) => {
            const opt = document.createElement('option');
            opt.value = item[valueKey];
            opt.textContent = item[labelKey] + (item.description ? ` (${item.description})` : '');
            select.appendChild(opt);
        });
    }

    async function loadIncs() {
        const tbody = document.getElementById('inc-tbody');
        if (!tbody) return;

        tbody.innerHTML = '<tr><td colspan="10" class="bel-table__empty"><i class="fa-solid fa-spinner fa-spin"></i> Loading...</td></tr>';

        const params = new URLSearchParams({
            page: state.page,
            per_page: state.perPage,
        });
        if (state.search) params.set('search', state.search);
        if (state.status) params.set('status', state.status);
        if (state.fscId) params.set('fsc_id', state.fscId);

        try {
            const { data } = await apiRequest(`/inc?${params}`);
            if (!data.success) {
                tbody.innerHTML = `<tr><td colspan="10" class="bel-table__empty">${escapeHtml(data.error?.message || 'Failed to load INC records.')}</td></tr>`;
                return;
            }

            renderIncs(data.data);
            renderPagination(data.meta);
        } catch (err) {
            tbody.innerHTML = '<tr><td colspan="10" class="bel-table__empty">Network error loading INC records.</td></tr>';
        }
    }

    function renderIncs(incs) {
        const tbody = document.getElementById('inc-tbody');
        if (!tbody) return;

        if (!incs.length) {
            tbody.innerHTML = '<tr><td colspan="10" class="bel-table__empty">No INC records found.</td></tr>';
            return;
        }

        tbody.innerHTML = incs.map((i) => {
            let statusBadge = '';
            switch (i.status) {
                case 'draft': statusBadge = '<span class="bel-badge bel-badge--muted">Draft</span>'; break;
                case 'submitted': statusBadge = '<span class="bel-badge bel-badge--info">Submitted</span>'; break;
                case 'engineer_review': statusBadge = '<span class="bel-badge bel-badge--warning">Eng Review</span>'; break;
                case 'pending_approval': statusBadge = '<span class="bel-badge bel-badge--warning">Pending Appr</span>'; break;
                case 'approved': statusBadge = '<span class="bel-badge bel-badge--success">Approved</span>'; break;
                case 'rejected': statusBadge = '<span class="bel-badge bel-badge--danger">Rejected</span>'; break;
                case 'obsolete': statusBadge = '<span class="bel-badge bel-badge--muted">Obsolete</span>'; break;
            }

            return `
                <tr data-id="${i.id}">
                    <td><strong>INC #${escapeHtml(i.inc_number)}</strong></td>
                    <td>${escapeHtml(i.revision)}</td>
                    <td><div class="bel-text-truncate" style="max-width:200px;">${escapeHtml(i.description)}</div></td>
                    <td>${statusBadge}</td>
                    <td>${escapeHtml(i.bel_part_number || '—')}</td>
                    <td>${escapeHtml(i.sap_code || '—')}</td>
                    <td>${escapeHtml(i.fsc_code || '—')}</td>
                    <td>${escapeHtml(i.clql_code || '—')}</td>
                    <td>${escapeHtml(i.vendor_name || '—')}</td>
                    <td class="bel-table__actions">
                        <a href="/engineer/inc/view?id=${i.id}" class="bel-btn-icon" title="View detail workspace">
                            <i class="fa-solid fa-folder-open"></i>
                        </a>
                        ${(i.status === 'draft' || i.status === 'rejected') ? `
                            <button type="button" class="bel-btn-icon" title="Edit" data-action="edit" data-id="${i.id}">
                                <i class="fa-solid fa-pen"></i>
                            </button>
                            <button type="button" class="bel-btn-icon" title="Submit for Approval" data-action="submit" data-id="${i.id}">
                                <i class="fa-solid fa-paper-plane"></i>
                            </button>
                            <button type="button" class="bel-btn-icon bel-btn-icon--danger" title="Delete" data-action="delete" data-id="${i.id}">
                                <i class="fa-solid fa-trash"></i>
                            </button>
                        ` : ''}
                    </td>
                </tr>
            `;
        }).join('');

        tbody.querySelectorAll('[data-action]').forEach((btn) => {
            btn.addEventListener('click', () => {
                const id = parseInt(btn.dataset.id, 10);
                const action = btn.dataset.action;
                if (action === 'edit') editInc(id);
                if (action === 'delete') openDeleteModal(id);
                if (action === 'submit') openSubmitApprovalModal(id);
            });
        });
    }

    function renderPagination(meta) {
        const el = document.getElementById('inc-pagination');
        if (!el || !meta) return;

        if (meta.total_pages <= 1) {
            el.innerHTML = meta.total ? `<span class="bel-pagination__info">${meta.total} INC record(s)</span>` : '';
            return;
        }

        el.innerHTML = `
            <button type="button" class="bel-btn bel-btn--secondary bel-btn--sm" ${meta.page <= 1 ? 'disabled' : ''} data-page="${meta.page - 1}">
                <i class="fa-solid fa-chevron-left"></i> Prev
            </button>
            <span class="bel-pagination__info">Page ${meta.page} of ${meta.total_pages} (${meta.total} records)</span>
            <button type="button" class="bel-btn bel-btn--secondary bel-btn--sm" ${meta.page >= meta.total_pages ? 'disabled' : ''} data-page="${meta.page + 1}">
                Next <i class="fa-solid fa-chevron-right"></i>
            </button>
        `;

        el.querySelectorAll('[data-page]').forEach((btn) => {
            btn.addEventListener('click', () => {
                state.page = parseInt(btn.dataset.page, 10);
                loadIncs();
            });
        });
    }

    function openIncModal(inc = null) {
        const form = document.getElementById('inc-form');
        const modal = document.getElementById('inc-modal');
        hideFormErrors();

        form.reset();
        document.getElementById('inc-id').value = '';
        document.getElementById('modal-title-text').textContent = inc ? 'Edit INC' : 'Add INC';
        document.getElementById('revision').value = 'A';
        document.getElementById('status').value = 'draft';

        if (inc) {
            document.getElementById('inc-id').value = inc.id;
            document.getElementById('inc_number').value = inc.inc_number;
            document.getElementById('revision').value = inc.revision;
            document.getElementById('description').value = inc.description;
            document.getElementById('fsc_id').value = inc.fsc?.id || '';
            document.getElementById('clql_id').value = inc.clql?.id || '';
            document.getElementById('nsn_id').value = inc.nsn?.id || '';
            document.getElementById('drawing_id').value = inc.drawing?.id || '';
            document.getElementById('vendor_id').value = inc.vendor?.id || '';

            if (inc.mrc1) {
                document.getElementById('mrc1_id').value = inc.mrc1.id;
                document.getElementById('mrc1_value').value = inc.mrc1.value;
            }
            if (inc.mrc2) {
                document.getElementById('mrc2_id').value = inc.mrc2.id;
                document.getElementById('mrc2_value').value = inc.mrc2.value;
            }

            document.getElementById('bel_part_number').value = inc.bel_part_number || '';
            document.getElementById('sap_code').value = inc.sap_code || '';
            document.getElementById('keywords').value = inc.keywords || '';
            document.getElementById('status').value = inc.status;
            document.getElementById('notes').value = inc.notes || '';

            if (inc.vendor?.id) {
                loadCageCodes(inc.vendor.id, inc.vendor.cage_code_id);
            }
        }

        modal.classList.add('bel-modal--open');
        modal.setAttribute('aria-hidden', 'false');
    }

    async function editInc(id) {
        try {
            const { data } = await apiRequest(`/inc/${id}`);
            if (data.success) {
                openIncModal(data.data);
            } else {
                showAlert(data.error?.message || 'Failed to load INC details.', 'error');
            }
        } catch (err) {
            showAlert('Network error loading INC details.', 'error');
        }
    }

    async function handleIncSubmit(e) {
        e.preventDefault();
        hideFormErrors();

        const id = document.getElementById('inc-id').value;
        const isEdit = !!id;
        const btn = document.getElementById('inc-form-submit');
        setButtonLoading(btn, true);

        const body = {
            inc_number: document.getElementById('inc_number').value.trim(),
            revision: document.getElementById('revision').value.trim(),
            description: document.getElementById('description').value.trim(),
            fsc_id: document.getElementById('fsc_id').value || null,
            clql_id: document.getElementById('clql_id').value || null,
            nsn_id: document.getElementById('nsn_id').value || null,
            drawing_id: document.getElementById('drawing_id').value || null,
            vendor_id: document.getElementById('vendor_id').value || null,
            cage_code_id: document.getElementById('cage_code_id').value || null,
            bel_part_number: document.getElementById('bel_part_number').value.trim() || null,
            sap_code: document.getElementById('sap_code').value.trim() || null,
            keywords: document.getElementById('keywords').value.trim() || null,
            status: document.getElementById('status').value,
            notes: document.getElementById('notes').value.trim() || null,
            
            // Collect MRC values
            mrc1_id: document.getElementById('mrc1_id').value || null,
            mrc1: document.getElementById('mrc1_value').value.trim() || null,
            mrc2_id: document.getElementById('mrc2_id').value || null,
            mrc2: document.getElementById('mrc2_value').value.trim() || null,
        };

        try {
            const endpoint = isEdit ? `/inc/${id}` : '/inc';
            const method = isEdit ? 'PUT' : 'POST';
            const { data } = await apiRequest(endpoint, method, body);

            if (!data.success) {
                showFormErrors(data.error?.details, data.error?.message);
                setButtonLoading(btn, false);
                return;
            }

            closeModals();
            showAlert(isEdit ? 'INC updated successfully.' : 'INC created successfully.', 'success');
            await loadIncs();
        } catch (err) {
            showFormErrors(null, 'Network error saving INC.');
        }
        setButtonLoading(btn, false);
    }

    function openSubmitApprovalModal(incId) {
        document.getElementById('approval-inc-id').value = incId;
        document.getElementById('approval-title').value = `Codification approval request for INC ID ${incId}`;
        document.getElementById('approval-priority').value = 'medium';
        document.getElementById('approval-desc').value = '';
        document.getElementById('approval-errors').style.display = 'none';

        const modal = document.getElementById('submit-approval-modal');
        modal.classList.add('bel-modal--open');
        modal.setAttribute('aria-hidden', 'false');
    }

    async function handleApprovalSubmit(e) {
        e.preventDefault();
        const incId = parseInt(document.getElementById('approval-inc-id').value, 10);
        const title = document.getElementById('approval_title').value.trim();
        const priority = document.getElementById('approval_priority').value;
        const desc = document.getElementById('approval_desc').value.trim();
        const btn = document.getElementById('approval-submit');
        const errEl = document.getElementById('approval-errors');

        errEl.style.display = 'none';
        setButtonLoading(btn, true);

        try {
            // First step: create approval request
            const { data: requestRes } = await apiRequest('/approvals', 'POST', {
                title,
                priority,
                description: desc,
                entity_type: 'inc',
                entity_id: incId,
            });

            if (!requestRes.success) {
                errEl.innerHTML = escapeHtml(requestRes.error?.message || 'Failed to submit.');
                errEl.style.display = 'block';
                setButtonLoading(btn, false);
                return;
            }

            const requestId = requestRes.data.id;
            
            // Second step: submit request
            const { data: submitRes } = await apiRequest(`/approvals/${requestId}/submit`, 'POST');
            
            if (!submitRes.success) {
                errEl.innerHTML = escapeHtml(submitRes.error?.message || 'Created request, but submission failed.');
                errEl.style.display = 'block';
                setButtonLoading(btn, false);
                return;
            }

            closeModals();
            showAlert('Approval request submitted successfully!', 'success');
            await loadIncs();
        } catch (err) {
            errEl.textContent = 'Network error during submission workflow.';
            errEl.style.display = 'block';
        }
        setButtonLoading(btn, false);
    }

    function openDeleteModal(incId) {
        document.getElementById('delete-inc-id').value = incId;
        document.getElementById('delete-modal').classList.add('bel-modal--open');
    }

    async function handleDeleteConfirm() {
        const id = document.getElementById('delete-inc-id').value;
        const btn = document.getElementById('confirm-delete');
        setButtonLoading(btn, true);

        try {
            const { data } = await apiRequest(`/inc/${id}`, 'DELETE');
            closeModals();
            if (data.success) {
                showAlert('INC deleted successfully.', 'success');
                await loadIncs();
            } else {
                showAlert(data.error?.message || 'Delete failed.', 'error');
            }
        } catch (err) {
            showAlert('Network error deleting INC.', 'error');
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
        const el = document.getElementById('inc-alert');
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

    function escapeHtml(str) {
        if (!str) return '';
        const div = document.createElement('div');
        div.textContent = str;
        return div.innerHTML;
    }
})();
