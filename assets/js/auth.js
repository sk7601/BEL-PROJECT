/**
 * BEL Enterprise — Authentication JavaScript
 */

const API_BASE = '/api/v1';

function getCsrfToken() {
    const meta = document.querySelector('meta[name="csrf-token"]');
    if (meta) return meta.content;
    const input = document.querySelector('input[name="_csrf_token"]');
    return input ? input.value : '';
}

async function apiRequest(endpoint, method = 'GET', body = null) {
    const options = {
        method,
        headers: {
            'Content-Type': 'application/json',
            'X-CSRF-TOKEN': getCsrfToken(),
            'X-Requested-With': 'XMLHttpRequest',
        },
        credentials: 'same-origin',
    };

    if (body && method !== 'GET') {
        options.body = JSON.stringify(body);
    }

    const response = await fetch(`${API_BASE}${endpoint}`, options);
    const data = await response.json();
    return { response, data };
}

function showError(elementId, message) {
    const el = document.getElementById(elementId);
    if (!el) return;
    el.innerHTML = `<i class="fa-solid fa-circle-exclamation"></i> ${message}`;
    el.style.display = 'flex';
}

function hideError(elementId) {
    const el = document.getElementById(elementId);
    if (el) el.style.display = 'none';
}

function showSuccess(elementId, message) {
    const el = document.getElementById(elementId);
    if (!el) return;
    el.innerHTML = `<i class="fa-solid fa-circle-check"></i> ${message}`;
    el.style.display = 'flex';
}

function setButtonLoading(btn, loading) {
    if (!btn) return;
    btn.disabled = loading;
    if (loading) {
        btn.dataset.originalText = btn.innerHTML;
        btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Processing...';
    } else {
        btn.innerHTML = btn.dataset.originalText || btn.innerHTML;
    }
}

async function handleLogin(e) {
    e.preventDefault();
    hideError('login-error');

    const form = e.target;
    const btn = document.getElementById('login-btn');
    setButtonLoading(btn, true);

    const body = {
        employee_id: form.employee_id.value.trim(),
        password: form.password.value,
        portal: form.portal?.value || null,
    };

    try {
        const { response, data } = await apiRequest('/auth/login', 'POST', body);

        if (!data.success) {
            showError('login-error', data.error?.message || 'Login failed.');
            setButtonLoading(btn, false);
            return;
        }

        const redirect = form.redirect?.value || data.data?.redirect || '/';
        window.location.href = redirect;

    } catch (err) {
        showError('login-error', 'Network error. Please try again.');
        setButtonLoading(btn, false);
    }
}

async function handleForgotPassword(e) {
    e.preventDefault();
    hideError('forgot-error');
    document.getElementById('forgot-success').style.display = 'none';

    const form = e.target;
    const btn = document.getElementById('forgot-btn');
    setButtonLoading(btn, true);

    try {
        const { data } = await apiRequest('/auth/forgot-password', 'POST', {
            email: form.email.value.trim(),
        });

        if (!data.success) {
            showError('forgot-error', data.error?.message || 'Request failed.');
            setButtonLoading(btn, false);
            return;
        }

        showSuccess('forgot-success', data.data?.message || 'Reset link sent.');
        form.reset();

        if (data.data?.dev_reset_url) {
            showSuccess('forgot-success',
                `${data.data.message}<br><small>Dev mode: <a href="${data.data.dev_reset_url}">Reset Link</a></small>`);
        }

        setButtonLoading(btn, false);

    } catch (err) {
        showError('forgot-error', 'Network error. Please try again.');
        setButtonLoading(btn, false);
    }
}

async function handleResetPassword(e) {
    e.preventDefault();
    hideError('reset-error');
    document.getElementById('reset-success').style.display = 'none';

    const form = e.target;
    const btn = document.getElementById('reset-btn');
    setButtonLoading(btn, true);

    try {
        const { data } = await apiRequest('/auth/reset-password', 'POST', {
            token: form.token.value,
            password: form.password.value,
            password_confirm: form.password_confirm.value,
        });

        if (!data.success) {
            showError('reset-error', data.error?.message || 'Reset failed.');
            setButtonLoading(btn, false);
            return;
        }

        showSuccess('reset-success', data.data?.message || 'Password reset successful.');
        form.style.display = 'none';
        setButtonLoading(btn, false);

        setTimeout(() => { window.location.href = '/login'; }, 2000);

    } catch (err) {
        showError('reset-error', 'Network error. Please try again.');
        setButtonLoading(btn, false);
    }
}

async function handleLogout() {
    try {
        await apiRequest('/auth/logout', 'POST', {});
    } catch (e) {
        // Continue with redirect even on error
    }
    window.location.href = '/login';
}

// Attach logout handler
document.addEventListener('DOMContentLoaded', () => {
    const logoutBtn = document.getElementById('logout-btn');
    if (logoutBtn) {
        logoutBtn.addEventListener('click', handleLogout);
    }
});

// Session timeout warning (5 minutes before expiry)
(function sessionMonitor() {
    const meta = document.querySelector('meta[name="session-lifetime"]');
    if (!meta) return;

    const lifetime = parseInt(meta.content, 10) * 60 * 1000;
    const warnBefore = 5 * 60 * 1000;

    setInterval(async () => {
        try {
            const { data } = await apiRequest('/auth/me');
            if (!data.success) {
                window.location.href = '/login?expired=1';
            }
        } catch (e) {
            // Ignore network errors during background check
        }
    }, lifetime - warnBefore);
})();
