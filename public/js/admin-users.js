(() => {
    const state = { page: 1, search: '' };
    const body = document.getElementById('adminUsersTableBody');
    let searchTimeout;

    async function load() {
        const query = new URLSearchParams({
            page: String(state.page),
            q: state.search
        });

        try {
            const data = await window.AdminDashboard.request(`/api/admin/users?${query}`);
            if (data.users.length === 0) {
                window.AdminDashboard.renderTableMessage(body, 6, 'No user accounts found.');
            } else {
                body.innerHTML = data.users.map(user => {
                    const isAdmin = user.role === 'admin';
                    const isSuspended = user.status === 'suspended';
                    return `
                        <tr>
                            <td>${window.AdminDashboard.escapeHTML(user.full_name)}</td>
                            <td>${window.AdminDashboard.escapeHTML(user.email)}</td>
                            <td>${window.AdminDashboard.statusPill(user.role)}</td>
                            <td>${window.AdminDashboard.statusPill(user.status)}</td>
                            <td>${window.AdminDashboard.formatDate(user.created_at)}</td>
                            <td>
                                ${isAdmin
                                    ? '<span class="admin-action-note">Protected admin</span>'
                                    : `<button class="admin-action-button ${isSuspended ? '' : 'is-warning'}"
                                        type="button" data-admin-action="user-status"
                                        data-user-id="${Number(user.id)}"
                                        data-status="${isSuspended ? 'active' : 'suspended'}">
                                        ${isSuspended ? 'Reactivate' : 'Suspend'}
                                      </button>`}
                            </td>
                        </tr>
                    `;
                }).join('');
            }
            window.AdminDashboard.renderPagination('Users', data);
        } catch (error) {
            console.error('Admin user load error:', error);
            window.AdminDashboard.renderTableMessage(
                body,
                6,
                error.message || 'Unable to load accounts.',
                true
            );
        }
    }

    async function handleAction(button) {
        const status = button.dataset.status;
        const suspending = status === 'suspended';
        if (suspending && !window.confirm('Suspend this account? The user will no longer be able to sign in or use the app.')) {
            return;
        }

        const originalText = button.textContent;
        button.disabled = true;
        button.textContent = 'Saving…';
        try {
            const data = await window.AdminDashboard.request(
                `/api/admin/users/${encodeURIComponent(button.dataset.userId)}/status`,
                {
                    method: 'PATCH',
                    body: JSON.stringify({ status })
                }
            );
            window.showToast(data.message || (suspending ? 'Account suspended.' : 'Account reactivated.'), 'success');
            await Promise.all([window.AdminDashboard.refreshOverview(), load()]);
        } catch (error) {
            console.error('Admin user action error:', error);
            button.disabled = false;
            button.textContent = originalText;
            window.showToast(error.message || 'Unable to update the account.', 'error');
        }
    }

    document.getElementById('adminUsersSearch').addEventListener('input', event => {
        window.clearTimeout(searchTimeout);
        searchTimeout = window.setTimeout(() => {
            state.search = event.target.value.trim();
            state.page = 1;
            load();
        }, 250);
    });

    document.getElementById('adminUsersPrev').addEventListener('click', () => {
        state.page = Math.max(1, state.page - 1);
        load();
    });
    document.getElementById('adminUsersNext').addEventListener('click', () => {
        state.page += 1;
        load();
    });
    body.addEventListener('click', event => {
        const button = event.target.closest('[data-admin-action="user-status"]');
        if (button) handleAction(button);
    });

    window.AdminUsers = { load };
})();
