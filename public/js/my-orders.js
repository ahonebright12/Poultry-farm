

const token = localStorage.getItem('chickconnect_token');

const ordersContainer = document.getElementById('ordersContainer');
const logoutBtn = document.getElementById('logoutBtn');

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

        const response = await fetch('/api/my-orders', {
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
                    <div class="empty-orders-icon">📦</div>
                    <h3>No Orders Yet</h3>
                    <p>You haven't placed any chicken orders yet.</p>
                    <a href="marketplace.html">Explore Marketplace</a>
                </div>
            `;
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
                    <span class="order-reference">
                        Order #${escapeHTML(order.id)}
                    </span>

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
