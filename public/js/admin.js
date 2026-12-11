const adminToken = localStorage.getItem('chickconnect_token');
const adminState = {
    users: { page: 1, search: '' },
    listings: { page: 1, search: '' },
    orders: { page: 1, search: '' }
};

function escapeAdminHTML(value) {
    return String(value ?? '').replace(/[&<>"']/g, character => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#039;'
    })[character]);
}

function adminCurrency(value) {
    return `${Number(value || 0).toLocaleString()} FCFA`;
}

function adminDate(value) {
    if (!value) return '—';
    const date = new Date(value);
    return Number.isNaN(date.getTime())
        ? '—'
        : date.toLocaleDateString(undefined, {
            year: 'numeric',
            month: 'short',
            day: 'numeric'
        });
}

async function adminRequest(url, options = {}) {
    const response = await fetch(`${API_URL}${url}`, {
        ...options,
        headers: {
            Authorization: `Bearer ${adminToken}`,
            Accept: 'application/json',
            ...(options.body ? { 'Content-Type': 'application/json' } : {}),
            ...(options.headers || {})
        }
    });

    const contentType = response.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
        throw new Error(`The server returned an unexpected response (HTTP ${response.status}).`);
    }

    const data = await response.json();
    if (!response.ok) {
        throw new Error(data.message || `Request failed (HTTP ${response.status}).`);
    }
    return data;
}

function renderAdminTableMessage(body, columnCount, message, isError = false) {
    body.innerHTML = `
        <tr>
            <td colspan="${columnCount}" class="admin-table-message ${isError ? 'is-error' : ''}">
                ${escapeAdminHTML(message)}
            </td>
        </tr>
    `;
}

function renderPagination(section, response) {
    const currentPage = Number(response.page) || 1;
    const totalPages = Math.max(
        1,
        Math.ceil((Number(response.total) || 0) / (Number(response.pageSize) || 20))
    );
    document.getElementById(`admin${section}Page`).textContent =
        `Page ${currentPage} of ${totalPages}`;
    document.getElementById(`admin${section}Prev`).disabled = currentPage <= 1;
    document.getElementById(`admin${section}Next`).disabled =
        currentPage >= totalPages;
}

function statusPill(status) {
    const safeStatus = String(status || 'unknown').toLowerCase();
    const allowedStatuses = [
        'active', 'suspended', 'pending', 'accepted',
        'completed', 'cancelled', 'available', 'sold', 'hidden'
    ];
    const className = allowedStatuses.includes(safeStatus)
        ? `is-${safeStatus}`
        : '';
    return `<span class="admin-status-pill ${className}">${escapeAdminHTML(safeStatus)}</span>`;
}

async function loadAdminOverview() {
    try {
        const { overview } = await adminRequest('/api/admin/overview');
        document.getElementById('adminUsersCount').textContent =
            Number(overview.totalUsers).toLocaleString();
        document.getElementById('adminUsersDetail').textContent =
            `${Number(overview.activeUsers).toLocaleString()} active · ${Number(overview.suspendedUsers).toLocaleString()} suspended`;
        document.getElementById('adminListingsCount').textContent =
            Number(overview.activeListings).toLocaleString();
        document.getElementById('adminListingsDetail').textContent =
            `${Number(overview.totalListings).toLocaleString()} total · ${Number(overview.hiddenListings).toLocaleString()} hidden`;
        document.getElementById('adminOrdersCount').textContent =
            Number(overview.totalOrders).toLocaleString();
        document.getElementById('adminOrdersDetail').textContent =
            `${Number(overview.pendingOrders).toLocaleString()} pending · ${Number(overview.completedOrders).toLocaleString()} completed`;
        document.getElementById('adminRevenue').textContent =
            adminCurrency(overview.completedRevenue);
    } catch (error) {
        console.error('Admin overview load error:', error);
        document.getElementById('adminUsersDetail').textContent =
            'Unable to load platform totals.';
        window.showToast(error.message || 'Unable to load the admin overview.', 'error');
    }
}

