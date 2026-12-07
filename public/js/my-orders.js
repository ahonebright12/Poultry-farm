

const token = localStorage.getItem('chickconnect_token');

const ordersContainer = document.getElementById('ordersContainer');
const logoutBtn = document.getElementById('logoutBtn');
const selectAllOrders = document.getElementById('selectAllOrders');
const deleteSelectedOrders = document.getElementById('deleteSelectedOrders');

// =====================================
// CHECK LOGIN
// =====================================

if (!token) {
    window.location.replace('login.html');
}

// =====================================
// LOAD CUSTOMER ORDERS
// =====================================

async function loadMyOrders() {
    try {
        ordersContainer.innerHTML = '<p>Loading your orders...</p>';
        updateDeleteSelection();

        const response = await fetch(`${API_URL}/api/my-orders`, {
            method: 'GET',
            headers: {
                'Authorization': `Bearer ${token}`,
                'Accept': 'application/json'
            }
        });

        const contentType = response.headers.get('content-type') || '';

        // Check whether the server returned JSON
        if (!contentType.includes('application/json')) {
            const responseText = await response.text();

            console.error('Unexpected server response:', {
                status: response.status,
                url: response.url,
                contentType: contentType,
                response: responseText.substring(0, 500)
            });

            throw new Error(
                `Server returned HTML instead of JSON. HTTP Status: ${response.status}`
            );
        }

        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.message || 'Unable to load orders.');
        }

        const orders = data.orders || [];

        ordersContainer.innerHTML = '';

        // =====================================
        // NO ORDERS
        // =====================================

        if (orders.length === 0) {
            ordersContainer.innerHTML = `
                <div class="empty-orders">
                    <div class="empty-orders-icon"><svg class="app-icon" aria-hidden="true"><use href="/icons.svg#icon-package"></use></svg></div>
                    <h3>No Orders Yet</h3>
                    <p>You haven't placed any chicken orders yet.</p>
                    <a href="marketplace.html">Explore Marketplace</a>
                </div>
            `;
            updateDeleteSelection();
            return;
        }

        // =====================================
        // DISPLAY ORDERS
        // =====================================

        orders.forEach(order => {
            const card = document.createElement('div');
            card.className = 'order-card';

            const status = String(order.status || 'pending').toLowerCase();

            const orderDate = order.created_at
                ? new Date(order.created_at).toLocaleString()
                : 'Date unavailable';

            card.innerHTML = `
                <div class="order-card-header">
                    <label class="order-select">
                        <input type="checkbox" class="order-checkbox" value="${Number(order.id)}" aria-label="Select order ${Number(order.id)}">
                        <span class="order-reference">
                            Order #${escapeHTML(order.id)}
                        </span>
                    </label>

                    <span class="order-status ${escapeHTML(status)}">
                        ${escapeHTML(status)}
                    </span>
                </div>

                <h3>${escapeHTML(order.chicken_name || 'Chicken Order')}</h3>

                <p>
                    <strong>Chicken Type:</strong>
                    ${escapeHTML(order.chicken_type || 'Chicken')}
                </p>

                <p>
                    <strong>Farmer:</strong>
                    ${escapeHTML(order.seller_name || 'Not available')}
                </p>

                <p>
                    <strong>Quantity:</strong>
                    ${escapeHTML(order.quantity)}
                </p>

                <p>
                    <strong>Unit Price:</strong>
                    ${Number(order.unit_price || 0).toLocaleString()} FCFA
                </p>

                <p class="order-total">
                    Total: ${Number(order.total_amount || 0).toLocaleString()} FCFA
                </p>

                <div class="order-date">
                    Ordered: ${escapeHTML(orderDate)}
                </div>
            `;

            ordersContainer.appendChild(card);
        });

        updateDeleteSelection();
        bindOrderSelection();

    } catch (error) {
        console.error('My Orders Error:', error);
        window.showToast(error.message || 'Unable to load your orders.', 'error');

        ordersContainer.innerHTML = `
            <div class="empty-orders">
                <h3>Unable to Load Orders</h3>
                <p>${escapeHTML(error.message)}</p>
                <button onclick="loadMyOrders()">Try Again</button>
            </div>
        `;
    }

}

function getSelectedOrderIds() {
    return Array.from(document.querySelectorAll('.order-checkbox:checked'))
        .map(checkbox => Number(checkbox.value))
        .filter(Number.isInteger);
}

function updateDeleteSelection() {
    const checkboxes = Array.from(document.querySelectorAll('.order-checkbox'));
    const selectedCount = getSelectedOrderIds().length;

    if (deleteSelectedOrders) {
        deleteSelectedOrders.disabled = selectedCount === 0;
        deleteSelectedOrders.textContent = selectedCount
            ? `Delete Selected (${selectedCount})`
            : 'Delete Selected';
    }

    if (selectAllOrders) {
        selectAllOrders.checked = checkboxes.length > 0 &&
            checkboxes.every(checkbox => checkbox.checked);
        selectAllOrders.indeterminate = selectedCount > 0 &&
            selectedCount < checkboxes.length;
    }
}

function bindOrderSelection() {
    document.querySelectorAll('.order-checkbox').forEach(checkbox => {
        checkbox.addEventListener('change', updateDeleteSelection);
    });

    if (selectAllOrders) {
        selectAllOrders.onchange = () => {
            document.querySelectorAll('.order-checkbox').forEach(checkbox => {
                checkbox.checked = selectAllOrders.checked;
            });
            updateDeleteSelection();
        };
    }
}

async function deleteSelectedOrdersHandler() {
    const orderIds = getSelectedOrderIds();

    if (orderIds.length === 0) return;

    const confirmed = window.confirm(
        `Delete ${orderIds.length} selected order${orderIds.length === 1 ? '' : 's'}?`
    );

    if (!confirmed) return;

    try {
        deleteSelectedOrders.disabled = true;

        const response = await fetch(`${API_URL}/api/orders`, {
            method: 'DELETE',
            headers: {
                'Authorization': `Bearer ${token}`,
                'Accept': 'application/json',
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({ ids: orderIds })
        });

        const contentType = response.headers.get('content-type') || '';
        if (!contentType.includes('application/json')) {
            const responseText = await response.text();
            console.error('Unexpected delete response:', {
                status: response.status,
                contentType,
                response: responseText.substring(0, 500)
            });
            throw new Error(
                response.status === 404
                    ? 'The delete API is not active. Restart the ChickConnect server, then refresh this page.'
                    : `The server returned a webpage instead of a delete response (HTTP ${response.status}).`
            );
        }

        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.message || 'Unable to delete selected orders.');
        }

        window.showToast(
            data.message || 'Selected orders deleted successfully.',
            'success'
        );
        await loadMyOrders();
    } catch (error) {
        deleteSelectedOrders.disabled = false;
        window.showToast(error.message || 'Unable to delete selected orders.', 'error');
    }
}

if (deleteSelectedOrders) {
    deleteSelectedOrders.addEventListener('click', deleteSelectedOrdersHandler);
}

// =====================================
// PREVENT HTML INJECTION
// =====================================

function escapeHTML(value) {
    return String(value ?? '').replace(/[&<>"']/g, character => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#039;'
    })[character]);
}

// =====================================
// LOGOUT
// =====================================

if (logoutBtn) {
    logoutBtn.addEventListener('click', () => {
        localStorage.removeItem('chickconnect_token');
        localStorage.removeItem('chickconnect_user');

        window.location.replace('login.html');
    });
}

// =====================================
// START
// =====================================

if (token && ordersContainer) {
    loadMyOrders();
}
