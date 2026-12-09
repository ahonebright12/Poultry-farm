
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

        const sidebar = sidebarContainer.querySelector('.dashboard-sidebar');
        const menuToggle = sidebar.querySelector('.sidebar-toggle');

        function setMenuOpen(isOpen) {
            sidebar.classList.toggle('is-open', isOpen);
            menuToggle.setAttribute('aria-expanded', String(isOpen));
            menuToggle.setAttribute(
                'aria-label',
                isOpen ? 'Close navigation' : 'Open navigation'
            );
        }

        menuToggle.addEventListener('click', function () {
            setMenuOpen(menuToggle.getAttribute('aria-expanded') !== 'true');
        });

        sidebar.querySelectorAll('.sidebar-link').forEach(link => {
            link.addEventListener('click', () => setMenuOpen(false));
        });

        document.addEventListener('click', event => {
            if (!sidebar.contains(event.target)) {
                setMenuOpen(false);
            }
        });

        document.addEventListener('keydown', event => {
            if (event.key === 'Escape' && sidebar.classList.contains('is-open')) {
                setMenuOpen(false);
                menuToggle.focus();
            }
        });

        window.addEventListener('resize', () => {
            if (window.innerWidth > 768) {
                setMenuOpen(false);
            }
        });

        // Highlight the current page
        const currentPage = window.location.pathname.split('/').pop();

        document.querySelectorAll('.sidebar-link').forEach(link => {
            if (link.dataset.page === currentPage) {
                link.classList.add('active');
            }
        });

        // Display saved user name
        const savedUser = JSON.parse(
            localStorage.getItem('chickconnect_user') || 'null'
        );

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
