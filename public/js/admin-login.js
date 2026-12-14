const adminLoginForm = document.getElementById('adminLoginForm');
const adminLoginMessage = document.getElementById('adminLoginMessage');
const adminLoginButton = document.getElementById('adminLoginButton');

adminLoginForm.addEventListener('submit', async event => {
    event.preventDefault();
    adminLoginMessage.textContent = '';
    adminLoginButton.disabled = true;
    adminLoginButton.textContent = 'Signing in…';

    const formData = new FormData(adminLoginForm);
    try {
        const response = await fetch(`${API_URL}/api/auth/login`, {
            method: 'POST',
            headers: {
                Accept: 'application/json',
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                email: formData.get('email'),
                password: formData.get('password')
            })
        });
        const contentType = response.headers.get('content-type') || '';
        if (!contentType.includes('application/json')) {
            throw new Error(`The server returned an unexpected response (HTTP ${response.status}).`);
        }

        const data = await response.json();
        if (!data || typeof data !== 'object') {
            throw new Error(`The server returned an unexpected response (HTTP ${response.status}).`);
        }
        if (!response.ok) {
            throw new Error(data.message || `Sign in failed (HTTP ${response.status}).`);
        }
        if (!data.user || data.user.role !== 'admin') {
            localStorage.removeItem('chickconnect_admin_token');
            localStorage.removeItem('chickconnect_admin_user');
            adminLoginMessage.textContent = 'This account does not have administrator access.';
            return;
        }
        if (typeof data.token !== 'string' || !data.token) {
            throw new Error('The server did not provide an administrator session.');
        }

        localStorage.setItem('chickconnect_admin_token', data.token);
        localStorage.setItem('chickconnect_admin_user', JSON.stringify(data.user));
        window.location.replace('admin-dashboard.html');
    } catch (error) {
        console.error('Admin sign-in error:', error);
        adminLoginMessage.textContent = error.message || 'Unable to sign in. Please try again.';
    } finally {
        adminLoginButton.disabled = false;
        adminLoginButton.textContent = 'Sign in to admin';
    }
});
