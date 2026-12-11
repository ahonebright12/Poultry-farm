



const token = localStorage.getItem('chickconnect_token');

// =====================================
// CHECK LOGIN
// =====================================

if (!token) {
    window.location.replace('login.html');
}

// =====================================
// HELPER: ESCAPE HTML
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
// HELPER: API REQUEST
// =====================================

async function apiRequest(url, options = {}) {
    const response = await fetch(`${API_URL}${url}`, {
        ...options,
        method: options.method || 'GET',
        headers: {
            'Authorization': `Bearer ${token}`,
            'Accept': 'application/json',
            ...(options.headers || {})
        }
    });

    const contentType = response.headers.get('content-type') || '';

    if (!contentType.includes('application/json')) {
        throw new Error(`Invalid server response from ${url}`);
    }

    const data = await response.json();

    if (!response.ok) {
        throw new Error(data.message || 'Unable to retrieve information.');
    }

    return data;
}

// =====================================
// LOAD USER INFORMATION
// =====================================

async function loadUserProfile() {
    try {
        const savedUser = JSON.parse(
            localStorage.getItem('chickconnect_user') || 'null'
        );

        if (savedUser) {
            displayUser(savedUser);
        }

        const data = await apiRequest('/api/auth/me');

        if (!data.user) {
            throw new Error('User information is missing.');
        }

        displayUser(data.user);

        localStorage.setItem(
            'chickconnect_user',
            JSON.stringify(data.user)
        );

        return true;

    } catch (error) {
        console.error('Authentication error:', error);

        localStorage.removeItem('chickconnect_token');
        localStorage.removeItem('chickconnect_user');

        window.queueToast(
            error.message || 'Unable to verify your session. Please sign in again.',
            'warning'
        );
        window.location.replace('login.html');

        return false;
    }
}

function displayUser(user) {
    const userName = document.getElementById('userName');
    const sidebarUserName = document.getElementById('sidebarUserName');

    if (userName) {
        userName.textContent = user.full_name || 'User';
    }

    if (sidebarUserName) {
        sidebarUserName.textContent = user.full_name || 'My Account';
    }

    if (typeof window.renderProfileAvatars === 'function') {
        window.renderProfileAvatars(user);
    }
}

// =====================================
// LOAD MY CHICKEN LISTINGS
// =====================================

async function loadMyListings() {
    const container = document.getElementById('myListingsContainer');
    const listingCount = document.getElementById('listingsCount');

    if (!container) return;

    try {
        const data = await apiRequest('/api/my-listings');

        const listings = data.listings || [];

        // Update listing statistics
        if (listingCount) {
            listingCount.textContent = listings.length;
        }

        if (listings.length === 0) {
            container.innerHTML = `
                <div class="empty-state">
                    <div><svg class="app-icon" aria-hidden="true"><use href="/icons.svg#icon-bird"></use></svg></div>
                    <h3>No listings yet</h3>
                    <p>Your published chicken listings will appear here.</p>
                    <a href="sell.html">Create Listing</a>
                </div>
            `;
            return;
        }

        container.innerHTML = listings.map(listing => {

            const imageUrl = getPublicImageUrl(
                Array.isArray(listing.images) && listing.images.length
                    ? listing.images[0]
                    : listing.image
            ) || '/pic/local.jpg';
            const image = `<img src="${escapeHTML(imageUrl)}"
                                alt="${escapeHTML(listing.title)}"
                                class="my-listing-image"
                                loading="lazy"
                                decoding="async"
                                onerror="this.onerror=null;this.src='/pic/local.jpg'">`;

            return `
                <article class="my-listing-card">

                    ${image}

                    <div class="my-listing-details">

                        <h3>${escapeHTML(listing.title)}</h3>

                        <p>
                            ${escapeHTML(listing.chicken_type)}
                            · ${escapeHTML(listing.location)}
                        </p>

                        <strong>
                            ${Number(listing.price || 0).toLocaleString()}
                            FCFA
                        </strong>

                        <small>
                            Quantity: ${escapeHTML(listing.quantity)}
                        </small>

                        <span class="listing-status ${Number(listing.is_hidden) === 1 ? 'is-admin-hidden' : ''}">
                            ${Number(listing.is_hidden) === 1 ? 'Hidden by admin' : escapeHTML(listing.status || 'available')}
                        </span>

                    </div>

                    <button class="delete-listing-btn" type="button"
                            data-listing-id="${Number(listing.id)}"
                            aria-label="Delete ${escapeHTML(listing.title)}">
                        Delete
                    </button>

                </article>
            `;
        }).join('');

    } catch (error) {
        console.error('Listings error:', error);
        window.showToast(error.message || 'Unable to load your listings.', 'error');

        container.innerHTML = `
            <p class="listings-error">
                Unable to load your listings.
                Please refresh the page.
            </p>
        `;
    }
}

