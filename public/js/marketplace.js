// =====================================
// CHICKLY MARKETPLACE
// Marketplace search, filters and sorting
// =====================================

const token = localStorage.getItem('chickly_token');

if (!token) {
    window.location.replace('login.html');
}

const listingsContainer = document.getElementById('listingsContainer');
const searchInput = document.getElementById('searchInput');
const searchBtn = document.getElementById('searchBtn');
const chickenTypeFilter = document.getElementById('chickenTypeFilter');
const locationFilter = document.getElementById('locationFilter');
const minPriceInput = document.getElementById('minPriceInput');
const maxPriceInput = document.getElementById('maxPriceInput');
const sortFilter = document.getElementById('sortFilter');
const clearFiltersBtn = document.getElementById('clearFiltersBtn');
const resultsCount = document.getElementById('resultsCount');

let allListings = [];

async function loadListings() {
    listingsContainer.innerHTML = '<p>Loading chicken listings...</p>';
    resultsCount.textContent = 'Loading listings...';

    try {
        const response = await fetch(`${API_URL}/api/listings`, {
            method: 'GET',
            headers: { 'Authorization': `Bearer ${token}` }
        });

        const data = await response.json();
        if (!response.ok) {
            throw new Error(data.message || 'Unable to load listings.');
        }

        allListings = Array.isArray(data) ? data : (data.listings || []);
        populateFilterOptions();
        applyMarketplaceFilters();
    } catch (error) {
        console.error('Marketplace error:', error);
        if (typeof window.showToast === 'function') {
            window.showToast(error.message || 'Unable to load chicken listings.', 'error');
        }
        resultsCount.textContent = 'We could not load the listings.';
        listingsContainer.innerHTML = '<p>Unable to load chicken listings. Please try again.</p>';
    }
}

function populateFilterOptions() {
    const chickenTypes = [...new Set(allListings
        .map(item => String(item.chicken_type || '').trim())
        .filter(Boolean))].sort((a, b) => a.localeCompare(b));

    const locations = [...new Set(allListings
        .map(item => String(item.location || '').trim())
        .filter(Boolean))].sort((a, b) => a.localeCompare(b));

    fillSelect(chickenTypeFilter, 'All chicken types', chickenTypes);
    fillSelect(locationFilter, 'All locations', locations);
}

function fillSelect(selectElement, defaultLabel, values) {
    const previousValue = selectElement.value;
    selectElement.innerHTML = '';

    const defaultOption = document.createElement('option');
    defaultOption.value = '';
    defaultOption.textContent = defaultLabel;
    selectElement.appendChild(defaultOption);

    values.forEach(value => {
        const option = document.createElement('option');
        option.value = value;
        option.textContent = value;
        selectElement.appendChild(option);
    });

    if (values.includes(previousValue)) {
        selectElement.value = previousValue;
    }
}


function applyMarketplaceFilters() {
    const searchTerm = searchInput.value.trim().toLowerCase();
    const selectedType = chickenTypeFilter.value.toLowerCase();
    const selectedLocation = locationFilter.value.toLowerCase();

    const minPrice = minPriceInput.value === ''
        ? null
        : Number(minPriceInput.value);

    const maxPrice = maxPriceInput.value === ''
        ? null
        : Number(maxPriceInput.value);

    // Validate price range
    if (
        (minPrice !== null && (!Number.isFinite(minPrice) || minPrice < 0)) ||
        (maxPrice !== null && (!Number.isFinite(maxPrice) || maxPrice < 0)) ||
        (minPrice !== null && maxPrice !== null && minPrice > maxPrice)
    ) {
        resultsCount.textContent = 'Please enter a valid price range.';
        listingsContainer.innerHTML =
            '<p>Your minimum price cannot be greater than your maximum price.</p>';
        return;
    }

    let filteredListings = allListings.filter(listing => {

        const searchableText = [
            listing.title,
            listing.description,
            listing.chicken_type,
            listing.location,
            listing.seller_name
        ].join(' ').toLowerCase();

        const price = Number(listing.price);

        const typeMatches =
            !selectedType ||
            String(listing.chicken_type || '').toLowerCase() === selectedType;

        const locationMatches =
            !selectedLocation ||
            String(listing.location || '').toLowerCase() === selectedLocation;

        const minMatches =
            minPrice === null ||
            (Number.isFinite(price) && price >= minPrice);

        const maxMatches =
            maxPrice === null ||
            (Number.isFinite(price) && price <= maxPrice);

        return (
            searchableText.includes(searchTerm) &&
            typeMatches &&
            locationMatches &&
            minMatches &&
            maxMatches
        );
    });

    // Sorting
    switch (sortFilter.value) {

        case 'price-low':
            filteredListings.sort(
                (a, b) => Number(a.price || 0) - Number(b.price || 0)
            );
            break;

        case 'price-high':
            filteredListings.sort(
                (a, b) => Number(b.price || 0) - Number(a.price || 0)
            );
            break;

        case 'quantity-high':
            filteredListings.sort(
                (a, b) => Number(b.quantity || 0) - Number(a.quantity || 0)
            );
            break;

        default:
            filteredListings.sort(
                (a, b) =>
                    new Date(b.created_at || 0) -
                    new Date(a.created_at || 0)
            );
    }

    displayListings(filteredListings);

    resultsCount.textContent =
        `Showing ${filteredListings.length} of ${allListings.length} chicken listing${allListings.length === 1 ? '' : 's'}`;
}


