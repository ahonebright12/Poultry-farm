(() => {
    const state = { page: 1, search: '' };
    const body = document.getElementById('adminListingsTableBody');
    let searchTimeout;

    async function load() {
        const query = new URLSearchParams({
            page: String(state.page),
            q: state.search
        });

        try {
            const data = await window.AdminDashboard.request(`/api/admin/listings?${query}`);
            if (data.listings.length === 0) {
                window.AdminDashboard.renderTableMessage(body, 6, 'No chicken listings found.');
            } else {
                body.innerHTML = data.listings.map(listing => {
                    const isHidden = Number(listing.is_hidden) === 1;
                    return `
                        <tr>
                            <td>
                                <strong>${window.AdminDashboard.escapeHTML(listing.title)}</strong>
                                <small>${window.AdminDashboard.escapeHTML(listing.chicken_type)} · ${window.AdminDashboard.escapeHTML(listing.location)}</small>
                            </td>
                            <td>${window.AdminDashboard.escapeHTML(listing.seller_name)}</td>
                            <td>${window.AdminDashboard.currency(listing.price)}</td>
                            <td>${window.AdminDashboard.statusPill(listing.status)}</td>
                            <td>${window.AdminDashboard.statusPill(isHidden ? 'hidden' : 'active')}</td>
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
            window.AdminDashboard.renderPagination('Listings', data);
        } catch (error) {
            console.error('Admin listing load error:', error);
            window.AdminDashboard.renderTableMessage(
                body,
                6,
                error.message || 'Unable to load listings.',
                true
            );
        }
    }

    async function handleAction(button) {
        const hidden = button.dataset.hidden === 'true';
        if (hidden && !window.confirm('Hide this listing from buyers?')) {
            return;
        }

        const originalText = button.textContent;
        button.disabled = true;
        button.textContent = 'Saving…';
        try {
            const data = await window.AdminDashboard.request(
                `/api/admin/listings/${encodeURIComponent(button.dataset.listingId)}/visibility`,
                {
                    method: 'PATCH',
                    body: JSON.stringify({ hidden })
                }
            );
            window.showToast(data.message || (hidden ? 'Listing hidden.' : 'Listing visibility restored.'), 'success');
            await Promise.all([window.AdminDashboard.refreshOverview(), load()]);
        } catch (error) {
            console.error('Admin listing action error:', error);
            button.disabled = false;
            button.textContent = originalText;
            window.showToast(error.message || 'Unable to update listing visibility.', 'error');
        }
    }

    document.getElementById('adminListingsSearch').addEventListener('input', event => {
        window.clearTimeout(searchTimeout);
        searchTimeout = window.setTimeout(() => {
            state.search = event.target.value.trim();
            state.page = 1;
            load();
        }, 250);
    });

    document.getElementById('adminListingsPrev').addEventListener('click', () => {
        state.page = Math.max(1, state.page - 1);
        load();
    });
    document.getElementById('adminListingsNext').addEventListener('click', () => {
        state.page += 1;
        load();
    });
    body.addEventListener('click', event => {
        const button = event.target.closest('[data-admin-action="listing-visibility"]');
        if (button) handleAction(button);
    });

    window.AdminListings = { load };
})();