async function deleteMyListing(listingId, button) {
    if (!window.confirm('Delete this listing? This action cannot be undone.')) return;

    button.disabled = true;
    button.textContent = 'Deleting…';

    try {
        await apiRequest(`/api/listings/${encodeURIComponent(listingId)}`, { method: 'DELETE' });
        await loadMyListings();
        window.showToast('Listing deleted successfully.', 'success');
    } catch (error) {
        console.error('Delete listing error:', error);
        button.disabled = false;
        button.textContent = 'Delete';
        window.showToast(error.message || 'Unable to delete your listing.', 'error');
    }
}

document.getElementById('myListingsContainer')?.addEventListener('click', event => {
    const button = event.target.closest('.delete-listing-btn');
    if (button) deleteMyListing(button.dataset.listingId, button);
});

// =====================================
// LOAD CUSTOMER ORDERS
// =====================================

async function loadDashboardOrders() {
    const container = document.getElementById('recentOrdersContainer');
    const orderCount = document.getElementById('ordersCount');

    if (!container) return;

    try {
        const data = await apiRequest('/api/my-orders');

        const orders = data.orders || [];

        // Update total order count
        if (orderCount) {
            orderCount.textContent = orders.length;
        }

        // Empty orders
        if (orders.length === 0) {
            container.innerHTML = `
                <div class="empty-state">
                    <div><svg class="app-icon" aria-hidden="true"><use href="/icons.svg#icon-package"></use></svg></div>
                    <h3>No orders yet</h3>
                    <p>Your chicken purchases will appear here.</p>
                    <a href="marketplace.html">Start Shopping</a>
                </div>
            `;
            return;
        }

        // Display only the three latest orders
        const recentOrders = orders.slice(0, 3);

        container.innerHTML = recentOrders.map(order => {

            const status = String(
                order.status || 'pending'
            ).toLowerCase();

            const orderDate = order.created_at
                ? new Date(order.created_at).toLocaleDateString()
                : 'Date unavailable';

            return `
                <article class="recent-order-card">

                    <div class="recent-order-info">

                        <h3>
                            ${escapeHTML(order.chicken_name || 'Chicken Order')}
                        </h3>

                        <p>
                            Order #${escapeHTML(order.id)}
                        </p>

                        <small>
                            Farmer: ${escapeHTML(order.seller_name || 'Not available')}
                        </small>

                    </div>

                    <div class="recent-order-details">

                        <strong>
                            ${Number(order.total_amount || 0).toLocaleString()}
                            FCFA
                        </strong>

                        <span class="order-status ${escapeHTML(status)}">
                            ${escapeHTML(status)}
                        </span>

                        <small>${escapeHTML(orderDate)}</small>

                    </div>

                </article>
            `;
        }).join('');

    } catch (error) {
        console.error('Dashboard orders error:', error);
        window.showToast(error.message || 'Unable to load recent orders.', 'error');

        container.innerHTML = `
            <p class="listings-error">
                Unable to load recent orders.
                <a href="my-orders.html">View My Orders</a>
            </p>
        `;
    }
}

async function loadSellerOrders() {
    const container = document.getElementById('sellerOrdersContainer');
    if (!container) return;

    try {
        const data = await apiRequest('/api/seller/orders');
        const orders = data.orders || [];

        if (orders.length === 0) {
            container.innerHTML = `
                <div class="empty-state">
                    <div><svg class="app-icon" aria-hidden="true"><use href="/icons.svg#icon-clipboard"></use></svg></div>
                    <h3>No incoming orders yet</h3>
                    <p>Orders placed on your listings will appear here.</p>
                </div>
            `;
            return;
        }

        container.innerHTML = orders.map(order => {
            const status = String(order.status || 'pending').toLowerCase();
            const orderDate = order.created_at
                ? new Date(order.created_at).toLocaleString()
                : 'Date unavailable';
            const actions = status === 'pending'
                ? `
                    <button class="seller-order-action seller-order-accept"
                            type="button" data-order-id="${Number(order.id)}"
                            data-next-status="accepted">Accept</button>
                    <button class="seller-order-action seller-order-cancel"
                            type="button" data-order-id="${Number(order.id)}"
                            data-next-status="cancelled">Decline</button>
                `
                : status === 'accepted'
                    ? `
                        <button class="seller-order-action seller-order-complete"
                                type="button" data-order-id="${Number(order.id)}"
                                data-next-status="completed">Mark completed</button>
                    `
                    : '';

            return `
                <article class="seller-order-card">
                    <div class="seller-order-summary">
                        <div class="seller-order-buyer">
                            <h3>${escapeHTML(order.chicken_name || 'Chicken order')}</h3>
                            <p>Order #${escapeHTML(order.id)} · ${escapeHTML(order.chicken_type || 'Chicken')}</p>
                            <p>
                                Buyer: <strong>${escapeHTML(order.buyer_name || 'Customer')}</strong>
                                · ${escapeHTML(order.buyer_phone || 'No phone provided')}
                            </p>
                            <small>${escapeHTML(orderDate)}</small>
                        </div>
                        <div class="seller-order-total">
                            <strong>${Number(order.total_amount || 0).toLocaleString()} FCFA</strong>
                            <span class="order-status ${escapeHTML(status)}">${escapeHTML(status)}</span>
                            <small>Quantity: ${escapeHTML(order.quantity)}</small>
                        </div>
                    </div>
                    ${actions ? `<div class="seller-order-actions">${actions}</div>` : ''}
                </article>
            `;
        }).join('');
    } catch (error) {
        console.error('Seller orders error:', error);
        window.showToast(error.message || 'Unable to load incoming orders.', 'error');
        container.innerHTML = `
            <p class="listings-error">
                Unable to load incoming orders. Please refresh the page.
            </p>
        `;
    }
}