async function loadAdminUsers() {
    const body = document.getElementById('adminUsersTableBody');
    const state = adminState.users;
    const query = new URLSearchParams({
        page: String(state.page),
        q: state.search
    });

    try {
        const data = await adminRequest(`/api/admin/users?${query}`);
        if (data.users.length === 0) {
            renderAdminTableMessage(body, 6, 'No user accounts found.');
        } else {
            body.innerHTML = data.users.map(user => {
                const isAdmin = user.role === 'admin';
                const isSuspended = user.status === 'suspended';
                return `
                    <tr>
                        <td>${escapeAdminHTML(user.full_name)}</td>
                        <td>${escapeAdminHTML(user.email)}</td>
                        <td>${statusPill(user.role)}</td>
                        <td>${statusPill(user.status)}</td>
                        <td>${adminDate(user.created_at)}</td>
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
        renderPagination('Users', data);
    } catch (error) {
        console.error('Admin user load error:', error);
        renderAdminTableMessage(body, 6, error.message || 'Unable to load accounts.', true);
    }
}

async function loadAdminListings() {
    const body = document.getElementById('adminListingsTableBody');
    const state = adminState.listings;
    const query = new URLSearchParams({
        page: String(state.page),
        q: state.search
    });

    try {
        const data = await adminRequest(`/api/admin/listings?${query}`);
        if (data.listings.length === 0) {
            renderAdminTableMessage(body, 6, 'No chicken listings found.');
        } else {
            body.innerHTML = data.listings.map(listing => {
                const isHidden = Number(listing.is_hidden) === 1;
                return `
                    <tr>
                        <td>
                            <strong>${escapeAdminHTML(listing.title)}</strong>
                            <small>${escapeAdminHTML(listing.chicken_type)} · ${escapeAdminHTML(listing.location)}</small>
                        </td>
                        <td>${escapeAdminHTML(listing.seller_name)}</td>
                        <td>${adminCurrency(listing.price)}</td>
                        <td>${statusPill(listing.status)}</td>
                        <td>${statusPill(isHidden ? 'hidden' : 'active')}</td>
                        <td>
                            <button class="admin-action-button ${isHidden ? '' : 'is-warning'}"
                                type="button" data-admin-action="listing-visibility"
                                data-listing-id="${Number(listing.id)}"
                                data-hidden="${isHidden ? 'false' : 'true'}">
                                ${isHidden ? 'Restore' : 'Hide'}
                            </button>
                        </td>
                    </tr>
                `;
            }).join('');
        }
        renderPagination('Listings', data);
    } catch (error) {
        console.error('Admin listing load error:', error);
        renderAdminTableMessage(body, 6, error.message || 'Unable to load listings.', true);
    }
}

function orderActionButtons(order) {
    const status = String(order.status || 'pending');
    if (status === 'pending') {
        return `
            <button class="admin-action-button" type="button"
                data-admin-action="order-status" data-order-id="${Number(order.id)}"
                data-status="accepted">Accept</button>
            <button class="admin-action-button is-warning" type="button"
                data-admin-action="order-status" data-order-id="${Number(order.id)}"
                data-status="cancelled">Cancel</button>
        `;
    }
    if (status === 'accepted') {
        return `
            <button class="admin-action-button" type="button"
                data-admin-action="order-status" data-order-id="${Number(order.id)}"
                data-status="completed">Complete</button>
        `;
    }
    return '<span class="admin-action-note">No action</span>';
}

async function loadAdminOrders() {
    const body = document.getElementById('adminOrdersTableBody');
    const state = adminState.orders;
    const query = new URLSearchParams({
        page: String(state.page),
        q: state.search
    });

    try {
        const data = await adminRequest(`/api/admin/orders?${query}`);
        if (data.orders.length === 0) {
            renderAdminTableMessage(body, 7, 'No orders found.');
        } else {
            body.innerHTML = data.orders.map(order => `
                <tr>
                    <td>#${Number(order.id)}<small>${adminDate(order.created_at)}</small></td>
                    <td>${escapeAdminHTML(order.listing_title)}</td>
                    <td>${escapeAdminHTML(order.buyer_name)}</td>
                    <td>${escapeAdminHTML(order.seller_name)}</td>
                    <td>${adminCurrency(order.total_amount)}</td>
                    <td>${statusPill(order.status)}</td>
                    <td>${orderActionButtons(order)}</td>
                </tr>
            `).join('');
        }
        renderPagination('Orders', data);
    } catch (error) {
        console.error('Admin order load error:', error);
        renderAdminTableMessage(body, 7, error.message || 'Unable to load orders.', true);
    }
}

async function handleAdminAction(button) {
    const action = button.dataset.adminAction;
    const status = button.dataset.status;
    let url;
    let body;
    let successMessage;

    if (action === 'user-status') {
        const suspended = status === 'suspended';
        if (suspended && !window.confirm('Suspend this account? The user will no longer be able to sign in or use the app.')) {
            return;
        }
        url = `/api/admin/users/${encodeURIComponent(button.dataset.userId)}/status`;
        body = { status };
        successMessage = suspended ? 'Account suspended.' : 'Account reactivated.';
    } else if (action === 'listing-visibility') {
        const hidden = button.dataset.hidden === 'true';
        if (hidden && !window.confirm('Hide this listing from buyers?')) {
            return;
        }
        url = `/api/admin/listings/${encodeURIComponent(button.dataset.listingId)}/visibility`;
        body = { hidden };
        successMessage = hidden ? 'Listing hidden.' : 'Listing visibility restored.';
    } else if (action === 'order-status') {
        if (status === 'cancelled' && !window.confirm('Cancel this pending order and restore its reserved quantity?')) {
            return;
        }
        url = `/api/admin/orders/${encodeURIComponent(button.dataset.orderId)}/status`;
        body = { status };
        successMessage = `Order ${status}.`;
    } else {
        return;
    }

    const originalText = button.textContent;
    button.disabled = true;
    button.textContent = 'Saving…';
    try {
        const data = await adminRequest(url, {
            method: 'PATCH',
            body: JSON.stringify(body)
        });
        window.showToast(data.message || successMessage, 'success');

        const refreshes = [loadAdminOverview()];
        if (action === 'user-status') refreshes.push(loadAdminUsers());
        if (action === 'listing-visibility') refreshes.push(loadAdminListings());
        if (action === 'order-status') refreshes.push(loadAdminOrders());
        await Promise.all(refreshes);
    } catch (error) {
        console.error('Admin action error:', error);
        button.disabled = false;
        button.textContent = originalText;
        window.showToast(error.message || 'Unable to complete that action.', 'error');
    }
}

function bindAdminSection(section, inputId, previousId, nextId, load) {
    const searchInput = document.getElementById(inputId);
    let searchTimeout;

    searchInput.addEventListener('input', () => {
        window.clearTimeout(searchTimeout);
        searchTimeout = window.setTimeout(() => {
            adminState[section].search = searchInput.value.trim();
            adminState[section].page = 1;
            load();
        }, 250);
    });

    document.getElementById(previousId).addEventListener('click', () => {
        adminState[section].page = Math.max(1, adminState[section].page - 1);
        load();
    });

    document.getElementById(nextId).addEventListener('click', () => {
        adminState[section].page += 1;
        load();
    });

    const body = document.getElementById(`admin${section[0].toUpperCase()}${section.slice(1)}TableBody`);
    body.addEventListener('click', event => {
        const button = event.target.closest('[data-admin-action]');
        if (button) handleAdminAction(button);
    });
}

async function initializeAdminDashboard() {
    if (!adminToken) {
        window.location.replace('login.html');
        return;
    }

    try {
        const data = await adminRequest('/api/auth/me');
        if (!data.user || data.user.role !== 'admin') {
            window.showToast('Administrator access is required.', 'error');
            window.location.replace('dashboard.html');
            return;
        }
        localStorage.setItem('chickconnect_user', JSON.stringify(data.user));
    } catch (error) {
        console.error('Admin authorization error:', error);
        window.showToast(error.message || 'Unable to verify administrator access.', 'error');
        if (/session|suspended|account not found/i.test(error.message)) {
            localStorage.removeItem('chickconnect_token');
            localStorage.removeItem('chickconnect_user');
            window.location.replace('login.html');
        } else {
            window.location.replace('dashboard.html');
        }
        return;
    }

    bindAdminSection('users', 'adminUsersSearch', 'adminUsersPrev', 'adminUsersNext', loadAdminUsers);
    bindAdminSection('listings', 'adminListingsSearch', 'adminListingsPrev', 'adminListingsNext', loadAdminListings);
    bindAdminSection('orders', 'adminOrdersSearch', 'adminOrdersPrev', 'adminOrdersNext', loadAdminOrders);

    await Promise.all([
        loadAdminOverview(),
        loadAdminUsers(),
        loadAdminListings(),
        loadAdminOrders()
    ]);
}

document.addEventListener('DOMContentLoaded', initializeAdminDashboard);
