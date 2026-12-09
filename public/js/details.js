


const token = localStorage.getItem('chickconnect_token');

if (!token) {
    window.location.replace('login.html');
}

const detailsContainer = document.getElementById('detailsContainer');

const params = new URLSearchParams(window.location.search);
const listingId = params.get('id');

async function loadDetails() {
    try {
        const response = await fetch(`${API_URL}/api/listings/${listingId}`, {
            headers: {
                'Authorization': `Bearer ${token}`
            }
        });

        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.message || 'Unable to load chicken details');
        }

        const listing = data.listing || data;

        const price = Number(listing.price) || 0;
        const availableQuantity = Number(listing.quantity) || 0;
        const sellerName = String(listing.seller_name || 'Farmer');
        const sellerImage = getPublicImageUrl(listing.seller_profile_image);
        const sellerInitial = sellerName.trim().charAt(0).toUpperCase() || 'F';
        const sellerAvatar = `
            <div class="seller-avatar" role="img" aria-label="Seller ${escapeHTML(sellerName)}">
                <span aria-hidden="true">${escapeHTML(sellerInitial)}</span>
                ${sellerImage ? `<img src="${escapeHTML(sellerImage)}" alt="" loading="lazy" onerror="this.remove()">` : ''}
            </div>
        `;

        const images = Array.isArray(listing.images)
            ? listing.images.map(getPublicImageUrl).filter(Boolean)
            : [];

        const listingImage = getPublicImageUrl(listing.image);
        if (listingImage && !images.includes(listingImage)) {
            images.unshift(listingImage);
        }

        const videoUrl = getPublicImageUrl(listing.video_url);

        if (!images.length) {
            images.push('/pic/local.jpg');
        }

        detailsContainer.innerHTML = `
            <div class="product-details-card">

                <!-- CHICKEN IMAGES -->
                <div class="product-gallery">

                    <div class="main-image-container">
                        ${images.length > 0 ? `
                            <img
                                id="mainProductImage"
                                class="product-image"
                                src="${escapeHTML(images[0])}"
                                alt="${escapeHTML(listing.title)}"
                                decoding="async"
                                onerror="this.onerror=null;this.src='/pic/local.jpg'"
                            >
                        ` : `
                            <div class="product-image chicken-placeholder">
                                <svg class="app-icon" aria-hidden="true"><use href="/icons.svg#icon-bird"></use></svg>
                            </div>
                        `}
                    </div>

                    ${images.length > 1 ? `
                        <div class="product-thumbnails">
                            ${images.map((image, index) => `
                                <button
                                    type="button"
                                    class="thumbnail-button ${index === 0 ? 'active' : ''}"
                                    data-image="${escapeHTML(image)}"
                                    aria-label="View chicken image ${index + 1}"
                                >
                                    <img src="${escapeHTML(image)}"
                                         alt="Chicken photo ${index + 1}"
                                         loading="lazy"
                                         decoding="async"
                                         onerror="this.onerror=null;this.src='/pic/local.jpg'">
                                </button>
                            `).join('')}
                        </div>
                    ` : ''}

                    ${videoUrl ? `
                        <div class="listing-video">
                            <h3>Listing video</h3>
                            <video class="listing-video-player" controls preload="metadata" playsinline>
                                <source src="${escapeHTML(videoUrl)}">
                                Your browser does not support video playback.
                            </video>
                        </div>
                    ` : ''}

                </div>

                <!-- CHICKEN INFORMATION -->
                <div class="product-information">

                    <span class="details-category">
                        ${escapeHTML(listing.chicken_type || 'Chicken')}
                    </span>

                    <h1>${escapeHTML(listing.title)}</h1>

                    <h2 class="details-price">
                        ${price.toLocaleString()} FCFA
                        <small>per chicken</small>
                    </h2>

                    <div class="details-divider"></div>

                    <h3>About this chicken</h3>

                    <p class="details-description">
                        ${escapeHTML(listing.description || 'No description available.')}
                    </p>

                    <div class="details-info-grid">

                        <div class="details-info-item">
                            <span>Chicken Type</span>
                            <strong>${escapeHTML(listing.chicken_type || 'Not specified')}</strong>
                        </div>

                        <div class="details-info-item">
                            <span>Available Quantity</span>
                            <strong>${availableQuantity.toLocaleString()}</strong>
                        </div>

                        <div class="details-info-item">
                            <span>Location</span>
                            <strong>${escapeHTML(listing.location || 'Not specified')}</strong>
                        </div>

                    </div>

                    <!-- FARMER INFORMATION -->
                    <div class="seller-information">
                        <h3>Farmer Information</h3>

                        <div class="seller-identity">
                            ${sellerAvatar}
                            <div>
                                <span>Seller</span>
                                <strong>${escapeHTML(sellerName)}</strong>
                            </div>
                        </div>

                        <p>
                            <strong>Phone:</strong>
                            ${escapeHTML(listing.seller_phone || 'Not provided')}
                        </p>
                    </div>

                    <!-- ORDER SECTION -->
                    <div class="quantity-section">

                        <h3>Place Your Order</h3>

                        <label for="orderQuantity">
                            Quantity to order
                        </label>

                        <input
                            type="number"
                            id="orderQuantity"
                            min="1"
                            max="${availableQuantity}"
                            value="1"
                            ${availableQuantity < 1 ? 'disabled' : ''}
                        >

                        <div class="order-total">
                            <span>Total Amount</span>
                            <strong id="orderTotal">
                                ${price.toLocaleString()} FCFA
                            </strong>
                        </div>

                        <button
                            id="placeOrderBtn"
                            type="button"
                            ${availableQuantity < 1 ? 'disabled' : ''}
                        >
                            ${availableQuantity < 1 ? 'Out of Stock' : 'Place Order'}
                        </button>

                        <p id="orderMessage" role="status"></p>

                    </div>

                </div>

            </div>
        `;

        // Image thumbnail selection
        document.querySelectorAll('.thumbnail-button').forEach(button => {
            button.addEventListener('click', function () {
                const mainImage = document.getElementById('mainProductImage');

                if (mainImage) {
                    mainImage.src = this.dataset.image;
                }

                document.querySelectorAll('.thumbnail-button')
                    .forEach(item => item.classList.remove('active'));

                this.classList.add('active');
            });
        });

        // Update total when quantity changes
        const quantityInput = document.getElementById('orderQuantity');
        const orderTotal = document.getElementById('orderTotal');

        quantityInput.addEventListener('input', function () {
            const quantity = Number(this.value);

            const total = Number.isInteger(quantity) && quantity > 0
                ? price * quantity
                : 0;

            orderTotal.textContent =
                `${total.toLocaleString()} FCFA`;
        });

        // Place order
        document.getElementById('placeOrderBtn')
            .addEventListener('click', () => placeOrder(listing.id));

    } catch (error) {
        window.showToast(error.message || 'Unable to load chicken details.', 'error');
        detailsContainer.innerHTML =
            `<p>${escapeHTML(error.message)}</p>`;
    }
}