async function loadSellerAnalytics() {
    const container = document.getElementById('sellerTopListings');
    if (!container) return;

    try {
        const data = await apiRequest('/api/seller/analytics');
        const summary = data.summary || {};
        const formatCount = value => Number(value || 0).toLocaleString();
        const formatCurrency = value => {
            const amount = Number(value || 0);
            return `${(Number.isFinite(amount) ? amount : 0).toLocaleString()} FCFA`;
        };

        document.getElementById('sellerRevenue').textContent =
            formatCurrency(summary.completedRevenue);
        document.getElementById('sellerCompletedOrders').textContent =
            formatCount(summary.completedOrders);
        document.getElementById('sellerOpenOrders').textContent =
            formatCount(summary.openOrders);
        document.getElementById('sellerActiveListings').textContent =
            formatCount(summary.activeListings);

        const listings = data.topListings || [];
        if (listings.length === 0) {
            container.innerHTML = '<p class="analytics-empty">Create a listing to start tracking its sales.</p>';
            return;
        }

        container.innerHTML = `
            <div class="seller-listing-table" role="table" aria-label="Top listings by completed revenue">
                <div class="seller-listing-row seller-listing-header" role="row">
                    <span role="columnheader">Listing</span>
                    <span role="columnheader">Status</span>
                    <span role="columnheader">Orders</span>
                    <span role="columnheader">Revenue</span>
                </div>
                ${listings.map(listing => {
                    const active = listing.status === 'available';
                    return `
                        <div class="seller-listing-row" role="row">
                            <strong role="cell">${escapeHTML(listing.title || 'Untitled listing')}</strong>
                            <span role="cell" class="seller-listing-status ${active ? 'is-active' : 'is-inactive'}">
                                ${escapeHTML(listing.status || 'unavailable')}
                            </span>
                            <span role="cell">${formatCount(listing.completedOrders)}</span>
                            <strong role="cell">${formatCurrency(listing.completedRevenue)}</strong>
                        </div>
                    `;
                }).join('')}
            </div>
        `;
    } catch (error) {
        console.error('Seller analytics error:', error);
        window.showToast(error.message || 'Unable to load seller analytics.', 'error');
        container.innerHTML = `
            <p class="listings-error">Unable to load seller analytics. Please refresh the page.</p>
        `;
    }
}

async function updateSellerOrderStatus(button) {
    const orderId = Number(button.dataset.orderId);
    const status = button.dataset.nextStatus;

    if (!Number.isInteger(orderId) || orderId <= 0) return;

    if (status === 'cancelled' &&
        !window.confirm('Decline this order? Its reserved quantity will be returned to your listing.')) {
        return;
    }

    const originalText = button.textContent;
    button.disabled = true;
    button.textContent = 'Saving...';

    try {
        const data = await apiRequest(`/api/seller/orders/${orderId}/status`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ status })
        });

        window.showToast(data.message || 'Order updated successfully.', 'success');

        const updates = [loadSellerOrders()];
        if (status === 'cancelled') {
            updates.push(loadMyListings());
        }
        await Promise.all(updates);
    } catch (error) {
        console.error('Update seller order error:', error);
        button.disabled = false;
        button.textContent = originalText;
        window.showToast(error.message || 'Unable to update this order.', 'error');
    }
}

const sellerOrdersContainer = document.getElementById('sellerOrdersContainer');
if (sellerOrdersContainer) {
    sellerOrdersContainer.addEventListener('click', event => {
        const button = event.target.closest('.seller-order-action');
        if (button) updateSellerOrderStatus(button);
    });
}

// =====================================
// LOGOUT
// =====================================

const logoutBtn = document.getElementById('logoutBtn');

if (logoutBtn) {
    logoutBtn.addEventListener('click', () => {

        localStorage.removeItem('chickconnect_token');
        localStorage.removeItem('chickconnect_user');

        window.location.replace('login.html');
    });
}

// =====================================
// INITIALIZE DASHBOARD
// =====================================

async function initializeDashboard() {

    const authenticated = await loadUserProfile();

    if (!authenticated) return;

    // Load orders and listings together
    await Promise.all([
        loadDashboardOrders(),
        loadMyListings(),
        loadSellerOrders(),
        loadSellerAnalytics()
    ]);
}

if (token) {
    initializeDashboard();
}
