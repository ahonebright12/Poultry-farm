
// CHICKCONNECT AUTHENTICATION

const registerForm = document.getElementById('registerForm');
const loginForm = document.getElementById('loginForm');
let fileProtocolNoticeShown = false;

function showFileProtocolNotice(message) {
    const pageName = loginForm ? 'login' : 'register';
    message.textContent =
        `This page was opened as a file and cannot reach the API. ` +
        `Start the server with "node server.js", then open ` +
        `http://localhost:3000/${pageName}.html.`;
    message.style.color = 'red';

    if (!fileProtocolNoticeShown) {
        window.showToast(message.textContent, 'warning');
        fileProtocolNoticeShown = true;
    }
}

if (window.location.protocol === 'file:') {
    const message = document.getElementById(
        loginForm ? 'loginMessage' : 'registerMessage'
    );

    if (message) {
        showFileProtocolNotice(message);
    }
}

async function readAuthResponse(response) {
    const responseText = await response.text();
    let result;

    try {
        result = JSON.parse(responseText);
    } catch {
        const message = responseText.trim();
        const isHtml = message.startsWith('<');

        throw new Error(
            message && !isHtml
                ? message
                : `The server returned an unexpected response (HTTP ${response.status}).`
        );
    }

    if (!result || typeof result !== 'object') {
        throw new Error(`The server returned an unexpected response (HTTP ${response.status}).`);
    }

    if (!response.ok) {
        throw new Error(
            typeof result.message === 'string' && result.message.trim()
                ? result.message
                : `Request failed (HTTP ${response.status}).`
        );
    }

    return result;
}

// REGISTRATION
if (registerForm) {

    registerForm.addEventListener('submit', async (event) => {

        event.preventDefault();

        const message = document.getElementById('registerMessage');
        if (window.location.protocol === 'file:') {
            showFileProtocolNotice(message);
            return;
        }

        const formData = new FormData(registerForm);

        const userData = Object.fromEntries(formData.entries());

        message.textContent = 'Creating your account...';

        try {
            const response = await fetch(`${API_URL}/api/auth/register`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify(userData)
            });

            const result = await readAuthResponse(response);

            message.textContent = '';
            registerForm.reset();

            const successMessage = result.message || 'Account created successfully!';

            if (window.queueToast(successMessage, 'success')) {
                window.location.href = 'login.html';
            } else {
                window.setTimeout(() => {
                    window.location.href = 'login.html';
                }, 4000);
            }

        } catch (error) {
            message.textContent = '';
            window.showToast(error.message || 'Unable to create your account.', 'error');
        }
    });
}


// LOGIN
if (loginForm) {

    loginForm.addEventListener('submit', async (event) => {

        event.preventDefault();

        const message = document.getElementById('loginMessage');
        if (window.location.protocol === 'file:') {
            showFileProtocolNotice(message);
            return;
        }

        const formData = new FormData(loginForm);

        const loginData = Object.fromEntries(formData.entries());

        message.textContent = 'Checking your account...';

        try {
            const response = await fetch(`${API_URL}/api/auth/login`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify(loginData)
            });

            const result = await readAuthResponse(response);

            // Save login information
            localStorage.setItem('chickconnect_token', result.token);
            localStorage.setItem(
                'chickconnect_user',
                JSON.stringify(result.user)
            );

            message.textContent = '';

            if (window.queueToast(result.message || 'Login successful!', 'success')) {
                window.location.href = 'dashboard.html';
            } else {
                window.setTimeout(() => {
                    window.location.href = 'dashboard.html';
                }, 4000);
            }

        } catch (error) {
            message.textContent = '';
            window.showToast(error.message || 'Unable to log in.', 'error');
        }
    });
}

// CHICKLY PASSWORD SHOW / HIDE

document.addEventListener('click', function (event) {
    const button = event.target.closest('.toggle-password');

    if (!button) return;

    const targetId = button.getAttribute('data-target');
    const passwordInput = document.getElementById(targetId);

    if (!passwordInput) {
        console.error('Password input not found:', targetId);
        return;
    }

    const isHidden = passwordInput.type === 'password';

    passwordInput.type = isHidden ? 'text' : 'password';

    const icon = isHidden ? 'icon-eye-off' : 'icon-eye';
    button.innerHTML = `<svg class="app-icon" aria-hidden="true"><use href="/icons.svg#${icon}"></use></svg>`;
    button.setAttribute(
        'aria-label',
        isHidden ? 'Hide password' : 'Show password'
    );
});
