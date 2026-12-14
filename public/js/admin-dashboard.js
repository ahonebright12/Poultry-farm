(() => {
    const tokenKey = 'chickconnect_admin_token';

    function escapeHTML(value) {
        return String(value ?? '').replace(/[&<>"']/g, character => ({
            '&': '&amp;',
            '<': '&lt;',
            '>': '&gt;',
            '"': '&quot;',
            "'": '&#039;'
        })[character]);
    }

    function currency(value) {
        return `${Number(value || 0).toLocaleString()} FCFA`;
    }

    function formatDate(value) {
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

    async function request(url, options = {}) {
        const token = localStorage.getItem(tokenKey);
        const response = await fetch(`${API_URL}${url}`, {
            ...options,
            headers: {
                Authorization: `Bearer ${token || ''}`,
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
            const error = new Error(data.message || `Request failed (HTTP ${response.status}).`);
            error.status = response.status;
            throw error;
        }
        return data;
    }

    function renderTableMessage(body, columnCount, message, isError = false) {
        body.innerHTML = `
            <tr>
                <td colspan="${columnCount}" class="admin-table-message ${isError ? 'is-error' : ''}">
                    ${escapeHTML(message)}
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
        return `<span class="admin-status-pill ${className}">${escapeHTML(safeStatus)}</span>`;
    }

    async function refreshOverview() {
        try {
            const { overview } = await request('/api/admin/overview');
            document.getElementById('adminUsersCount').textContent =
                Number(overview.totalUsers).toLocaleString();
            document.getElementById('adminUsersDetail').textContent =
                `${Number(overview.activeUsers).toLocaleString()} active / ${Number(overview.suspendedUsers).toLocaleString()} suspended`;
            document.getElementById('adminListingsCount').textContent =
                Number(overview.activeListings).toLocaleString();
            document.getElementById('adminListingsDetail').textContent =
                `${Number(overview.totalListings).toLocaleString()} total / ${Number(overview.hiddenListings).toLocaleString()} hidden`;
            document.getElementById('adminOrdersCount').textContent =
                Number(overview.totalOrders).toLocaleString();
            document.getElementById('adminOrdersDetail').textContent =
                `${Number(overview.pendingOrders).toLocaleString()} pending / ${Number(overview.completedOrders).toLocaleString()} completed`;
            document.getElementById('adminRevenue').textContent =
                currency(overview.completedRevenue);
        } catch (error) {
            console.error('Admin overview load error:', error);
            document.getElementById('adminUsersDetail').textContent =
                'Unable to load platform totals.';
            window.showToast(error.message || 'Unable to load the admin overview.', 'error');
        }
    }

    function showSection(sectionId, addHistoryEntry = false) {
        const sections = Array.from(document.querySelectorAll('.admin-section'));
        const activeSection = sections.some(section => section.id === sectionId)
            ? sectionId
            : 'overview';
        const pages = {
            overview: {
                title: 'Overview',
                description: 'Monitor marketplace activity and manage the platform.'
            },
            users: {
                title: 'Users',
                description: 'Review user accounts and manage account status.'
            },
            listings: {
                title: 'Listings',
                description: 'Review listings and manage marketplace visibility.'
            },
            orders: {
                title: 'Orders',
                description: 'Review orders and manage their status.'
            }
        };

        sections.forEach(section => {
            section.hidden = section.id !== activeSection;
        });
        document.querySelectorAll('[data-admin-nav]').forEach(link => {
            const isCurrent = link.dataset.adminNav === activeSection;
            link.classList.toggle('is-active', isCurrent);
            if (isCurrent) {
                link.setAttribute('aria-current', 'page');
            } else {
                link.removeAttribute('aria-current');
            }
        });
        document.getElementById('adminPageTitle').textContent =
            pages[activeSection].title;
        document.getElementById('adminPageDescription').textContent =
            pages[activeSection].description;

        if (addHistoryEntry && window.location.hash !== `#${activeSection}`) {
            window.history.pushState(null, '', `#${activeSection}`);
        }
    }

    function showAdminName(user) {
        const name = user.full_name || user.email || 'Administrator';
        document.getElementById('adminSidebarName').textContent = name;
        document.getElementById('adminTopbarName').textContent = name;
        document.querySelector('.admin-user-avatar').textContent =
            name.trim().charAt(0).toUpperCase() || 'A';
    }

    async function initialize() {
        if (!localStorage.getItem(tokenKey)) {
            window.location.replace('admin-login.html');
            return;
        }

        let user;
        try {
            const data = await request('/api/auth/me');
            user = data.user;
            if (!user || user.role !== 'admin') {
                localStorage.removeItem(tokenKey);
                localStorage.removeItem('chickconnect_admin_user');
                window.location.replace('admin-login.html');
                return;
            }
        } catch (error) {
            console.error('Admin authorization error:', error);
            if (error.status === 401 || error.status === 403) {
                localStorage.removeItem(tokenKey);
                localStorage.removeItem('chickconnect_admin_user');
                window.location.replace('admin-login.html');
                return;
            }
            window.showToast(error.message || 'Unable to verify administrator access.', 'error');
            return;
        }

        localStorage.setItem('chickconnect_admin_user', JSON.stringify(user));
        showAdminName(user);

        document.getElementById('adminLogoutButton').addEventListener('click', () => {
            localStorage.removeItem(tokenKey);
            localStorage.removeItem('chickconnect_admin_user');
            window.location.replace('admin-login.html');
        });
        document.querySelectorAll('[data-admin-nav]').forEach(link => {
            link.addEventListener('click', event => {
                event.preventDefault();
                showSection(link.dataset.adminNav, true);
                window.scrollTo({ top: 0, behavior: 'smooth' });
            });
        });
        const restoreSectionFromHistory = () => {
            showSection(window.location.hash.slice(1) || 'overview');
        };
        window.addEventListener('hashchange', restoreSectionFromHistory);
        window.addEventListener('popstate', restoreSectionFromHistory);
        showSection(window.location.hash.slice(1) || 'overview');

        await Promise.all([
            refreshOverview(),
            window.AdminUsers.load(),
            window.AdminListings.load(),
            window.AdminOrders.load()
        ]);
    }

    window.AdminDashboard = {
        currency,
        escapeHTML,
        formatDate,
        refreshOverview,
        renderPagination,
        renderTableMessage,
        request,
        statusPill
    };

    document.addEventListener('DOMContentLoaded', initialize);
})();
