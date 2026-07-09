/**
 * BEL Enterprise — INC Detail Workspace JS
 */

(function () {
    'use strict';

    const incId = window.INC_WORKSPACE_ID;
    const state = {
        inc: null,
        masters: {},
    };

    document.addEventListener('DOMContentLoaded', init);

    async function init() {
        if (!incId) return;

        setupTabs();
        await loadMasters();
        await loadWorkspaceData();
        bindEvents();
    }

    function setupTabs() {
        document.querySelectorAll('.bel-tabs__btn').forEach((btn) => {
            btn.addEventListener('click', () => {
                const tabId = btn.dataset.tab;

                // Toggle active tab buttons
                document.querySelectorAll('.bel-tabs__btn').forEach((b) => b.classList.remove('bel-tabs__btn--active'));
                btn.classList.add('bel-tabs__btn--active');

                // Toggle panels
                document.querySelectorAll('.bel-tabs__panel').forEach((p) => p.classList.remove('bel-tabs__panel--active'));
                const targetPanel = document.getElementById(tabId);
                if (targetPanel) targetPanel.classList.add('bel-tabs__panel--active');

                // Load tab data on demand if needed
                if (tabId === 'tab-bom') loadBom();
                if (tabId === 'tab-documents') loadDocuments();
                if (tabId === 'tab-revisions') loadRevisions();
                if (tabId === 'tab-approvals') loadApprovals();
                if (tabId === 'tab-audit') loadAuditTrail();
            });
        });
    }

    function bindEvents() {
        document.getElementById('general-info-form')?.addEventListener('submit', handleGeneralSubmit);
        document.getElementById('mrc-info-form')?.addEventListener('submit', handleMrcSubmit);
        document.getElementById('bom-form')?.addEventListener('submit', handleBomSubmit);
        document.getElementById('doc-form')?.addEventListener('submit', handleDocSubmit);
        document.getElementById('revise-form')?.addEventListener('submit', handleReviseSubmit);

        document.getElementById('btn-revise-inc')?.addEventListener('click', () => {
            openModal('revise-modal');
        });

        document.getElementById('btn-add-bom-item')?.addEventListener('click', () => {
            document.getElementById('bom-form').reset();
            document.getElementById('bom-errors').style.display = 'none';
            openModal('bom-modal');
        });

        document.getElementById('btn-upload-doc')?.addEventListener('click', () => {
            document.getElementById('doc-form').reset();
            document.getElementById('doc-errors').style.display = 'none';
            openModal('doc-modal');
        });

        document.getElementById('gen_vendor')?.addEventListener('change', (e) => {
            loadCageCodes(e.target.value);
        });

        document.querySelectorAll('[data-dismiss="modal"]').forEach((el) => {
            el.addEventListener('click', () => closeModals());
        });
    }

    async function loadMasters() {
        try {
            const { data } = await apiRequest('/inc/masters');
            if (data.success) {
                state.masters = data.data;

                populateSelect('gen_fsc', state.masters.fsc, 'id', 'fsc_code', '— Select FSC —');
                populateSelect('gen_clql', state.masters.clql, 'id', 'clql_code', '— Select CLQL —');
                populateSelect('gen_nsn', state.masters.nsn, 'id', 'nsn_number', '— Select NSN —');
                populateSelect('gen_drawing', state.masters.drawings, 'id', 'drawing_number', '— Select Drawing —');
                populateSelect('gen_vendor', state.masters.vendors, 'id', 'vendor_name', '— Select Vendor —');

                populateSelect('mrc1_param', state.masters.mrc, 'id', 'mrc_code', '— Select Parameter —');
                populateSelect('mrc2_param', state.masters.mrc, 'id', 'mrc_code', '— Select Parameter —');
            }
        } catch (err) {
            showAlert('Failed to load masters lists.', 'error');
        }
    }

    async function loadCageCodes(vendorId, selectValue = null) {
        const cageSelect = document.getElementById('gen_cage');
        if (!cageSelect) return;
        
        cageSelect.innerHTML = '<option value="">— Select CAGE Code —</option>';
        if (!vendorId) return;

        try {
            const { data } = await apiRequest(`/inc/cage-codes?vendor_id=${vendorId}`);
            if (data.success && data.data) {
                populateSelect('gen_cage', data.data, 'id', 'cage_code', '— Select CAGE Code —');
                if (selectValue) cageSelect.value = selectValue;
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

    async function loadWorkspaceData() {
        try {
            const { data } = await apiRequest(`/inc/${incId}`);
            if (!data.success) {
                showAlert(data.error?.message || 'Failed to load workspace INC details.', 'error');
                return;
            }

            state.inc = data.data;
            renderHeaderAndForms();
        } catch (err) {
            showAlert('Network error loading workspace details.', 'error');
        }
    }

    function renderHeaderAndForms() {
        const inc = state.inc;
        
        // Header
        document.getElementById('header-inc-number').textContent = `INC #${inc.inc_number}`;
        document.getElementById('header-revision').textContent = `Rev ${inc.revision}`;
        
        let statusClass = 'bel-badge--muted';
        if (inc.status === 'approved') statusClass = 'bel-badge--success';
        if (inc.status === 'rejected') statusClass = 'bel-badge--danger';
        if (inc.status === 'submitted') statusClass = 'bel-badge--info';
        if (inc.status === 'pending_approval' || inc.status === 'engineer_review') statusClass = 'bel-badge--warning';
        
        document.getElementById('header-status-wrap').innerHTML = `<span class="bel-badge ${statusClass}">${inc.status.toUpperCase()}</span>`;

        // Revise Button & Action Access
        const isEngineer = (window.USER_IS_ENGINEER === true);
        const isDraft = isEngineer && (inc.status === 'draft' || inc.status === 'rejected');
        const isApproved = isEngineer && (inc.status === 'approved');
        
        document.getElementById('btn-revise-inc').style.display = isApproved ? 'inline-block' : 'none';
        document.getElementById('btn-save-general').style.display = isDraft ? 'inline-block' : 'none';
        document.getElementById('btn-save-mrc').style.display = isDraft ? 'inline-block' : 'none';
        document.getElementById('btn-add-bom-item').style.display = isDraft ? 'inline-block' : 'none';
        document.getElementById('btn-upload-doc').style.display = isDraft ? 'inline-block' : 'none';

        // Set inputs fields
        document.getElementById('gen_inc_number').value = inc.inc_number;
        document.getElementById('gen_revision').value = inc.revision;
        document.getElementById('gen_description').value = inc.description;
        document.getElementById('gen_description').disabled = !isDraft;
        
        document.getElementById('gen_fsc').value = inc.fsc?.id || '';
        document.getElementById('gen_fsc').disabled = !isDraft;
        
        document.getElementById('gen_clql').value = inc.clql?.id || '';
        document.getElementById('gen_clql').disabled = !isDraft;
        
        document.getElementById('gen_nsn').value = inc.nsn?.id || '';
        document.getElementById('gen_nsn').disabled = !isDraft;
        
        document.getElementById('gen_drawing').value = inc.drawing?.id || '';
        document.getElementById('gen_drawing').disabled = !isDraft;
        
        document.getElementById('gen_vendor').value = inc.vendor?.id || '';
        document.getElementById('gen_vendor').disabled = !isDraft;
        
        document.getElementById('gen_part_number').value = inc.bel_part_number || '';
        document.getElementById('gen_part_number').disabled = !isDraft;
        
        document.getElementById('gen_sap_code').value = inc.sap_code || '';
        document.getElementById('gen_sap_code').disabled = !isDraft;
        
        document.getElementById('gen_keywords').value = inc.keywords || '';
        document.getElementById('gen_keywords').disabled = !isDraft;
        
        document.getElementById('gen_notes').value = inc.notes || '';
        document.getElementById('gen_notes').disabled = !isDraft;

        if (inc.vendor?.id) {
            loadCageCodes(inc.vendor.id, inc.vendor.cage_code_id || (inc.vendor ? inc.vendor.cage_code : null));
        }

        // MRC Parameters
        if (inc.mrc1) {
            document.getElementById('mrc1_param').value = inc.mrc1.id;
            document.getElementById('mrc1_val').value = inc.mrc1.value;
        }
        document.getElementById('mrc1_param').disabled = !isDraft;
        document.getElementById('mrc1_val').disabled = !isDraft;

        if (inc.mrc2) {
            document.getElementById('mrc2_param').value = inc.mrc2.id;
            document.getElementById('mrc2_val').value = inc.mrc2.value;
        }
        document.getElementById('mrc2_param').disabled = !isDraft;
        document.getElementById('mrc2_val').disabled = !isDraft;
    }

    async function handleGeneralSubmit(e) {
        e.preventDefault();
        const btn = document.getElementById('btn-save-general');
        setButtonLoading(btn, true);

        const body = {
            inc_number: state.inc.inc_number,
            revision: state.inc.revision,
            description: document.getElementById('gen_description').value.trim(),
            fsc_id: document.getElementById('gen_fsc').value || null,
            clql_id: document.getElementById('gen_clql').value || null,
            nsn_id: document.getElementById('gen_nsn').value || null,
            drawing_id: document.getElementById('gen_drawing').value || null,
            vendor_id: document.getElementById('gen_vendor').value || null,
            cage_code_id: document.getElementById('gen_cage').value || null,
            bel_part_number: document.getElementById('gen_part_number').value.trim() || null,
            sap_code: document.getElementById('gen_sap_code').value.trim() || null,
            keywords: document.getElementById('gen_keywords').value.trim() || null,
            notes: document.getElementById('gen_notes').value.trim() || null,
        };

        try {
            const { data } = await apiRequest(`/inc/${incId}`, 'PUT', body);
            if (data.success) {
                showAlert('General specifications saved successfully.', 'success');
                state.inc = data.data;
            } else {
                showAlert(data.error?.message || 'Save failed.', 'error');
            }
        } catch (err) {
            showAlert('Network error saving general specifications.', 'error');
        }
        setButtonLoading(btn, false);
    }

    async function handleMrcSubmit(e) {
        e.preventDefault();
        const btn = document.getElementById('btn-save-mrc');
        setButtonLoading(btn, true);

        const body = {
            inc_number: state.inc.inc_number,
            revision: state.inc.revision,
            description: state.inc.description,
            // Re-submit the characteristics array
            mrc1_id: document.getElementById('mrc1_param').value || null,
            mrc1: document.getElementById('mrc1_val').value.trim() || null,
            mrc2_id: document.getElementById('mrc2_param').value || null,
            mrc2: document.getElementById('mrc2_val').value.trim() || null,
        };

        try {
            const { data } = await apiRequest(`/inc/${incId}`, 'PUT', body);
            if (data.success) {
                showAlert('Characteristics saved successfully.', 'success');
                state.inc = data.data;
            } else {
                showAlert(data.error?.message || 'Characteristics save failed.', 'error');
            }
        } catch (err) {
            showAlert('Network error saving characteristics.', 'error');
        }
        setButtonLoading(btn, false);
    }

    async function loadBom() {
        const tbody = document.getElementById('bom-tbody');
        if (!tbody) return;

        tbody.innerHTML = '<tr><td colspan="7" class="bel-table__empty"><i class="fa-solid fa-spinner fa-spin"></i> Loading BOM...</td></tr>';

        try {
            const { data } = await apiRequest(`/inc/${incId}/bom`);
            if (data.success && data.data && data.data.items && data.data.items.length) {
                tbody.innerHTML = data.data.items.map((i) => `
                    <tr>
                        <td><strong>${escapeHtml(i.item_number)}</strong></td>
                        <td>${escapeHtml(i.part_number)}</td>
                        <td>${escapeHtml(i.description)}</td>
                        <td>${parseFloat(i.quantity)}</td>
                        <td><span class="bel-badge bel-badge--info">${escapeHtml(i.unit_of_measure)}</span></td>
                        <td>${escapeHtml(i.reference_designator || '—')}</td>
                        <td>${escapeHtml(i.notes || '—')}</td>
                    </tr>
                `).join('');
            } else {
                tbody.innerHTML = '<tr><td colspan="7" class="bel-table__empty">No BOM defined for this INC.</td></tr>';
            }
        } catch (err) {
            tbody.innerHTML = '<tr><td colspan="7" class="bel-table__empty">Error loading BOM details.</td></tr>';
        }
    }

    async function handleBomSubmit(e) {
        e.preventDefault();
        const btn = document.getElementById('bom-submit');
        const errEl = document.getElementById('bom-errors');
        errEl.style.display = 'none';
        setButtonLoading(btn, true);

        const body = {
            item_number: document.getElementById('bom_item_number').value.trim(),
            part_number: document.getElementById('bom_part_number').value.trim(),
            description: document.getElementById('bom_description').value.trim(),
            quantity: parseFloat(document.getElementById('bom_quantity').value),
            unit_of_measure: document.getElementById('bom_uom').value.trim(),
            reference_designator: document.getElementById('bom_ref_des').value.trim() || null,
            notes: document.getElementById('bom_notes').value.trim() || null,
        };

        try {
            const { data } = await apiRequest(`/inc/${incId}/bom`, 'POST', body);
            if (data.success) {
                closeModals();
                showAlert('BOM item added successfully.', 'success');
                await loadBom();
            } else {
                errEl.innerHTML = escapeHtml(data.error?.message || 'Failed to add BOM item.');
                errEl.style.display = 'block';
            }
        } catch (err) {
            errEl.textContent = 'Network error saving BOM item.';
            errEl.style.display = 'block';
        }
        setButtonLoading(btn, false);
    }

    async function loadDocuments() {
        const tbody = document.getElementById('doc-tbody');
        if (!tbody) return;

        tbody.innerHTML = '<tr><td colspan="7" class="bel-table__empty"><i class="fa-solid fa-spinner fa-spin"></i> Loading attachments...</td></tr>';

        try {
            const { data } = await apiRequest(`/inc/${incId}/documents`);
            if (data.success && data.data && data.data.length) {
                tbody.innerHTML = data.data.map((d) => `
                    <tr data-doc-id="${d.id}">
                        <td><strong>${escapeHtml(d.document_number || '—')}</strong></td>
                        <td>${escapeHtml(d.title)}</td>
                        <td>${escapeHtml(d.file_name)}</td>
                        <td>${formatBytes(d.file_size)}</td>
                        <td><span class="bel-badge bel-badge--info">v${d.version}</span></td>
                        <td>${escapeHtml(d.uploaded_by_name || 'System')}</td>
                        <td class="bel-table__actions">
                            <a href="/api/v1/documents/${d.id}/download" class="bel-btn-icon" title="Download">
                                <i class="fa-solid fa-download"></i>
                            </a>
                            ${(state.inc.status === 'draft' || state.inc.status === 'rejected') ? `
                                <button type="button" class="bel-btn-icon bel-btn-icon--danger" title="Delete" data-action="delete-doc" data-id="${d.id}">
                                    <i class="fa-solid fa-trash"></i>
                                </button>
                            ` : ''}
                        </td>
                    </tr>
                `).join('');

                tbody.querySelectorAll('[data-action="delete-doc"]').forEach((btn) => {
                    btn.addEventListener('click', () => deleteDoc(parseInt(btn.dataset.id, 10)));
                });
            } else {
                tbody.innerHTML = '<tr><td colspan="7" class="bel-table__empty">No attachments found.</td></tr>';
            }
        } catch (err) {
            tbody.innerHTML = '<tr><td colspan="7" class="bel-table__empty">Error loading attachments.</td></tr>';
        }
    }

    async function deleteDoc(docId) {
        if (!confirm('Are you sure you want to delete this document?')) return;

        try {
            const { data } = await apiRequest(`/documents/${docId}`, 'DELETE');
            if (data.success) {
                showAlert('Document deleted.', 'success');
                await loadDocuments();
            } else {
                showAlert(data.error?.message || 'Failed to delete document.', 'error');
            }
        } catch (err) {
            showAlert('Network error deleting document.', 'error');
        }
    }

    async function handleDocSubmit(e) {
        e.preventDefault();
        const btn = document.getElementById('doc-submit');
        const errEl = document.getElementById('doc-errors');
        errEl.style.display = 'none';
        setButtonLoading(btn, true);

        const formData = new FormData();
        formData.append('document_number', document.getElementById('doc_number').value.trim());
        formData.append('title', document.getElementById('doc_title').value.trim());
        formData.append('description', document.getElementById('doc_description').value.trim());
        formData.append('entity_type', 'inc');
        formData.append('entity_id', incId);
        formData.append('inc_id', incId);
        
        const fileInput = document.getElementById('doc_file');
        if (fileInput.files.length) {
            formData.append('file', fileInput.files[0]);
        }

        try {
            const { response, data } = await uploadFileRequest('/documents', formData);
            if (data.success) {
                closeModals();
                showAlert('Document uploaded successfully.', 'success');
                await loadDocuments();
            } else {
                errEl.innerHTML = escapeHtml(data.error?.message || 'Upload failed.');
                errEl.style.display = 'block';
            }
        } catch (err) {
            errEl.textContent = 'Network error uploading document.';
            errEl.style.display = 'block';
        }
        setButtonLoading(btn, false);
    }

    async function uploadFileRequest(endpoint, formData) {
        const response = await fetch(`/api/v1${endpoint}`, {
            method: 'POST',
            headers: {
                'X-CSRF-TOKEN': getCsrfToken(),
                'X-Requested-With': 'XMLHttpRequest',
            },
            body: formData,
            credentials: 'same-origin',
        });
        const data = await response.json();
        return { response, data };
    }

    async function loadRevisions() {
        const tbody = document.getElementById('revision-tbody');
        if (!tbody) return;

        tbody.innerHTML = '<tr><td colspan="4" class="bel-table__empty"><i class="fa-solid fa-spinner fa-spin"></i> Loading revisions...</td></tr>';

        try {
            const { data } = await apiRequest(`/inc/${incId}/revisions`);
            if (data.success && data.data && data.data.length) {
                tbody.innerHTML = data.data.map((r) => `
                    <tr>
                        <td><strong>Rev ${escapeHtml(r.revision)}</strong></td>
                        <td>${escapeHtml(r.change_summary)}</td>
                        <td>${escapeHtml(r.created_by_name || 'System')}</td>
                        <td>${formatDate(r.created_at)}</td>
                    </tr>
                `).join('');
            } else {
                tbody.innerHTML = '<tr><td colspan="4" class="bel-table__empty">No revisions recorded.</td></tr>';
            }
        } catch (err) {
            tbody.innerHTML = '<tr><td colspan="4" class="bel-table__empty">Error loading revisions.</td></tr>';
        }
    }

    async function handleReviseSubmit(e) {
        e.preventDefault();
        const btn = document.getElementById('revise-submit');
        const errEl = document.getElementById('revise-errors');
        errEl.style.display = 'none';
        setButtonLoading(btn, true);

        const body = {
            revision: document.getElementById('revise_rev').value.trim(),
            change_summary: document.getElementById('revise_summary').value.trim(),
            description: state.inc.description,
        };

        try {
            const { data } = await apiRequest(`/inc/${incId}/revise`, 'POST', body);
            if (data.success) {
                closeModals();
                showAlert('New revision created successfully.', 'success');
                // Redirect to the new revised record ID
                window.location.href = `/engineer/inc/view?id=${data.data.id}`;
            } else {
                errEl.innerHTML = escapeHtml(data.error?.message || 'Revision creation failed.');
                errEl.style.display = 'block';
            }
        } catch (err) {
            errEl.textContent = 'Network error saving revision.';
            errEl.style.display = 'block';
        }
        setButtonLoading(btn, false);
    }

    async function loadApprovals() {
        const tbody = document.getElementById('approval-tbody');
        if (!tbody) return;

        tbody.innerHTML = '<tr><td colspan="6" class="bel-table__empty"><i class="fa-solid fa-spinner fa-spin"></i> Loading approvals...</td></tr>';

        try {
            const { data } = await apiRequest(`/inc/${incId}/approvals`);
            if (data.success && data.data && data.data.length) {
                tbody.innerHTML = data.data.map((a) => {
                    let badge = '';
                    switch (a.status) {
                        case 'draft': badge = '<span class="bel-badge bel-badge--muted">Draft</span>'; break;
                        case 'submitted': badge = '<span class="bel-badge bel-badge--info">Submitted</span>'; break;
                        case 'pending_approval': badge = '<span class="bel-badge bel-badge--warning">Pending</span>'; break;
                        case 'approved': badge = '<span class="bel-badge bel-badge--success">Approved</span>'; break;
                        case 'rejected': badge = '<span class="bel-badge bel-badge--danger">Rejected</span>'; break;
                        case 'modified': badge = '<span class="bel-badge bel-badge--warning">Modified</span>'; break;
                    }
                    return `
                        <tr>
                            <td><strong>${escapeHtml(a.request_number)}</strong></td>
                            <td>${escapeHtml(a.title)}</td>
                            <td>${badge}</td>
                            <td><span class="bel-badge bel-badge--info">${escapeHtml(a.priority)}</span></td>
                            <td>${escapeHtml(a.submitted_by_name || 'System')}</td>
                            <td>${a.decided_at ? formatDate(a.decided_at) : '—'}</td>
                        </tr>
                    `;
                }).join('');
            } else {
                tbody.innerHTML = '<tr><td colspan="6" class="bel-table__empty">No approval requests registered.</td></tr>';
            }
        } catch (err) {
            tbody.innerHTML = '<tr><td colspan="6" class="bel-table__empty">Error loading approvals list.</td></tr>';
        }
    }

    async function loadAuditTrail() {
        const tbody = document.getElementById('audit-tbody');
        if (!tbody) return;

        tbody.innerHTML = '<tr><td colspan="5" class="bel-table__empty"><i class="fa-solid fa-spinner fa-spin"></i> Loading audit trail...</td></tr>';

        try {
            const { data } = await apiRequest(`/inc/${incId}/audit`);
            if (data.success && data.data && data.data.length) {
                tbody.innerHTML = data.data.map((au) => `
                    <tr>
                        <td>${formatDate(au.created_at)}</td>
                        <td><strong>${escapeHtml(au.user_name || 'System')}</strong></td>
                        <td><span class="bel-badge bel-badge--info">${escapeHtml(au.action)}</span></td>
                        <td>${escapeHtml(au.ip_address || '—')}</td>
                        <td>${escapeHtml(au.details)}</td>
                    </tr>
                `).join('');
            } else {
                tbody.innerHTML = '<tr><td colspan="5" class="bel-table__empty">No audit logs found.</td></tr>';
            }
        } catch (err) {
            tbody.innerHTML = '<tr><td colspan="5" class="bel-table__empty">Error loading audit trail.</td></tr>';
        }
    }

    function openModal(id) {
        const m = document.getElementById(id);
        if (m) {
            m.classList.add('bel-modal--open');
            m.setAttribute('aria-hidden', 'false');
        }
    }

    function closeModals() {
        document.querySelectorAll('.bel-modal').forEach((m) => {
            m.classList.remove('bel-modal--open');
            m.setAttribute('aria-hidden', 'true');
        });
    }

    function showAlert(message, type = 'success') {
        const el = document.getElementById('workspace-alert');
        if (!el) return;
        el.className = `bel-alert bel-alert--${type}`;
        el.innerHTML = `<i class="fa-solid fa-${type === 'success' ? 'circle-check' : 'circle-exclamation'}"></i> ${message}`;
        el.style.display = 'flex';
        window.scrollTo({ top: 0, behavior: 'smooth' });
        setTimeout(() => { el.style.display = 'none'; }, 6000);
    }

    function formatBytes(bytes, decimals = 2) {
        if (!bytes) return '0 Bytes';
        const k = 1024;
        const dm = decimals < 0 ? 0 : decimals;
        const sizes = ['Bytes', 'KB', 'MB', 'GB'];
        const i = Math.floor(Math.log(bytes) / Math.log(k));
        return parseFloat((bytes / Math.pow(k, i)).toFixed(dm)) + ' ' + sizes[i];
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
})();
