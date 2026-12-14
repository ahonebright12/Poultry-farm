(() => {
    const state = { page: 1, search: '' };
    const body = document.getElementById('adminOrdersTableBody');
    let searchTimeout;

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

    async function load() {
        const query = new URLSearchParams({
            page: String(state.page),
            q: state.search
        });

        try {
            const data = await window.AdminDashboard.request(`/api/admin/orders?${query}`);
            if (data.orders.length === 0) {
                window.AdminDashboard.renderTableMessage(body, 7, 'No orders found.');
            } else {
                body.innerHTML = data.orders.map(order => `
                    <tr>
                        <td>#${Number(order.id)}<small>${window.AdminDashboard.formatDate(order.created_at)}</small></td>
                        <td>${window.AdminDashboard.escapeHTML(order.listing_title)}</td>
                        <td>${window.AdminDashboard.escapeHTML(order.buyer_name)}</td>
                        <td>${window.AdminDashboard.escapeHTML(order.seller_name)}</td>
                        <td>${window.AdminDashboard.currency(order.total_amount)}</td>
                        <td>${window.AdminDashboard.statusPill(order.status)}</td>
                        <td>${orderActionButtons(order)}</td>
                    </tr>
                `).join('');
            }
            window.AdminDashboard.renderPagination('Orders', data);
        } catch (error) {
            console.error('Admin order load error:', error);
            window.AdminDashboard.renderTableMessage(
                body,
                7,
                error.message || 'Unable to load orders.',
                true
            );
        }
    }

    async function handleAction(button) {
        const status = button.dataset.status;
        if (status === 'cancelled' && !window.confirm('Cancel this pending order and restore its reserved quantity?')) {
            return;
        }

        const originalText = button.textContent;
        button.disabled = true;
        button.textContent = 'Saving…';
        try {
            const data = await window.AdminDashboard.request(
                `/api/admin/orders/${encodeURIComponent(button.dataset.orderId)}/status`,
                {
                    method: 'PATCH',
                    body: JSON.stringify({ status })
                }
            );
            window.showToast(data.message || `Order ${status}.`, 'success');
            await Promise.all([window.AdminDashboard.refreshOverview(), load()]);
        } catch (error) {
            console.error('Admin order action error:', error);
            button.disabled = false;
            button.textContent = originalText;
            window.showToast(error.message || 'Unable to update the order.', 'error');
        }
    }

    document.getElementById('adminOrdersSearch').addEventListener('input', event => {
        window.clearTimeout(searchTimeout);
        searchTimeout = window.setTimeout(() => {
            state.search = event.target.value.trim();
            state.page = 1;
            load();
        }, 250);
    });

    document.getElementById('adminOrdersPrev').addEventListener('click', () => {
        state.page = Math.max(1, state.page - 1);
        load();
    });
    document.getElementById('adminOrdersNext').addEventListener('click', () => {
        state.page += 1;
        load();
    });
    body.addEventListener('click', event => {
        const button = event.target.closest('[data-admin-action="order-status"]');
        if (button) handleAction(button);
    });

    window.AdminOrders = { load };
})();
