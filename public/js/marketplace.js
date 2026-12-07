
// =====================================
// CHICKCONNECT MARKETPLACE
// =====================================

// 1. Check user authentication
const token = localStorage.getItem('chickconnect_token');

if (!token) {
    window.location.replace('login.html');
}

// 2. Get marketplace elements
const listingsContainer = document.getElementById('listingsContainer');
const searchInput = document.getElementById('searchInput');
const searchBtn = document.getElementById('searchBtn');

// Store all listings retrieved from the database
let allListings = [];

// 3. Load chicken listings from the database
async function loadListings() {

    listingsContainer.innerHTML = '<p>Loading chicken listings...</p>';

    try {
        const response = await fetch(`${API_URL}/api/listings`, {
            method: 'GET',
            headers: {
                'Authorization': `Bearer ${token}`
            }
        });

        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.message || 'Unable to load listings.');
        }

        // Support either an array or an object containing listings
        allListings = Array.isArray(data) ? data : data.listings || [];

        displayListings(allListings);

    } catch (error) {
        console.error('Marketplace error:', error);
        window.showToast(error.message || 'Unable to load chicken listings.', 'error');

        listingsContainer.innerHTML =
            '<p>Unable to load chicken listings. Please try again.</p>';
    }
}

// 4. Display chicken listings
function displayListings(listings) {

    listingsContainer.innerHTML = '';

    if (!listings.length) {
        listingsContainer.innerHTML =
            '<p>No chicken listings available yet.</p>';
        return;
    }

    listings.forEach(listing => {

        const card = document.createElement('div');
        card.className = 'marketplace-card';
        const sellerName = String(listing.seller_name || 'Farmer');
        const sellerImage = typeof listing.seller_profile_image === 'string' &&
            /^\/uploads\/[a-f0-9]{16}\.(?:jpg|png|webp)$/i.test(listing.seller_profile_image)
            ? listing.seller_profile_image
            : '';
        const sellerInitial = sellerName.trim().charAt(0).toUpperCase() || 'F';
        const sellerAvatar = `
            <div class="seller-avatar" role="img" aria-label="Seller ${escapeHTML(sellerName)}">
                <span aria-hidden="true">${escapeHTML(sellerInitial)}</span>
                ${sellerImage ? `<img src="${escapeHTML(sellerImage)}" alt="" loading="lazy" onerror="this.remove()">` : ''}
            </div>
        `;

        const imageUrl = Array.isArray(listing.images) && listing.images.length
            ? listing.images[0]
            : listing.image || '/pic/local.jpg';
        const image = `
            <img
                src="${escapeHTML(imageUrl)}"
                alt="${escapeHTML(listing.title || 'Chicken listing')}"
                loading="lazy"
                decoding="async"
                onerror="this.onerror=null;this.src='/pic/local.jpg'"
            >
        `;

        card.innerHTML = `
            ${image}

            <div class="marketplace-card-content">
                <h3>${escapeHTML(listing.title)}</h3>

                <p>${escapeHTML(listing.chicken_type || 'Chicken')}</p>

                <div class="seller-byline">
                    ${sellerAvatar}
                    <div>
                        <small>Seller</small>
                        <strong>${escapeHTML(sellerName)}</strong>
                    </div>
                </div>

                <p><svg class="app-icon" aria-hidden="true"><use href="/icons.svg#icon-map-pin"></use></svg> ${escapeHTML(listing.location || 'Location unavailable')}</p>

                <p>Quantity: ${escapeHTML(listing.quantity ?? 'N/A')}</p>

                <h4>${Number(listing.price).toLocaleString()} FCFA</h4>

                <button class="view-listing-btn" type="button">
                    View Details
                </button>
            </div>
        `;

        const detailsButton = card.querySelector('.view-listing-btn');

       detailsButton.addEventListener('click', () => {
    window.location.href = `details.html?id=${listing.id}`;
});

        listingsContainer.appendChild(card);
    });
}

// 5. Search chicken by title, type or location
function searchListings() {

    const searchTerm = searchInput.value.trim().toLowerCase();

    const filteredListings = allListings.filter(listing => {

        const title = (listing.title || '').toLowerCase();
        const type = (listing.chicken_type || '').toLowerCase();
        const location = (listing.location || '').toLowerCase();

        return title.includes(searchTerm) ||
               type.includes(searchTerm) ||
               location.includes(searchTerm);
    });

    displayListings(filteredListings);
}

// 6. Escape HTML to safely display database text
function escapeHTML(value) {
    return String(value ?? '').replace(/[&<>"']/g, character => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#039;'
    })[character]);
}

// 7. Search button
searchBtn.addEventListener('click', searchListings);

// Search while typing
searchInput.addEventListener('input', searchListings);

// 8. Start marketplace
if (token) {
    loadListings();
}
