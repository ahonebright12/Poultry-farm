
document.addEventListener('DOMContentLoaded', async function () {

    const sidebarContainer = document.getElementById('sidebarContainer');

    if (!sidebarContainer) {
        console.error('Sidebar container not found.');
        return;
    }

    try {
        const response = await fetch('/components/sidebar.html');

        if (!response.ok) {
            throw new Error('Unable to load shared sidebar.');
        }

        sidebarContainer.innerHTML = await response.text();

        const savedUser = JSON.parse(
            localStorage.getItem('chickconnect_user') || 'null'
        );
        const sidebarMenu = sidebarContainer.querySelector('.sidebar-menu');
        if (savedUser && savedUser.role === 'admin' && sidebarMenu) {
            const adminLink = document.createElement('a');
            adminLink.href = 'admin-login.html';
            adminLink.className = 'sidebar-link';
            adminLink.dataset.page = 'admin-login.html';
            adminLink.innerHTML =
                '<span class="sidebar-nav-icon"><svg class="app-icon" aria-hidden="true"><use href="/icons.svg#icon-shield-check"></use></svg></span> Admin sign in';
            const dashboardLink = sidebarMenu.querySelector(
                '[data-page="dashboard.html"]'
            );
            if (dashboardLink) {
                dashboardLink.insertAdjacentElement('afterend', adminLink);
            } else {
                sidebarMenu.prepend(adminLink);
            }
        }

        // Highlight the current page
        const currentPage = window.location.pathname.split('/').pop();

        document.querySelectorAll('.sidebar-link').forEach(link => {
            if (link.dataset.page === currentPage) {
                link.classList.add('active');
            }
        });

        // Display saved user name
        const userName = document.getElementById('sidebarUserName');

        if (savedUser && userName) {
            userName.textContent = savedUser.full_name || 'My Account';
        }

        if (typeof window.renderProfileAvatars === 'function') {
            window.renderProfileAvatars(savedUser || {});
        }

        // Logout
        const logoutButton = document.getElementById('logoutBtn');

        logoutButton.addEventListener('click', function () {
            localStorage.removeItem('chickconnect_token');
            localStorage.removeItem('chickconnect_user');

            window.location.replace('login.html');
        });

    } catch (error) {
        console.error('Sidebar loading error:', error);
        window.showToast(error.message || 'Unable to load navigation.', 'error');
        sidebarContainer.innerHTML =
            '<p>Unable to load navigation. Please refresh.</p>';
    }

});
