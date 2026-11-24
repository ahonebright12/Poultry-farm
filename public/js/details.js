

const token = localStorage.getItem('chickconnect_token');

if (!token) {
    window.location.replace('login.html');
}

const detailsContainer = document.getElementById('detailsContainer');

const params = new URLSearchParams(window.location.search);
const listingId = params.get('id');

async function loadDetails() {
    try {
        const response = await fetch(`/api/listings/${listingId}`, {
            headers: {
                'Authorization': `Bearer ${token}`
            }
        });

        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.message || 'Unable to load chicken details');
        }

        const listing = data.listing || data;

        detailsContainer.innerHTML = `
            <div class="product-details-card">

                ${listing.image ? `
                    <img class="product-image"
                         src="${escapeHTML(listing.image)}"
                         alt="${escapeHTML(listing.title)}">
                ` : `
                    <div class="product-image chicken-placeholder">
                        🐔
                    </div>
                `}

                <div class="product-information">

                    <h1>${escapeHTML(listing.title)}</h1>

                    <p>${escapeHTML(listing.description || 'No description available.')}</p>

                    <p><strong>Chicken Type:</strong>
                        ${escapeHTML(listing.chicken_type || 'Not specified')}
                    </p>

                    <p><strong>Location:</strong>
                        ${escapeHTML(listing.location || 'Not specified')}
                    </p>

                    <h2>${Number(listing.price).toLocaleString()} FCFA</h2>

                    <p><strong>Available Quantity:</strong>
                        ${escapeHTML(listing.quantity)}
                    </p>

                    <div class="seller-information">
                        <h3>Farmer Information</h3>

                        <p><strong>Farmer:</strong>
                            ${escapeHTML(listing.seller_name || 'Farmer')}
                        </p>

                        <p><strong>Phone:</strong>
                            ${escapeHTML(listing.seller_phone || 'Not provided')}
                        </p>
                    </div>

                    <div class="quantity-section">
                        <label for="orderQuantity">
                            Quantity to order
                        </label>

                        <input
                            type="number"
                            id="orderQuantity"
                            min="1"
                            max="${Number(listing.quantity)}"
                            value="1"
                            ${Number(listing.quantity) < 1 ? 'disabled' : ''}
                        >

                        <button
                            id="placeOrderBtn"
                            type="button"
                            ${Number(listing.quantity) < 1 ? 'disabled' : ''}
                        >
                            Place Order
                        </button>

                        <p id="orderMessage" role="status"></p>
                    </div>

                </div>
            </div>
        `;

        document.getElementById('placeOrderBtn')
            .addEventListener('click', () => placeOrder(listing.id));

    } catch (error) {
        detailsContainer.innerHTML =
            `<p>${escapeHTML(error.message)}</p>`;
    }
}

// Place an order
async function placeOrder(id) {
    const quantityInput = document.getElementById('orderQuantity');
    const message = document.getElementById('orderMessage');
    const button = document.getElementById('placeOrderBtn');

    const quantity = Number(quantityInput.value);
    const maximum = Number(quantityInput.max);

    if (!Number.isInteger(quantity) || quantity < 1 || quantity > maximum) {
        message.textContent = `Please enter a quantity between 1 and ${maximum}.`;
        return;
    }

    button.disabled = true;
    button.textContent = 'Processing...';

    try {
        const response = await fetch('/api/orders', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify({
                listing_id: id,
                quantity: quantity
            })
        });

        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.message || 'Order failed.');
        }

        message.textContent =
            `Order placed successfully! Total: ${Number(data.total_amount).toLocaleString()} FCFA. Check My Orders for your order status.`;

        button.textContent = 'Order Placed';
        quantityInput.disabled = true;

    } catch (error) {
        message.textContent = error.message;
        button.disabled = false;
        button.textContent = 'Place Order';
    }
}

function escapeHTML(value) {
    return String(value ?? '').replace(/[&<>"']/g, char => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;'
    })[char]);
}

if (listingId) {
    loadDetails();
} else {
    detailsContainer.innerHTML = '<p>No chicken listing selected.</p>';
}

const logoutBtn = document.getElementById('logoutBtn');

if (logoutBtn) {
    logoutBtn.addEventListener('click', () => {
        localStorage.removeItem('chickconnect_token');
        localStorage.removeItem('chickconnect_user');
        window.location.replace('login.html');
    });
}