function displayListings(listings) {
    listingsContainer.innerHTML = '';

    if (!listings.length) {
        const emptyState = document.createElement('div');
        emptyState.className = 'marketplace-empty-state';
        emptyState.innerHTML = `
            <div class="marketplace-empty-icon" aria-hidden="true">🐔</div>
            <h3>No matching chickens found</h3>
            <p>Try changing your search or clearing some filters.</p>
            <button type="button" class="clear-filters-btn" id="emptyClearFiltersBtn">Clear search and filters</button>
        `;
        listingsContainer.appendChild(emptyState);
        document.getElementById('emptyClearFiltersBtn').addEventListener('click', clearMarketplaceFilters);
        return;
    }

    listings.forEach(listing => {
        const card = document.createElement('article');
        card.className = 'marketplace-card';

        const sellerName = String(listing.seller_name || 'Farmer');
        const sellerImage = getPublicImageUrl(listing.seller_profile_image);
        const sellerInitial = sellerName.trim().charAt(0).toUpperCase() || 'F';
        const sellerAvatar = `
            <div class="seller-avatar" role="img" aria-label="Seller ${escapeHTML(sellerName)}">
               <span class="listing-availability">
    ${escapeHTML(listing.status || 'Available')}
</span>
                ${sellerImage ? `<img src="${escapeHTML(sellerImage)}" alt="" loading="lazy" onerror="this.remove()">` : ''}
            </div>
        `;

        const imageUrl = getPublicImageUrl(
            Array.isArray(listing.images) && listing.images.length ? listing.images[0] : listing.image
        ) || '/pic/local.jpg';

        const price = Number(listing.price);
        const formattedPrice = Number.isFinite(price) ? price.toLocaleString() : 'Price unavailable';

        card.innerHTML = `
            <img src="${escapeHTML(imageUrl)}" alt="${escapeHTML(listing.title || 'Chicken listing')}" loading="lazy" decoding="async" onerror="this.onerror=null;this.src='/pic/local.jpg'">
            <div class="marketplace-card-content">
                <span class="listing-availability">Available</span>
                <h3>${escapeHTML(listing.title || 'Chicken listing')}</h3>
                <p>${escapeHTML(listing.chicken_type || 'Chicken')}</p>
                <div class="seller-byline">
                    ${sellerAvatar}
                    <div><small>Seller</small><strong>${escapeHTML(sellerName)}</strong></div>
                </div>
                <p class="listing-location">⌖ ${escapeHTML(listing.location || 'Location unavailable')}</p>
                <p>Quantity: ${escapeHTML(listing.quantity ?? 'N/A')}</p>
                <h4>${formattedPrice} FCFA</h4>
                <button class="view-listing-btn" type="button">View Details</button>
            </div>
        `;

        card.querySelector('.view-listing-btn').addEventListener('click', () => {
            window.location.href = `details.html?id=${encodeURIComponent(listing.id)}`;
        });

        listingsContainer.appendChild(card);
    });
}

function clearMarketplaceFilters() {
    searchInput.value = '';
    chickenTypeFilter.value = '';
    locationFilter.value = '';
    minPriceInput.value = '';
    maxPriceInput.value = '';
    sortFilter.value = 'newest';
    applyMarketplaceFilters();
}

function escapeHTML(value) {
    return String(value ?? '').replace(/[&<>"']/g, character => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;'
    })[character]);
}

searchBtn.addEventListener('click', applyMarketplaceFilters);
searchInput.addEventListener('input', applyMarketplaceFilters);
chickenTypeFilter.addEventListener('change', applyMarketplaceFilters);
locationFilter.addEventListener('change', applyMarketplaceFilters);
minPriceInput.addEventListener('input', applyMarketplaceFilters);
maxPriceInput.addEventListener('input', applyMarketplaceFilters);
sortFilter.addEventListener('change', applyMarketplaceFilters);
clearFiltersBtn.addEventListener('click', clearMarketplaceFilters);

if (token) loadListings();