// PLACE AN ORDER
async function placeOrder(id) {

    const quantityInput = document.getElementById('orderQuantity');
    const message = document.getElementById('orderMessage');
    const button = document.getElementById('placeOrderBtn');

    const quantity = Number(quantityInput.value);
    const maximum = Number(quantityInput.max);

    if (!Number.isInteger(quantity) || quantity < 1 || quantity > maximum) {
        message.textContent = '';
        window.showToast(
            `Please enter a quantity between 1 and ${maximum}.`,
            'warning'
        );
        return;
    }

    button.disabled = true;
    button.textContent = 'Processing...';

    try {
        const response = await fetch(`${API_URL}/api/orders`, {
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

        message.textContent = '';
        window.showToast(
            `Order placed successfully! Total: ${Number(data.total_amount).toLocaleString()} FCFA. Check My Orders for your order status.`,
            'success'
        );

        button.textContent = 'Order Placed';
        quantityInput.disabled = true;

    } catch (error) {
        message.textContent = '';
        window.showToast(error.message || 'Unable to place this order.', 'error');
        button.disabled = false;
        button.textContent = 'Place Order';
    }
}


// HTML SECURITY HELPER
function escapeHTML(value) {
    return String(value ?? '').replace(/[&<>"']/g, char => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;'
    })[char]);
}


// LOAD SELECTED LISTING
if (listingId) {
    loadDetails();
} else {
    detailsContainer.innerHTML =
        '<p>No chicken listing selected.</p>';
    window.showToast('No chicken listing was selected.', 'warning');
}


// LOGOUT
const logoutBtn = document.getElementById('logoutBtn');

if (logoutBtn) {
    logoutBtn.addEventListener('click', () => {
        localStorage.removeItem('chickconnect_token');
        localStorage.removeItem('chickconnect_user');
        window.location.replace('login.html');
    });
}
